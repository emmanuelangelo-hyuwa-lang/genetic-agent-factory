import test from 'node:test'
import assert from 'node:assert/strict'
import { startExperiment, type Snapshot } from '../src/evolution'
import { presets } from '../src/sim/creature'
import { race } from '../src/config'

test('an invalid seed triggers bounded repairs and fresh seeds, all charged to the swarm', async (t) => {
  const provider = {
    ready: true,
    status: 'Ready',
    model: 'fixture',
    inputPrice: 1,
    outputPrice: 1,
  }
  const settings = {
    providers: {
      strong: { ...provider, ready: false, status: 'Not configured' },
      swarm: provider,
    },
    budget: 0.25,
  }
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === '/api/runs') return Response.json({ id: 'fixture' })
    assert.equal(url, '/api/generate')
    return Response.json({
      code: '',
      error: 'Missing JavaScript code block',
      latencyMs: 1,
      inputTokens: 7,
      outputTokens: 3,
    })
  })
  const states: Snapshot[] = []
  await startExperiment(presets[0], settings, false, false, (s) =>
    states.push(s),
  ).done
  const final = states.at(-1)!
  const attempts = 1 + (race.generations - 1) * race.children
  assert.equal(final.nodes.length, attempts)
  assert.equal(final.lanes.swarm.input, attempts * 7)
  assert.equal(final.lanes.swarm.output, attempts * 3)
  assert.equal(final.lanes.swarm.status, `No valid controller in ${race.generations} generations`)
  assert(
    final.nodes.every(
      (n) => n.result.status === 'crashed' && n.fate === 'pruned',
    ),
  )
  assert(states.some((s) => s.message.includes('repairs and fresh seeds')))
  const recovery = final.nodes.filter((n) => n.generation === 1)
  assert(recovery.some((n) => n.parent === final.nodes[0].id))
  assert(recovery.some((n) => !n.parent))
})

test('a provider or budget stop never becomes a seed retry', async (t) => {
  const provider = {
    ready: true,
    status: 'Ready',
    model: 'fixture',
    inputPrice: 1,
    outputPrice: 1,
  }
  const settings = {
    providers: {
      strong: { ...provider, ready: false, status: 'Not configured' },
      swarm: provider,
    },
    budget: 0.25,
  }
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === '/api/runs') return Response.json({ id: 'fixture' })
    calls++
    return Response.json({
      code: '',
      error: 'Budget limit',
      inputTokens: 0,
      outputTokens: 0,
      latencyMs: 0,
    })
  })
  const states: Snapshot[] = []
  await startExperiment(presets[0], settings, false, false, (s) =>
    states.push(s),
  ).done
  assert.equal(calls, 1)
  assert.equal(states.at(-1)!.lanes.swarm.status, 'Budget limit')
})

test('a provider timeout costs one attempt; repeated failures back off and then stop the lane', async (t) => {
  const provider = { ready: true, status: 'Ready', model: 'fixture', inputPrice: 1, outputPrice: 1 }
  const settings = {
    providers: { strong: provider, swarm: { ...provider, ready: false, status: 'Not configured' } },
    budget: 0.25,
  }
  let calls = 0
  const started = performance.now()
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === '/api/runs') return Response.json({ id: 'fixture' })
    calls++
    return Response.json({
      code: '', error: 'Provider connection failed', unknownUsage: true,
      inputTokens: 0, outputTokens: 0, latencyMs: 1,
    })
  })
  const states: Snapshot[] = []
  await startExperiment(presets[0], settings, false, false, (s) => states.push(s)).done
  const final = states.at(-1)!
  // Before the cap, an instant failure made the strong lane loop thousands of times.
  assert.equal(calls, 4)
  assert.match(final.lanes.strong.status, /gave up after 4 tries/)
  assert(final.lanes.strong.unknown)
  assert(final.nodes.every((n) => n.providerError))
  assert(performance.now() - started > 6500, 'waits 1 s, 2 s and 4 s between retries')
})
test('a mixed swarm benches a model that keeps failing and carries on with the rest', async (t) => {
  const price = { inputPrice: 1, outputPrice: 1 }
  const swarm = {
    ready: true, status: 'Ready', model: 'down', ...price,
    models: [{ model: 'down', ...price }, { model: 'up', ...price }],
  }
  const settings = {
    providers: { strong: { ...swarm, models: [], ready: false, status: 'Not configured' }, swarm },
    budget: 0.25,
  }
  const asked: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/runs') return Response.json({ id: 'fixture' })
    const { model } = JSON.parse(String(init.body))
    asked.push(model)
    return Response.json(
      model === 'down'
        ? { code: '', error: 'Provider HTTP 529', inputTokens: 0, outputTokens: 0, latencyMs: 1 }
        : { code: '', error: 'Missing JavaScript code block', inputTokens: 1, outputTokens: 1, latencyMs: 1 },
    )
  })
  const states: Snapshot[] = []
  await startExperiment(presets[0], settings, false, false, (s) => states.push(s)).done
  const final = states.at(-1)!
  // Two strikes, then every later child is written by the healthy model.
  assert.equal(asked.filter((m) => m === 'down').length, 2)
  assert(asked.length > 20)
  assert.doesNotMatch(final.lanes.swarm.status, /every model failed|gave up/)
  assert(states.some((s) => /benched/.test(s.message)))
})
test('the strong agent keeps revising until the swarm finishes, then stops', async (t) => {
  const provider = { ready: true, status: 'Ready', model: 'fixture', inputPrice: 1, outputPrice: 1 }
  const settings = { providers: { strong: provider, swarm: provider }, budget: 0.25, strongBudget: 2 }
  let strongCalls = 0
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/runs') return Response.json({ id: 'fixture' })
    const { team } = JSON.parse(String(init.body))
    if (team === 'strong') strongCalls++
    // Twelve swarm generations take far longer than one strong reply.
    await new Promise((r) => setTimeout(r, team === 'strong' ? 1 : 5))
    return Response.json({ code: '', error: 'Missing JavaScript code block', inputTokens: 1, outputTokens: 1, latencyMs: 1 })
  })
  const states: Snapshot[] = []
  await startExperiment(presets[0], settings, false, false, (s) => states.push(s)).done
  const final = states.at(-1)!
  assert.equal(final.lanes.strong.status, 'Swarm finished')
  assert.match(final.lanes.swarm.status, /No valid controller/)
  assert(strongCalls > 1)
})
