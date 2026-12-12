import test from 'node:test'
import assert from 'node:assert/strict'
import { nextParents, pickModel, survivors } from '../src/evolution'
import { blankResult, type Candidate } from '../src/config'
test('selection preserves the best two and the most distinct lower-half gait', () => {
  const make = (
    id: string,
    score: number,
    contacts: number[],
    status: 'ok' | 'crashed' = 'ok',
  ): Candidate => ({
    id,
    team: 'swarm',
    generation: 1,
    code: '',
    fate: 'active',
    latency: 0,
    result: {
      ...blankResult(status),
      score,
      telemetry: { ...blankResult(status).telemetry, contacts },
    },
  })
  const group = [
    make('a', 4, [1, 0]),
    make('b', 3, [0.9, 0]),
    make('c', 2, [0.9, 0.1]),
    make('d', 1, [0, 1]),
    make('e', 0, [0.7, 0]),
    make('bad', 0, [0, 0], 'crashed'),
  ]
  const selection = survivors(group)
  assert.deepEqual(
    selection.winners.map((n) => n.id),
    ['a', 'b'],
  )
  assert.equal(selection.wildcard?.id, 'd')
  assert.equal(survivors(group.slice(0, 2)).wildcard, undefined)
})

test('elitism keeps the best-ever parent until a child beats it', () => {
  const node = (id: string, score: number): Candidate => ({
    id, team: 'swarm', generation: 0, code: '', fate: 'kept', latency: 0,
    result: { ...blankResult('ok'), score },
  })
  const seed = node('P0.1', 2.68)
  const first = nextParents(undefined, [seed])
  assert.equal(first.elite, seed)
  assert.equal(first.carried, undefined)
  assert.deepEqual(first.parents, [seed])
  // A weaker generation: the seed is carried forward ahead of the new winners.
  const weak = [node('P1.1', 0.9), node('P1.2', 0.5)], wild = node('P1.4', -0.3)
  const second = nextParents(first.elite, weak, wild)
  assert.equal(second.carried, seed)
  assert.deepEqual(second.parents.map((n) => n.id), ['P0.1', 'P1.1', 'P1.2', 'P1.4'])
  // A child beats it: the child becomes the elite and nothing old is carried.
  const strong = [node('P2.3', 3.1), node('P2.1', 1)]
  const third = nextParents(second.elite, strong)
  assert.equal(third.elite, strong[0])
  assert.equal(third.carried, undefined)
  assert.deepEqual(third.parents, strong)
})
test('mixed swarm children inherit the parent model and the last slots try the others', () => {
  const models = ['deepseek', 'glm', 'oss']
  const parent = { model: 'glm' } as Candidate
  const picks = [0, 1, 2, 3, 4].map((i) => pickModel(models, parent, i, 5))
  assert.deepEqual(picks, ['glm', 'glm', 'glm', 'deepseek', 'oss'])
  // Founders and parentless repairs spread across every model.
  assert.deepEqual([0, 1, 2].map((i) => pickModel(models, undefined, i, 3)), models)
  assert.equal(pickModel(['solo'], parent, 4, 5), 'solo')
})
