const outputLimit = 1500
// Opus 5.5 and Fable 5.2 always think, and thinking counts toward max_tokens, so the
// strong lane gets more room. Budget reservations scale with this cap, so keep it
// near what a low-effort reply uses (Fable 5.2 output is $40 per million tokens).
const strongOutputLimit = 1200
// Prefer a fenced block that defines control(). Accept untagged fences and a
// final fence left open when the reply hit the output limit.
export function extractCode(text) {
  if (typeof text !== 'string') return ''
  const blocks = [
    ...text.matchAll(/```[ \t]*(?:js|javascript|ts|typescript)?[ \t]*\r?\n([\s\S]*?)(?:```|$)/gi),
  ].map((m) => m[1].trim())
  return (
    blocks.find((b) => /function\s+control\s*\(|\bcontrol\s*=/.test(b)) ?? ''
  )
}
const validPrice = (value) =>
  typeof value === 'string' &&
  value.trim() !== '' &&
  Number.isFinite(Number(value)) &&
  Number(value) >= 0
    ? Number(value)
    : null
// GLM-5.3-Flash was tried and dropped: it ignores the thinking switch on real
// prompts and spent every 1,500-token reply reasoning without writing code.
// Qwen3-30B-A3B-Instruct-2507 was tried and dropped: 11-15 s per call on
// 12 Dec, which held every generation back.
// Extra Token Factory models for a mixed swarm, as id:input$:output$ per
// million tokens. Override with CHEAP_EXTRA_MODELS; set it empty to disable.
const defaultSwarmExtras =
  'openai/gpt-oss-120b:0.15:0.6'
