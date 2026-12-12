import {
  race,
  clamp,
  blankResult,
  type Team,
  type Creature,
  type Settings,
  type Candidate,
} from './config'
import { makePrompt } from './prompts'
import { modelLabel } from './config'
import { score } from './sim/score'
import { oscillator, rehearsalGait } from './sim/creature'
export type Lane = {
  status: string
  input: number
  output: number
  spend: number
  elapsed: number
  unknown: boolean
}
export type Snapshot = {
  nodes: Candidate[]
  lanes: Record<Team, Lane>
  elapsed: number
  phase: 'ready' | 'running' | 'voting' | 'finished'
  generation: number
  message: string
  voteIds: string[]
}
export function initialState(): Snapshot {
  const lane = () => ({
    status: 'Ready',
    input: 0,
    output: 0,
    spend: 0,
    elapsed: 0,
    unknown: false,
  })
  return {
    nodes: [],
    lanes: { strong: lane(), swarm: lane() },
    elapsed: 0,
    phase: 'ready',
    generation: 0,
    message: 'Ready for selection',
    voteIds: [],
  }
}
export function survivors(nodes: Candidate[]) {
  const ranked = nodes
    .filter((n) => n.result.status === 'ok')
    .sort((a, b) => b.result.score - a.result.score)
  const winners = ranked.slice(0, 2)
  const signatures = (n: Candidate) => [
    ...n.result.telemetry.contacts,
    Math.min(n.result.telemetry.maxTilt, Math.PI) / Math.PI,
  ]
  const difference = (n: Candidate) =>
    Math.min(
      ...winners.map((w) =>
        signatures(w).reduce((s, x, i) => s + (x - signatures(n)[i]) ** 2, 0),
      ),
    )
  const wildcard = ranked
    .slice(Math.max(2, Math.floor(ranked.length / 2)))
    .sort((a, b) => difference(b) - difference(a))[0]
  return { winners, wildcard }
}
// Elitism: the best controller found so far stays a parent until a child
// beats it, so a weak generation cannot erase the swarm's progress.
export function nextParents(
  elite: Candidate | undefined,
  winners: Candidate[],
  wildcard?: Candidate,
) {
  const champion =
    elite && (!winners[0] || elite.result.score >= winners[0].result.score)
      ? elite
      : winners[0]
  const carried = champion && !winners.includes(champion) ? [champion] : []
  return {
    elite: champion,
    carried: carried[0],
    parents: [...carried, ...winners, ...(wildcard ? [wildcard] : [])],
  }
}
// Mixed swarm: a child usually inherits its parent's model, and the last
// slots of each batch mutate to the other models so every model keeps getting
// tried. Selection then decides which models' controllers survive.
export function pickModel(
  models: string[],
  parent: Candidate | undefined,
  index: number,
  slots: number,
) {
  if (models.length < 2) return models[0]
  if (!parent?.model || !models.includes(parent.model))
    return models[index % models.length]
  const others = models.filter((m) => m !== parent.model)
  const mutateFrom = slots - others.length
  return index < mutateFrom
    ? parent.model
    : others[(index - mutateFrom) % others.length]
}
export function transientProviderError(error: string) {
  return (
    error === 'Provider connection lost' ||
    error.startsWith('Provider timed out') ||
    error === 'Provider connection failed' ||
    error === 'Provider reported no usage' ||
    error === 'Provider HTTP 429' ||
    /^Provider HTTP 5\d\d$/.test(error)
  )
}
function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    const abort = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, ms)
    signal.addEventListener('abort', abort, { once: true })
  })
}
// The rehearsal mutates an explicit local genome. It never fabricates a provider response or a bill.
function rehearsalCode(
  parent: Candidate | undefined,
  legCount: number,
  index: number,
) {
  const inherited = parent?.code.match(/^\/\/ Genome: (.+)/)?.[1]
  const genes: number[] = inherited
    ? JSON.parse(inherited)
    : rehearsalGait(legCount)
  if (parent) {
    const steps = [2, 0.45, 1.7, 0.4]
    const trait = index % 4
    genes[trait] += (Math.random() * 2 - 1) * steps[trait]
    genes[0] = clamp(genes[0], 1.5, 10)
    genes[1] = clamp(genes[1], 0.2, 1.3)
  }
  return (
    '// Genome: ' +
    JSON.stringify(genes.map((x) => +x.toFixed(3))) +
    '\n' +
    oscillator(genes[0], genes[1], genes[2], genes[3])
  )
}
export type Handle = {
  stop: () => void
  vote: (ids: string[]) => void
  done: Promise<void>
}
// A hosted copy asks once per browser session for the code that unlocks
// paid runs. Rehearsal never needs it.
const accessKey = 'gaf-access-code'
function accessCode() {
  const saved = sessionStorage.getItem(accessKey)
  if (saved) return saved
  const typed = window.prompt('Access code for live runs (they spend real API credit):')?.trim()
  if (typed) sessionStorage.setItem(accessKey, typed)
  return typed || ''
}

