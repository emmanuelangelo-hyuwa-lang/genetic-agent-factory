export const race = {
  // The swarm's deadline. The strong lane has none: it keeps revising until
  // the swarm finishes or it reaches the bell (safety stop at strongMaxMs).
  deadlineMs: 75_000,
  strongMaxMs: 300_000,
  // The swarm keeps breeding until the bell, the deadline or this cap.
  generations: 12,
  children: 5,
  workers: 3,
  steps: 600,
  hz: 60,
  pixelsPerMeter: 100,
  bellMeters: 3,
}
// Each hip can travel this many radians either side of its drawn rest angle.
export const hipTravel = 1.35
export type Team = 'strong' | 'swarm'
export type Point = { x: number; y: number }
export type Leg = { attach: Point; length: number; angle: number }
export type Creature = {
  name: string
  width: number
  height: number
  legs: Leg[]
}
export type Frame = {
  x: number
  y: number
  a: number
  legs: [number, number, number][]
}
export type Telemetry = {
  distances: number[]
  travelBy2s: number[][]
  flipSeconds: (number | null)[]
  maxTilt: number
  contacts: number[]
  atStop: number[]
}
export type Result = {
  status: 'ok' | 'crashed' | 'timeout'
  score: number
  reached: boolean
  frames: Frame[]
  telemetry: Telemetry
  reason?: string
}
export type Candidate = {
  id: string
  team: Team
  generation: number
  parent?: string
  code: string
  result: Result
  fate: 'active' | 'kept' | 'pruned' | 'wildcard'
  latency: number
  providerError?: boolean
  // Token Factory model that wrote this controller (mixed swarm).
  model?: string
}
export type ModelPrice = {
  model: string
  inputPrice: number
  outputPrice: number
}
export type Provider = {
  model: string
  models?: ModelPrice[]
  ready: boolean
  status: string
  inputPrice: number | null
  outputPrice: number | null
}
export type Settings = {
  providers: Record<Team, Provider>
  budget: number
  // Safety cap for the strong lane, which runs until the swarm finishes.
  strongBudget?: number
  // A hosted server asks for an access code before any paid request.
  accessRequired?: boolean
}
// Short display name: drop the vendor prefix and a trailing release date.
export const modelLabel = (id: string) =>
  id.split('/').pop()!.replace(/-\d{4}$/, '')
// One colour per swarm model, in configured order.
export const modelPalette = ['#6cb6ff', '#ff9a5c', '#e57ad6', '#5fd0b5']
export const modelColor = (id: string | undefined, models: string[]) =>
  modelPalette[Math.max(0, id ? models.indexOf(id) : 0) % modelPalette.length]
export const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v))
export const blankResult = (
  status: Result['status'],
  reason?: string,
): Result => ({
  status,
  reason,
  score: 0,
  reached: false,
  frames: [],
  telemetry: { distances: [], travelBy2s: [], flipSeconds: [], maxTilt: 0, contacts: [], atStop: [] },
})
