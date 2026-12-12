import Matter from 'matter-js'
import { clamp, hipTravel, race, type Creature, type Frame, type Result } from '../config'
import { restPose } from './creature'
const { Bodies, Body, Composite, Constraint, Engine, Vector } = Matter
export type Sensor = {
  t: number
  jointAngles: number[]
  jointSpeeds: number[]
  footContacts: boolean[]
  bodyAngle: number
  bodyX: number
  bodyY: number
}
export interface Controller {
  tick(s: Sensor): number[]
  dispose(): void
}
const motorSpeed = 7.2
// Built-in hip servo: rad/s of commanded speed per radian of angle error.
const servoGain = 21.6
// A hip within this distance of its stop counts as pinned against it.
const stopMargin = 0.1
// Static friction. Matter's velocity-only friction lets a loaded foot creep a
// little every tick, so a creature holding a lean slid forward with its legs
// still. A nearly stationary planted foot is held by a weak spring to where it
// stopped. It lets go when the foot lifts or is dragged past the slip
// distance. A foot already scuffing faster than stillPx per tick is left to
// Matter's kinetic friction, so real gaits that drag a foot are not penalised.
const footGrip = { stiffness: 0.01, slipPx: 3, liftPx: 0.6, touchPx: 1, stillPx: 0.3 }