export function startExperiment(
  c: Creature,
  settings: Settings,
  rehearsal: boolean,
  stage: boolean,
  update: (s: Snapshot) => void,
): Handle {
  const s = initialState(),
    abort = new AbortController(),
    start = performance.now()
  let runId = '',
    pausedAt = 0,
    pausedTotal = 0,
    voteResolve: ((ids: string[]) => void) | undefined
  let strongWork: Promise<unknown> | undefined,
    votePending = false,
    swarmRacing = false,
    access: Record<string, string> = {}
  const uncertain = { strong: 0, swarm: 0 }
  // Consecutive provider failures per team. Each one waits longer before the
  // next request; four in a row means the provider or proxy is down.
  const providerFailures = { strong: 0, swarm: 0 }
  const maxProviderFailures = 4
  const alive = (team: Team) => s.lanes[team].status === 'Running'
  const elapsed = () => (pausedAt || performance.now()) - start - pausedTotal
  function publish() {
    s.elapsed = elapsed()
    for (const team of ['strong', 'swarm'] as const)
      if (alive(team)) s.lanes[team].elapsed = s.elapsed
    update({
      ...s,
      nodes: [...s.nodes],
      lanes: { strong: { ...s.lanes.strong }, swarm: { ...s.lanes.swarm } },
      voteIds: [...s.voteIds],
    })
  }
  function halt(status: string) {
    if (abort.signal.aborted) return
    publish()
    for (const team of ['strong', 'swarm'] as const)
      if (alive(team)) {
        s.lanes[team].status = status
        s.lanes[team].unknown ||= uncertain[team] > 0
      }
    abort.abort(new DOMException(status, 'AbortError'))
    voteResolve?.([])
    publish()
  }
  // Rehearsal keeps one shared deadline. Live, only the swarm has one; the
  // strong lane runs until the bell or its budget (safety stop strongMaxMs).
  const strongLimit = rehearsal ? race.deadlineMs : race.strongMaxMs
  const timer = setInterval(() => {
    const t = elapsed()
    if (t >= Math.max(race.deadlineMs, strongLimit)) return halt('Deadline')
    if (t >= race.deadlineMs && alive('swarm')) {
      s.lanes.swarm.status = 'Deadline'
      s.lanes.swarm.unknown ||= uncertain.swarm > 0
    }
    if (t >= strongLimit && alive('strong')) {
      s.lanes.strong.status = 'Deadline'
      s.lanes.strong.unknown ||= uncertain.strong > 0
    }
    publish()
  }, 120)
  async function candidate(
    team: Team,
    generation: number,
    index: number,
    parent?: Candidate,
    best?: Candidate,
    model?: string,
  ) {
    if (!alive(team) || abort.signal.aborted) return
    let code = '',
      latency = 0,
      error = '',
      providerError = false
    if (rehearsal) {
      await wait(team === 'strong' ? 5200 : 3500 + index * 300, abort.signal)
      const mutation = team === 'strong' ? generation - 1 : index
      code = rehearsalCode(parent, c.legs.length, mutation)
      latency = 0
    } else {
      uncertain[team]++
      try {
        const res = await fetch('/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-run-id': runId, ...access },
          body: JSON.stringify({
            team,
            ...(model ? { model } : {}),
            prompt: makePrompt(
              c, parent, team === 'swarm' ? index : undefined, best,
            ),
          }),
          signal: abort.signal,
        })
        if (!res.ok) throw Error('Proxy HTTP ' + res.status)
        const data = await res.json()
        code = data.code || ''
        latency = data.latencyMs
        error = data.error || ''
        s.lanes[team].input += data.inputTokens
        s.lanes[team].output += data.outputTokens
        s.lanes[team].spend += data.costUsd ?? 0
        s.lanes[team].unknown ||= !!data.unknownUsage
      } catch (err) {
        if (abort.signal.aborted) throw err
        error = 'Provider connection lost'
        s.lanes[team].unknown = true
      } finally {
        uncertain[team]--
      }
      // A timeout or dropped connection costs one attempt. Budget limits,
      // missing configuration and rejected requests still end the lane.
      providerError = transientProviderError(error)
      // Mixed swarm: an outage benches that model; the others carry on.
      if (team === 'swarm' && model && swarmModels.length > 1) {
        if (providerError) {
          const failures = (modelFailures.get(model) ?? 0) + 1
          modelFailures.set(model, failures)
          if (failures >= 2 && !benched.has(model)) {
            benched.add(model)
            s.message = `${modelLabel(model)} benched after ${failures} provider failures · swarm continues on ${swarmModels.length - benched.size}`
          }
          if (benched.size === swarmModels.length) {
            if (alive(team))
              s.lanes[team].status = error + ' · every model failed'
            publish()
            return
          }
        } else modelFailures.set(model, 0)
      } else if (providerError) {
        const failures = ++providerFailures[team]
        if (failures >= maxProviderFailures) {
          if (alive(team)) s.lanes[team].status = error + ' · gave up after ' + failures + ' tries'
          publish()
          return
        }
        await wait(Math.min(8000, 1000 * 2 ** (failures - 1)), abort.signal)
      } else providerFailures[team] = 0
      if (
        error &&
        error !== 'Missing JavaScript code block' &&
        error !== 'Reply hit the output limit before any code' &&
        !providerError
      ) {
        if (alive(team)) s.lanes[team].status = error
        publish()
        return
      }
    }
    const result = error
      ? blankResult('crashed', error)
      : await score(c, code, abort.signal)
    if (abort.signal.aborted) return
    // Replies that land after a lane's deadline do not count.
    if (s.lanes[team].status === 'Deadline') return
    const n: Candidate = {
      id: (team === 'strong' ? 'S' : 'P') + generation + '.' + (index + 1),
      generation,
      team,
      parent: parent?.id,
      code,
      result,
      fate: 'active',
      latency,
      ...(providerError ? { providerError: true } : {}),
      ...(model ? { model } : {}),
    }
    if (result.reached && s.lanes[team].status !== 'Reached bell') {
      s.lanes[team].elapsed = elapsed()
      s.lanes[team].status = 'Reached bell'
    }
    s.nodes.push(n)
    publish()
    return n
  }
  async function strongLane() {
    let best: Candidate | undefined
    let previous: Candidate | undefined
    for (let n = 0; alive('strong') && !abort.signal.aborted; n++) {
      while (votePending && !abort.signal.aborted) await wait(75, abort.signal)
      // The strong agent keeps going for as long as the swarm races.
      if (swarmRacing && !alive('swarm')) {
        s.lanes.strong.status = 'Swarm finished'
        break
      }
      const job = candidate('strong', n, 0, previous, best)
      strongWork = job
      const node = await job
      strongWork = undefined
      if (!node) break
      // A provider hiccup carries no information about the controller, so
      // retry from the same previous attempt.
      if (node.providerError) continue
      previous = node
      if (
        node.result.status === 'ok' &&
        (!best || node.result.score > best.result.score)
      )
        best = node
      if (node.result.reached) {
        s.lanes.strong.status = 'Reached bell'
        break
      }
    }
    publish()
  }
  const swarmModels = (settings.providers.swarm.models ?? []).map((m) => m.model)
  const modelFailures = new Map<string, number>()
  const benched = new Set<string>()
  const activeModels = () => {
    const live = swarmModels.filter((m) => !benched.has(m))
    return live.length ? live : swarmModels
  }
  async function swarmLane() {
    let parents: Candidate[] = []
    let failedAttempts: Candidate[] = []
    let elite: Candidate | undefined
    for (
      let g = 0;
      g < race.generations && alive('swarm') && !abort.signal.aborted;
      g++
    ) {
      s.generation = g
      publish()
      // A mixed swarm seeds one founder per model.
      const slots = g === 0 ? Math.max(1, swarmModels.length) : race.children
      const jobs = Array.from({ length: slots }, (_, i) => {
        let parent: Candidate | undefined
        if (parents.length) parent = parents[i % parents.length]
        else if (failedAttempts.length && i % 2 === 0)
          parent = failedAttempts[i % failedAttempts.length]
        const model = rehearsal
          ? undefined
          : pickModel(activeModels(), parent, i, slots)
        return candidate('swarm', g, i, parent, undefined, model)
      })
      const generation = (await Promise.all(jobs)).filter(
        (n): n is Candidate => !!n,
      )
      if (abort.signal.aborted) break
      const { winners, wildcard } = survivors(generation)
      for (const n of generation)
        n.fate = winners.includes(n)
          ? 'kept'
          : n === wildcard
            ? 'wildcard'
            : 'pruned'
      if (generation.some((n) => n.result.reached)) {
        s.lanes.swarm.status = 'Reached bell'
        publish()
        break
      }
      if (!alive('swarm')) break
      if (winners.length) {
        const next = nextParents(elite, winners, wildcard)
        elite = next.elite
        parents = next.parents
        failedAttempts = []
        s.message =
          g === 0
            ? (swarmModels.length > 1 ? `${generation.length} founders evaluated · spawning five children` : 'Seed evaluated · spawning five children')
            : `Generation ${g} · kept ${winners.length} best${wildcard ? ' + one wildcard' : ''}${next.carried ? ` + elite ${next.carried.id}` : ''}`
      } else if (g + 1 < race.generations) {
        failedAttempts = generation.filter((n) => !n.providerError)
        s.message = parents.length
          ? `Generation ${g} failed · retrying from the last working parents`
          : `Generation ${g} failed · trying repairs and fresh seeds`
      }
      if (stage && g === 2 && parents.length) {
        votePending = true
        await strongWork
        if (abort.signal.aborted) break
        pausedAt = performance.now()
        s.phase = 'voting'
        s.voteIds = parents.map((n) => n.id)
        const vote = new Promise<string[]>((r) => {
          voteResolve = r
        })
        publish()
        const ids = await vote
        voteResolve = undefined
        pausedTotal += performance.now() - pausedAt
        pausedAt = 0
        votePending = false
        for (const n of parents) if (!ids.includes(n.id)) n.fate = 'pruned'
        parents = parents.filter((n) => ids.includes(n.id))
        if (elite && !ids.includes(elite.id)) elite = undefined
        s.voteIds = []
        s.phase = 'running'
        if (!parents.length) {
          if (alive('swarm')) s.lanes.swarm.status = 'Audience stopped'
          break
        }
      }
      publish()
    }
    if (alive('swarm'))
      s.lanes.swarm.status = parents.length
        ? 'Generation limit'
        : `No valid controller in ${race.generations} generations`
    publish()
  }
  for (const team of ['strong', 'swarm'] as const)
    s.lanes[team].status =
      rehearsal || settings.providers[team].ready
        ? 'Running'
        : settings.providers[team].status
  s.phase = 'running'
  publish()
  const done = (async () => {
    try {
      if (!rehearsal) {
        if (settings.accessRequired) {
          const code = accessCode()
          if (!code) throw Error('Access code needed for live runs')
          access = { 'x-access-code': code }
        }
        const res = await fetch('/api/runs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...access },
          body: '{}',
          signal: abort.signal,
        })
        if (res.status === 401) {
          sessionStorage.removeItem(accessKey)
          throw Error('Wrong access code')
        }
        if (!res.ok) {
          const reason = await res.json().catch(() => null)
          throw Error(reason?.error || 'Could not start run')
        }
        runId = (await res.json()).id
      }
      swarmRacing = alive('swarm')
      await Promise.all([strongLane(), swarmLane()])
    } catch (err) {
      if (!abort.signal.aborted)
        halt(err instanceof Error ? err.message : 'Run interrupted')
    } finally {
      clearInterval(timer)
      s.phase = 'finished'
      s.voteIds = []
      s.message = 'Experiment complete'
      publish()
    }
  })()
  return {
    stop: () => halt('Stopped'),
    vote: (ids) => voteResolve?.(ids),
    done,
  }
}
