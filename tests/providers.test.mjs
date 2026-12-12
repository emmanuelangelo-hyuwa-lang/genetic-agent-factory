import test from 'node:test'
import assert from 'node:assert/strict'
import { extractCode, configuration, generate, makeLedger } from '../server/providers.mjs'
const env = {
  NEBIUS_API_KEY: 'fixture',
  CHEAP_MODEL_ID: 'fixture',
  CHEAP_INPUT_USD_PER_M: '1',
  CHEAP_OUTPUT_USD_PER_M: '2',
  ANTHROPIC_API_KEY: 'fixture',
  STRONG_MODEL_ID: 'fixture',
  STRONG_INPUT_USD_PER_M: '3',
  STRONG_OUTPUT_USD_PER_M: '4',
}
const code = 'function control(s){ return s.jointAngles.map(()=>0) }'
const responseText = 'Here\n```js\n' + code + '\n```'
for (const team of ['strong', 'swarm'])
  test(
    team + ' extracts fenced code and accounts actual reported usage',
    async () => {
      const settings = configuration(env),
        ledger = makeLedger()
      const result = await generate({
        team,
        prompt: 'Contract\n--- TASK ---\nSeed',
        ledger,
        settings,
        env,
        signal: new AbortController().signal,
        fetcher: async (url, options) => {
          const body = JSON.parse(options.body)
          assert.equal(body.model, 'fixture')
          assert(url.includes(team === 'strong' ? 'anthropic' : 'nebius'))
          return Response.json(
            team === 'strong'
              ? {
                  content: [{ type: 'text', text: responseText }],
                  usage: { input_tokens: 12, output_tokens: 8 },
                }
              : {
                  choices: [{ message: { content: responseText } }],
                  usage: { prompt_tokens: 12, completion_tokens: 8 },
                },
          )
        },
      })
      assert.equal(result.code, code)
      assert.equal(result.inputTokens, 12)
      assert.equal(result.outputTokens, 8)
      assert.equal(ledger.spent, (team === 'strong' ? 68 : 28) / 1e6)
      assert.equal(ledger.reserved, 0)
    },
  )
test('no guessed rates, missing providers and exhausted budgets do not generate', async () => {
  assert.equal(configuration({}).providers.strong.ready, false)
  assert.equal(
    configuration({ ...env, CHEAP_INPUT_USD_PER_M: '' }).providers.swarm
      .inputPrice,
    null,
  )
  const result = await generate({
    team: 'swarm',
    prompt: 'test',
    ledger: makeLedger(),
    settings: { ...configuration(env), budget: 0.000001 },
    env,
    signal: new AbortController().signal,
    fetcher: () => assert.fail(),
  })
  assert.equal(result.error, 'Budget limit')
})
test('parallel calls reserve from one shared cap before dispatch', async () => {
  const settings = { ...configuration(env), budget: 0.004 },
    ledger = makeLedger()
  let settle
  const pending = new Promise((r) => {
    settle = r
  })
  const args = {
    team: 'swarm',
    prompt: 'fixture',
    settings,
    ledger,
    env,
    signal: new AbortController().signal,
  }
  const first = generate({ ...args, fetcher: () => pending })
  const rejected = await generate({
    ...args,
    fetcher: () => assert.fail('over budget'),
  })
  assert.equal(rejected.error, 'Budget limit')
  settle(
    Response.json({
      usage: { prompt_tokens: 10, completion_tokens: 10 },
      choices: [{ message: { content: 'plain prose' } }],
    }),
  )
  const response = await first
  assert.equal(response.error, 'Missing JavaScript code block')
  assert.equal(ledger.spent, 30 / 1e6)
  assert.equal(ledger.reserved, 0)
})
test('unreported usage is charged at worst case and does not block the next request', async () => {
  const ledger = makeLedger()
  const args = {
    team: 'swarm',
    prompt: 'test',
    settings: configuration(env),
    ledger,
    env,
    signal: new AbortController().signal,
  }
  const missing = await generate({
    ...args,
    fetcher: async () => Response.json({ choices: [] }),
  })
  assert(missing.unknownUsage)
  assert.equal(missing.error, 'Provider reported no usage')
  assert(ledger.spent > 0)
  assert.equal(ledger.reserved, 0)
  const next = await generate({
    ...args,
    fetcher: async () =>
      Response.json({
        usage: { prompt_tokens: 1, completion_tokens: 1 },
        choices: [{ message: { content: '```js\nfunction control(s){return s.jointAngles}\n```' } }],
      }),
  })
  assert.equal(next.error, undefined)
  assert.equal(next.code, 'function control(s){return s.jointAngles}')
})

