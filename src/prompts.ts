import { hipTravel, race, type Candidate, type Creature } from './config'
export const systemPrompt = `You write gait controllers for a deterministic 2D Matter.js walker. Reply with ONLY one fenced \`\`\`js block defining function control(state). No prose before or after it, no imports, external calls, infinite loops or async code. You have no host APIs.
Each tick, return an array with one TARGET HIP ANGLE in radians per leg. A built-in servo drives each hip toward its target at up to 7.2 rad/s, so smooth periodic targets produce smooth strides. Targets are clamped to the leg's travel range: its rest angle +/-1.35 rad.
Angles use the same frame as state.jointAngles: leg angle minus body angle. 0 points a leg straight down. Increasing the angle swings a downward foot toward negative x (backward), so a planted foot moving to a larger angle pushes the body right (+x).
State: {t, jointAngles, jointSpeeds, footContacts, bodyAngle, bodyX, bodyY, memory}. t in seconds; speeds in rad/s; y increases downward, ground at y=0, positions in px (100 px/m); memory is a persistent mutable object reset between poses. Called at 60 Hz for 10 seconds per pose. Keep the function short.`
const hints = [
  'Change stride phase between front and rear legs.',
  'Try contact-triggered push and recovery.',
  'Use body tilt to adjust the stance.',
  'Try unequal swing and push durations.',
  'Explore a different speed or offset for one leg.',
]
export function makePrompt(
  c: Creature,
  parent?: Candidate,
  sibling?: number,
  best?: Candidate,
) {
  const parts = [
    systemPrompt,
    '--- TASK ---',
    'Creature: ' + JSON.stringify(c),
    `Move right toward a bell ${race.bellMeters} m away. Scored by average final forward distance across 0 and +/-8 degree starting poses. Flipping is banned: if the body ever tips past 90 degrees, that start scores 0 and cannot ring the bell, so rolling or somersaulting never pays.`,
  ]
  parts.push(
    `This body has ${c.legs.length} legs. Return an ordinary array of exactly ${c.legs.length} finite numbers (target angles) each tick. Initialize any memory fields you use on the first tick.`,
    'Legs, left (rear, -x) to right (front, +x): ' +
      c.legs
        .map(
          (l, i) =>
            `leg ${i}: hip at x=${l.attach.x}, length ${l.length} px, rest ${l.angle.toFixed(2)} rad, range ${(l.angle - hipTravel).toFixed(2)} to ${(l.angle + hipTravel).toFixed(2)}`,
        )
        .join('; '),
    'The legs are rigid rods with one powered hip each. Walking needs alternating stance (a planted foot sweeping to a larger angle) and recovery (the foot lifting and swinging back) while other legs support the body. Keep every leg cycling on a clock: never wait for footContacts to change before moving a leg, because a planted foot can stay in contact indefinitely and the gait will freeze.',
  )
  if (parent && parent.result.status !== 'ok') {
    parts.push(
      'The previous attempt failed: ' +
        (parent.result.reason || parent.result.status),
      parent.code
        ? 'Failed controller:\n' + parent.code
        : 'No runnable code was extracted.',
      'Write a complete replacement that fixes this error. Keep the first version simple. Return one fenced js block.',
    )
    if (sibling !== undefined)
      parts.push('Possible gait: ' + hints[sibling % hints.length])
  } else if (parent)
    parts.push(
      'Parent controller:\n' + parent.code,
      'Parent score in metres: ' + parent.result.score.toFixed(3),
      'Telemetry in flat, +8°, -8° order. travelBy2s gives metres moved in each successive two-second window per pose. flipSeconds is the first tip past 90°, maxTilt is in radians, contacts are foot contact fractions per leg, atStop is the fraction of time each hip sat pinned at the end of its range (high values mean its targets exceed its range, so it stopped moving). ' +
        JSON.stringify(parent.result.telemetry, (_, value) =>
          typeof value === 'number' ? Number(value.toFixed(3)) : value,
        ),
      'Previous status: ' +
        parent.result.status +
        ' ' +
        (parent.result.reason ?? ''),
      sibling === undefined
        ? 'Revise your controller using this feedback.'
        : 'Make ONE meaningful mutation. ' + hints[sibling % hints.length],
    )
  else if (sibling !== undefined && sibling > 0)
    parts.push(
      'Start a fresh controller. Possible gait: ' +
        hints[sibling % hints.length],
    )
  if (best && best.id !== parent?.id)
    parts.push(
      `Your best working controller so far scored ${best.result.score.toFixed(2)} m. Use it as a reference for your next revision:\n${best.code}`,
    )
  return parts.join('\n')
}
