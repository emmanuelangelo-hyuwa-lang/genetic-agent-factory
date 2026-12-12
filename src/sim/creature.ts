import type { Creature, Frame } from '../config'
export const presets: Creature[] = [
  {
    name: 'Strider',
    width: 56,
    height: 19,
    legs: [-24, -9, 10, 24].map((x, i) => ({
      attach: { x, y: 7 },
      angle: [0.58, 0.24, -0.17, -0.5][i],
      length: [38, 42, 42, 39][i],
    })),
  },
  {
    name: 'Tripod',
    width: 48,
    height: 22,
    legs: [-20, 0, 20].map((x, i) => ({
      attach: { x, y: 9 },
      angle: [0.55, 0.1, -0.55][i],
      length: [48, 42, 44][i],
    })),
  },
]
export function randomCreature(): Creature {
  const base = presets[Math.floor(Math.random() * presets.length)]
  return {
    ...base,
    name: 'Random walker',
    legs: base.legs.map((l) => ({
      ...l,
      angle: l.angle + (Math.random() - 0.5) * 0.8,
      length: Math.round(28 + Math.random() * 30),
    })),
  }
}
export function restPose(c: Creature): Frame {
  const y = -Math.max(
    c.height / 2,
    ...c.legs.map((l) => l.attach.y + l.length * Math.cos(l.angle)),
  )
  return {
    x: 0,
    y,
    a: 0,
    legs: c.legs.map((l) => [
      l.attach.x - (Math.sin(l.angle) * l.length) / 2,
      y + l.attach.y + (Math.cos(l.angle) * l.length) / 2,
      l.angle,
    ]),
  }
}
export function rehearsalGait(legCount: number): [number, number, number, number] {
  return legCount === 3 ? [8, 0.6, -2.25, 0.35] : [8, 0.35, 0.4, 0.15]
}
const [seedRate, seedAmplitude, seedPhase, seedBias] = rehearsalGait(4)
export function oscillator(
  rate = seedRate,
  amplitude = seedAmplitude,
  phase = seedPhase,
  bias = seedBias,
) {
  return `function control(state) {
  const { t, jointAngles } = state;
  return jointAngles.map((angle, leg) =>
    ${bias.toFixed(3)} + ${amplitude.toFixed(3)} * Math.sin(t * ${rate.toFixed(3)} + leg * ${phase.toFixed(3)})
  );
}`
}
