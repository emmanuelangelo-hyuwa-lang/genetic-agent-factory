import test from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core'
import release from '@jitl/quickjs-wasmfile-release-sync'
import { motorRuntime } from '../src/sim/runtime'
import { simulate } from '../src/sim/world'
import { presets, oscillator, rehearsalGait } from '../src/sim/creature'
const engine = await newQuickJSWASMModuleFromVariant(release)
function evaluate(code: string, limit = 1800, creature = presets[0]) {
  const deadline = performance.now() + limit
  return simulate(creature, () => motorRuntime(engine, code, deadline))
}
test('manual walker advances on three poses, repeats deterministically and records replay', () => {
  const result = evaluate(oscillator())
  assert(result.telemetry.distances.every((x) => x > 0.5))
  assert.equal(result.frames.length, 301)
  assert.deepEqual(result.telemetry, evaluate(oscillator()).telemetry)
})
test('both rehearsal walkers stay upright and keep walking after the initial push', () => {
  for (const creature of presets) {
    const result = evaluate(oscillator(...rehearsalGait(creature.legs.length)), 1800, creature)
    assert(result.telemetry.flipSeconds.every(t => t === null))
    for (const [i, windows] of result.telemetry.travelBy2s.entries()) {
      assert.equal(windows.length, 5)
      assert(windows.at(-1)! > 0.1)
      assert(Math.abs(windows.reduce((a, b) => a + b, 0) - result.telemetry.distances[i]) < 1e-8)
    }
  }
})
test('a target beyond the range holds the hip at its stop, reports it, and can reverse', () => {
  const result = evaluate('function control(s){return s.jointAngles.map(()=>s.t < 8 ? 9 : -9)}')
  assert(result.telemetry.atStop.every((x) => x > 0.5))
  const hip = result.frames.map(f => f.legs[0][2] - f.a - presets[0].legs[0].angle)
  const held = hip.slice(6 * 30, 8 * 30)
  assert(Math.min(...held) > 1)
  assert(Math.max(...held) - Math.min(...held) < 0.03)
  assert(hip[9 * 30] < -1)
})
test('bad controllers exit and the next fresh controller works', () => {
  for (const body of [
    'while(true){}',
    'throw Error("oops")',
    'return [NaN,0,0,0]',
    'return fetch("/")',
  ]) {
    assert.throws(() => evaluate('function control(state){' + body + '}', 100))
  }
  assert.equal(evaluate(oscillator()).status, 'ok')
})
test('a viable gait can ring the three-metre bell on every start', () => {
  const result = evaluate(oscillator(9, 0.88, 0.5, 0.28))
  assert(result.reached)
  assert(result.telemetry.flipSeconds.every((x) => x === null))
})
test('invalid target feedback identifies the leg that needs repair', () => {
  assert.throws(
    () => evaluate('function control(s){return [0,0,NaN,0]}'),
    /Leg 3 returned a non-finite target angle/,
  )
})
test('a plain open-loop sine gait keeps walking instead of jamming at the stops', () => {
  // The kind of controller a model writes first. Under the old speed contract
  // the same shape drifted into the hip stops within three seconds.
  const result = evaluate(
    'function control(s){const rest=[0.58,0.24,-0.17,-0.5],ph=[0,Math.PI,Math.PI,0];return rest.map((r,i)=>r+0.5*Math.sin(7.5*s.t+ph[i]))}',
  )
  assert(result.telemetry.atStop.every((x) => x < 0.05))
  assert(result.telemetry.travelBy2s[0].slice(1).reduce((a, b) => a + b, 0) > 0.2)
})

test('a creature holding still does not creep, even when leaning on splayed legs', () => {
  // Before foot grip, Matter's friction let a held lean slide about 0.7 m in
  // eight seconds with the legs motionless.
  const rest = presets[0].legs.map((l) => l.angle)
  for (const lean of [0, 0.6, -0.6]) {
    const result = evaluate(
      `function control(s){return ${JSON.stringify(rest.map((r) => r + lean))}}`,
    )
    for (const windows of result.telemetry.travelBy2s)
      assert(Math.abs(windows.slice(1).reduce((a, b) => a + b, 0)) < 0.03)
  }
})
test('fast vibration in place does not travel', () => {
  const result = evaluate(
    'function control(s){const r=[0.58,0.24,-0.17,-0.5];return r.map((v,i)=>v+0.3+0.3*Math.sin(60*s.t+i))}',
  )
  assert(Math.abs(result.score) < 0.2)
})

test('live controllers: a deadlocked swarm gait stops, a real Claude gait still walks', () => {
  // Both returned by the providers on 12 Dec. The swarm controller gates its
  // stride on foot contact and freezes after its first stride; without foot
  // grip the frozen body slid forward. The Claude controller scuffs its feet
  // while stepping, which an ungated grip used to penalise.
  const read = (name: string) => readFileSync(new URL('./fixtures/' + name, import.meta.url), 'utf8')
  const frozen = evaluate(read('swarm-deadlock.js'))
  for (const windows of frozen.telemetry.travelBy2s)
    assert(Math.abs(windows.slice(1).reduce((a, b) => a + b, 0)) < 0.05)
  assert(evaluate(read('claude-gait.js')).score > 1)
})

test('somersaults are banned: a start that flips scores zero and cannot ring the bell', () => {
  // Returned by the swarm on 12 Dec. It scored 1.35 m by rolling over on all
  // three starts; under the ban each flipped start scores zero.
  const code = readFileSync(new URL('./fixtures/swarm-somersault.js', import.meta.url), 'utf8')
  const result = evaluate(code)
  assert(result.telemetry.flipSeconds.every((t) => t !== null))
  assert.deepEqual(result.telemetry.distances, [0, 0, 0])
  assert.equal(result.score, 0)
  assert(!result.reached)
})