test('code extraction tolerates untagged, unclosed and multiple fences', () => {
  const fn = 'function control(s){ return s.jointAngles }'
  assert.equal(extractCode('```\n' + fn + '\n```'), fn)
  assert.equal(extractCode('Sure:\n```javascript\n' + fn), fn)
  assert.equal(extractCode('```js\nconst a = 1\n```\n```js\n' + fn + '\n```'), fn)
  assert.equal(extractCode('no code here'), '')
})
test('mixed swarm prices each call with the model it named', async () => {
  const env = {
    NEBIUS_API_KEY: 'test', CHEAP_MODEL_ID: 'main', CHEAP_INPUT_USD_PER_M: '1', CHEAP_OUTPUT_USD_PER_M: '2',
    CHEAP_EXTRA_MODELS: 'cheap:0.1:0.2, oss-gpt-oss:0.5:1, broken:x:1', RUN_BUDGET_USD: '100',
  }
  const settings = configuration(env)
  assert.deepEqual(settings.providers.swarm.models.map((m) => m.model), ['main', 'cheap', 'oss-gpt-oss'])
  const bodies = []
  const fetcher = async (_url, init) => {
    bodies.push(JSON.parse(init.body))
    return Response.json({
      choices: [{ message: { content: '```js\nfunction control(s){return [0]}\n```' } }],
      usage: { prompt_tokens: 1_000_000, completion_tokens: 1_000_000 },
    })
  }
  const ledger = makeLedger()
  const run = (model) => generate({ team: 'swarm', prompt: 'x', model, ledger, settings, env, signal: new AbortController().signal, fetcher })
  const cheap = await run('cheap')
  assert.equal(cheap.model, 'cheap')
  assert.ok(Math.abs(cheap.costUsd - 0.3) < 1e-9)
  assert.equal(bodies[0].model, 'cheap')
  assert.deepEqual(bodies[0].chat_template_kwargs, { thinking: false, enable_thinking: false })
  await run('oss-gpt-oss')
  assert.equal(bodies[1].reasoning_effort, 'low')
  assert.equal(bodies[1].chat_template_kwargs, undefined)
  assert.match((await run('unlisted')).error, /Unknown model/)
  assert.equal(bodies.length, 2)
})
test('strong fast mode is sent only when STRONG_SPEED=fast', async () => {
  const env = { ANTHROPIC_API_KEY: 'test', STRONG_MODEL_ID: 'claude-opus-5-5', STRONG_INPUT_USD_PER_M: '8', STRONG_OUTPUT_USD_PER_M: '40' }
  const bodies = []
  const fetcher = async (_url, init) => {
    bodies.push(JSON.parse(init.body))
    return Response.json({ content: [{ type: 'text', text: '```js\nfunction control(s){return [0]}\n```' }], usage: { input_tokens: 10, output_tokens: 10, speed: 'fast' }, stop_reason: 'end_turn' })
  }
  for (const speed of [undefined, 'fast']) {
    const e = { ...env, ...(speed ? { STRONG_SPEED: speed } : {}) }
    await generate({ team: 'strong', prompt: 'x', ledger: makeLedger(), settings: configuration(e), env: e, signal: new AbortController().signal, fetcher })
  }
  assert.equal(bodies[0].speed, undefined)
  assert.equal(bodies[1].speed, 'fast')
  assert.deepEqual(bodies[1].output_config, { effort: 'low' })
})