export function parseModelList(text) {
  return String(text ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const [model, input, output] = item.split(':').map((x) => x.trim())
      return { model, inputPrice: validPrice(input), outputPrice: validPrice(output) }
    })
    .filter((m) => m.model && m.inputPrice !== null && m.outputPrice !== null)
}
export function configuration(env) {
  const providers = {}
  for (const team of ['strong', 'swarm']) {
    const prefix = team === 'strong' ? 'STRONG' : 'CHEAP'
    const inputPrice = validPrice(env[prefix + '_INPUT_USD_PER_M'])
    const outputPrice = validPrice(env[prefix + '_OUTPUT_USD_PER_M'])
    const model = env[prefix + '_MODEL_ID']?.trim() || ''
    const hasKey = Boolean(
      env[team === 'strong' ? 'ANTHROPIC_API_KEY' : 'NEBIUS_API_KEY'],
    )
    const status =
      !hasKey || !model
        ? 'Not configured'
        : inputPrice === null || outputPrice === null
          ? 'Set model prices'
          : 'Ready'
    providers[team] = {
      model,
      inputPrice,
      outputPrice,
      status,
      ready: status === 'Ready',
    }
    // Every model this team may call. The first is the primary model.
    const extras =
      team === 'swarm' && status === 'Ready'
        ? parseModelList(env.CHEAP_EXTRA_MODELS ?? defaultSwarmExtras).filter(
            (m) => m.model !== model,
          )
        : []
    providers[team].models = status === 'Ready'
      ? [{ model, inputPrice, outputPrice }, ...extras]
      : []
  }
  const budget = validPrice(env.RUN_BUDGET_USD) ?? 0.25
  // The strong agent revises until the swarm finishes, so it gets its own,
  // larger safety cap instead of the swarm's budget.
  return { providers, budget, strongBudget: validPrice(env.STRONG_BUDGET_USD) ?? 2 }
}
export function makeLedger() {
  return { spent: 0, reserved: 0, unknown: false }
}
export async function generate({
  team,
  prompt,
  model,
  ledger,
  settings,
  env,
  signal,
  fetcher = fetch,
}) {
  const start = performance.now(),
    provider = settings.providers[team]
  const base = { code: '', inputTokens: 0, outputTokens: 0, latencyMs: 0 }
  if (!provider.ready) return { ...base, error: provider.status }
  const p = model
    ? provider.models?.find((m) => m.model === model)
    : (provider.models?.[0] ?? provider)
  if (!p) return { ...base, error: 'Unknown model ' + model }
  base.model = p.model
  // Reserve before awaiting so concurrent siblings cannot spend the same budget.
  // Bill only reported usage. UTF-8 bytes plus envelope overhead conservatively reserve input.
  const strong = team === 'strong'
  const limit = strong ? strongOutputLimit : outputLimit
  const reservation =
    ((Buffer.byteLength(prompt) + 512) * p.inputPrice +
      limit * p.outputPrice) /
    1e6
  const cap = strong ? (settings.strongBudget ?? settings.budget) : settings.budget
  if (ledger.spent + ledger.reserved + reservation > cap)
    return { ...base, error: 'Budget limit' }
  ledger.reserved += reservation
  try {
    const url = strong
      ? 'https://api.anthropic.com/v1/messages'
      : (
          env.NEBIUS_BASE_URL || 'https://api.tokenfactory.nebius.com/v1'
        ).replace(/\/+$/, '') + '/chat/completions'
    const headers = strong
      ? {
          'x-api-key': env.ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
        }
      : { Authorization: 'Bearer ' + env.NEBIUS_API_KEY }
    const [system, ...task] = prompt.split('\n--- TASK ---\n')
    const messages = [
      {
        role: 'user',
        content: task.length ? task.join('\n--- TASK ---\n') : prompt,
      },
    ]
    const body = { model: p.model, max_tokens: limit, messages }
    // Only always-thinking models need effort turned down. Sonnet 4.6 runs
    // without thinking when the parameter is left out, as it did originally.
    if (strong && /opus-5|fable|mythos/i.test(p.model))
      body.output_config = { effort: 'low' }
    // Fast mode (Opus 5.5, Fable 5.2): up to 2.5x output speed at premium
    // rates, so STRONG_*_USD_PER_M must hold the fast prices.
    if (strong && env.STRONG_SPEED === 'fast') body.speed = 'fast'
    // Hybrid open models (DeepSeek V3.1+, Qwen3, GLM) think by default and
    // can spend the whole output budget before writing code. Chat templates
    // ignore keys they do not use, so both common spellings are sent.
    // gpt-oss is a reasoning model controlled by reasoning_effort instead.
    if (!strong && /gpt-oss/i.test(p.model)) body.reasoning_effort = 'low'
    else if (!strong)
      body.chat_template_kwargs = { thinking: false, enable_thinking: false }
    if (task.length && strong) body.system = system
    else if (task.length) messages.unshift({ role: 'system', content: system })
    const response = await fetcher(url, {
      method: 'POST',
      redirect: 'error',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(strong ? 60_000 : 15_000)]),
    })
    if (!response.ok)
      return {
        ...base,
        error: 'Provider HTTP ' + response.status,
        latencyMs: Math.round(performance.now() - start),
      }
    const data = await response.json()
    const inputTokens = strong
      ? data.usage?.input_tokens
      : data.usage?.prompt_tokens
    const outputTokens = strong
      ? data.usage?.output_tokens
      : data.usage?.completion_tokens
    if (
      ![inputTokens, outputTokens].every(
        (v) => Number.isSafeInteger(v) && v >= 0,
      )
    )
      throw Error('Missing usage')
    const costUsd =
      (inputTokens * p.inputPrice + outputTokens * p.outputPrice) / 1e6
    ledger.spent += costUsd
    const text = strong
      ? data.content
          ?.filter((x) => x.type === 'text')
          .map((x) => x.text)
          .join('\n')
      : data.choices?.[0]?.message?.content
    const code = extractCode(text)
    const message = strong ? undefined : data.choices?.[0]?.message
    return {
      model: p.model,
      costUsd,
      code: code || '',
      inputTokens,
      outputTokens,
      latencyMs: Math.round(performance.now() - start),
      ...(code
        ? {}
        : {
            error:
              outputTokens >= limit
                ? 'Reply hit the output limit before any code'
                : 'Missing JavaScript code block',
          }),
      // Diagnostics for the local run log.
      reply: {
        finish: strong ? data.stop_reason : data.choices?.[0]?.finish_reason,
        ...(strong && data.usage?.speed ? { speed: data.usage.speed } : {}),
        head: typeof text === 'string' ? text.slice(0, 240) : null,
        reasoningChars: (message?.reasoning_content ?? message?.reasoning ?? '').length,
      },
    }
  } catch (err) {
    // The provider may still bill this request. Charge its worst case so the
    // cap stays safe, flag the usage as incomplete, and let the lane go on.
    ledger.unknown = true
    ledger.spent += reservation
    const reason =
      err?.name === 'TimeoutError'
        ? 'Provider timed out after ' + (strong ? 60 : 15) + ' s'
        : err?.name === 'AbortError'
          ? 'Request cancelled'
          : err?.message === 'Missing usage'
            ? 'Provider reported no usage'
            : 'Provider connection failed'
    return {
      ...base,
      error: reason,
      unknownUsage: true,
      costUsd: reservation,
      latencyMs: Math.round(performance.now() - start),
    }
  } finally {
    ledger.reserved -= reservation
  }
}