function runPose(
  c: Creature,
  tilt: number,
  controller: Controller,
  record: boolean,
) {
  const engine = Engine.create({
    positionIterations: 8,
    constraintIterations: 4,
  })
  const y = restPose(c).y
  const options = {
    collisionFilter: { group: -1 },
    friction: 0.95,
    frictionStatic: 3,
    restitution: 0,
    chamfer: { radius: 3 },
  }
  const body = Bodies.rectangle(0, y, c.width, c.height, {
    ...options,
    density: 0.0017,
  })
  const ground = Bodies.rectangle(0, 50, 100_000, 100, {
    isStatic: true,
    friction: 1,
  })
  const legs = c.legs.map((l) => {
    const end = Vector.rotate({ x: 0, y: l.length / 2 }, l.angle)
    const limb = Bodies.rectangle(
      l.attach.x + end.x,
      y + l.attach.y + end.y,
      7,
      l.length,
      { ...options, density: 0.0016, angle: l.angle },
    )
    const joint = Constraint.create({
      bodyA: body,
      pointA: { ...l.attach },
      bodyB: limb,
      pointB: Vector.neg(end),
      length: 0,
      stiffness: 0.95,
    })
    Composite.add(engine.world, [limb, joint])
    return limb
  })
  Composite.add(engine.world, [body, ground])
  const pivot = { x: 0, y }
  const parts = [body, ...legs]
  for (const part of parts) {
    Body.setPosition(
      part,
      Vector.add(pivot, Vector.rotate(Vector.sub(part.position, pivot), tilt)),
    )
    Body.rotate(part, tilt)
  }
  const lowest = Math.max(
    ...parts.flatMap((part) => part.vertices.map((v) => v.y)),
  )
  for (const part of parts) Body.translate(part, { x: 0, y: -0.5 - lowest })
  let maxTilt = 0,
    flip: number | null = null,
    reached = false
  const contacts = legs.map(() => 0)
  const pinned = legs.map(() => 0)
  const feet = legs.map(() => false)
  const soles = legs.map((leg, i) => {
    const axis = Vector.rotate({ x: 0, y: 1 }, leg.angle)
    return leg.vertices.filter(
      (v) => Vector.dot(Vector.sub(v, leg.position), axis) > c.legs[i].length / 4,
    )
  })
  const grips: (Matter.Constraint | null)[] = legs.map(() => null)
  const lastTip: (Matter.Vector | null)[] = legs.map(() => null)
  const travelBy2s: number[] = []
  let lastX = body.position.x
  const frames: Frame[] = []
  function recordFrame() {
    frames.push({
      x: body.position.x,
      y: body.position.y,
      a: body.angle,
      legs: legs.map((l) => [l.position.x, l.position.y, l.angle]),
    })
  }
  if (record) recordFrame()
  for (let step = 0; step < race.steps; step++) {
    const t = step / race.hz
    const angles = legs.map((l) =>
      Math.atan2(
        Math.sin(l.angle - body.angle),
        Math.cos(l.angle - body.angle),
      ),
    )
    const speeds = legs.map(
      (l) => (l.angularVelocity - body.angularVelocity) * race.hz,
    )
    soles.forEach((sole, i) => {
      const bottom = Math.max(...sole.map((vertex) => vertex.y))
      feet[i] = bottom >= (feet[i] ? -3 : -0.75)
    })
    legs.forEach((leg, i) => {
      const tip = Vector.add(
        leg.position,
        Vector.rotate({ x: 0, y: c.legs[i].length / 2 }, leg.angle),
      )
      const prev = lastTip[i]
      lastTip[i] = { ...tip }
      const still = !prev || Math.abs(tip.x - prev.x) < footGrip.stillPx
      const grip = grips[i]
      if (grip) {
        const slip = Vector.magnitude(Vector.sub(tip, grip.pointB))
        if (tip.y < -footGrip.liftPx || slip > footGrip.slipPx) {
          Composite.remove(engine.world, grip)
          grips[i] = null
        }
      } else if (feet[i] && still && tip.y > -footGrip.touchPx) {
        grips[i] = Constraint.create({
          bodyA: leg,
          pointA: Vector.sub(tip, leg.position),
          pointB: { ...tip },
          length: 0,
          stiffness: footGrip.stiffness,
        })
        Composite.add(engine.world, grips[i]!)
      }
    })
    const commands = controller.tick({
      t,
      jointAngles: angles,
      jointSpeeds: speeds,
      footContacts: [...feet],
      bodyAngle: body.angle,
      bodyX: body.position.x,
      bodyY: body.position.y,
    })
    if (
      !Array.isArray(commands) ||
      commands.length !== legs.length ||
      !commands.every(Number.isFinite)
    )
      throw Error('Invalid target angles')
    for (const [i, leg] of legs.entries()) {
      if (feet[i]) contacts[i]++
      const rest = c.legs[i].angle
      const delta = angles[i] - rest
      const offset = Math.atan2(Math.sin(delta), Math.cos(delta))
      if (Math.abs(offset) > hipTravel - stopMargin) pinned[i]++
      // Controllers command a target hip angle in the same frame as
      // jointAngles. The servo tracks it, so open-loop gaits cannot drift
      // into the stops. Targets beyond the travel range are clamped to it.
      const goal = clamp(commands[i] - rest, -hipTravel, hipTravel)
      // Brake the outward stroke as the hip approaches its stop.
      const target = clamp(
        clamp(servoGain * (goal - offset), -motorSpeed, motorSpeed),
        clamp(18 * (-hipTravel - offset), -motorSpeed, motorSpeed),
        clamp(18 * (hipTravel - offset), -motorSpeed, motorSpeed),
      )
      const change = clamp((target - speeds[i]) / race.hz, -0.048, 0.048)
      const ratio = body.inertia / (body.inertia + leg.inertia)
      Body.setAngularVelocity(leg, leg.angularVelocity + change * ratio)
      Body.setAngularVelocity(body, body.angularVelocity - change * (1 - ratio))
    }
    Engine.update(engine, 1000 / race.hz)
    maxTilt = Math.max(maxTilt, Math.abs(body.angle))
    if (flip === null && Math.abs(body.angle) > Math.PI / 2)
      flip = (step + 1) / race.hz
    // No somersaults: the bell only counts while the body is still upright.
    reached ||=
      flip === null && body.position.x >= race.bellMeters * race.pixelsPerMeter
    if ((step + 1) % (2 * race.hz) === 0) {
      travelBy2s.push((body.position.x - lastX) / race.pixelsPerMeter)
      lastX = body.position.x
    }
    if (record && (step + 1) % 2 === 0) recordFrame()
  }
  // A start where the body tipped past 90 degrees scores zero. The replay and
  // travelBy2s still show what happened.
  const distance = flip === null ? body.position.x / race.pixelsPerMeter : 0
  Composite.clear(engine.world, false)
  Engine.clear(engine)
  return {
    frames,
    distance,
    maxTilt,
    flip,
    reached,
    travelBy2s,
    contacts: contacts.map((t) => t / race.steps),
    pinned: pinned.map((t) => t / race.steps),
  }
}
export function simulate(c: Creature, create: () => Controller): Result {
  const poses = [0, 8, -8].map((angle, i) => {
    const controller = create()
    try {
      return runPose(c, (angle * Math.PI) / 180, controller, i === 0)
    } finally {
      controller.dispose()
    }
  })
  const distances = poses.map((p) => p.distance)
  return {
    status: 'ok',
    score: distances.reduce((a, b) => a + b) / 3,
    reached: poses.every((p) => p.reached),
    frames: poses[0].frames,
    telemetry: {
      distances,
      travelBy2s: poses.map((p) => p.travelBy2s),
      flipSeconds: poses.map((p) => p.flip),
      maxTilt: Math.max(...poses.map((p) => p.maxTilt)),
      contacts: c.legs.map(
        (_, i) => poses.reduce((a, p) => a + p.contacts[i], 0) / 3,
      ),
      atStop: c.legs.map(
        (_, i) => poses.reduce((a, p) => a + p.pinned[i], 0) / 3,
      ),
    },
  }
}
