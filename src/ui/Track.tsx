import { useEffect, useRef, useState } from 'react'
import { race, type Candidate, type Creature, type Frame } from '../config'
import { restPose } from '../sim/creature'
import { Icon } from './Icons'
const colors = { strong: '#b2a2ff', swarm: '#bafa72' }
function replayFrame(frames: Frame[], seconds: number): Frame {
  const duration = race.steps / race.hz
  const index = ((seconds % duration) / duration) * (frames.length - 1)
  const left = Math.floor(index)
  const a = frames[left], b = frames[Math.min(left + 1, frames.length - 1)]
  const blend = (start: number, end: number) =>
    start + (end - start) * (index - left)
  return {
    x: blend(a.x, b.x),
    y: blend(a.y, b.y),
    a: blend(a.a, b.a),
    legs: a.legs.map(([x, y, angle], i) => [
      blend(x, b.legs[i][0]),
      blend(y, b.legs[i][1]),
      blend(angle, b.legs[i][2]),
    ]),
  }
}
function plotWalker(
  ctx: CanvasRenderingContext2D,
  c: Creature,
  f: Frame,
  x: number,
  ground: number,
  scale: number,
  color: string,
  alpha = 1,
) {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(x, ground)
  ctx.scale(scale, scale)
  f.legs.forEach(([lx, ly, a], i) => {
    const len = c.legs[i].length
    ctx.save()
    ctx.translate(lx, ly)
    ctx.rotate(a)
    ctx.lineCap = 'round'
    ctx.strokeStyle = color
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.moveTo(0, -len / 2)
    ctx.lineTo(0, len / 2)
    ctx.stroke()
    ctx.strokeStyle = '#253221'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(0, -len / 2 + 3)
    ctx.lineTo(0, len / 2 - 3)
    ctx.stroke()
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(0, len / 2, 3.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  })
  ctx.translate(f.x, f.y)
  ctx.rotate(f.a)
  ctx.fillStyle = '#1d261c'
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(-c.width / 2, -c.height / 2, c.width, c.height, 3)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(c.width * 0.32, -1, 2.5, 0, Math.PI * 2)
  ctx.fill()
  for (const l of c.legs) {
    ctx.beginPath()
    ctx.arc(l.attach.x, l.attach.y, 2, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}
export function Track({
  creature,
  nodes,
  selected,
  clear,
}: {
  creature: Creature
  nodes: Candidate[]
  selected?: Candidate
  clear: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    [playing, setPlaying] = useState(true),
    [epoch, reset] = useState(0)
  const ref = useRef({ creature, nodes, selected, playing })
  ref.current = { creature, nodes, selected, playing }
  const seconds = useRef(0)
  useEffect(() => {
    seconds.current = 0
  }, [epoch, selected?.id, creature])
  useEffect(() => {
    const el = canvas.current!,
      ctx = el.getContext('2d')!
    let raf = 0,
      last = performance.now()
    function draw(now: number) {
      const { creature: c, nodes, selected, playing } = ref.current,
        w = el.clientWidth,
        h = el.clientHeight,
        dpr = Math.min(window.devicePixelRatio, 2)
      if (
        el.width !== Math.round(w * dpr) ||
        el.height !== Math.round(h * dpr)
      ) {
        el.width = Math.round(w * dpr)
        el.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      if (playing) seconds.current += (now - last) / 1000
      last = now
      const left = w < 600 ? 67 : 118,
        right = w - 45,
        heights = [h * 0.51, h * 0.83],
        m = race.pixelsPerMeter
      const valid = nodes.filter((n) => n.result.frames.length)
      const lanes = (['strong', 'swarm'] as const).map((team) => {
        const candidates = valid.filter((n) => n.team === team)
        const best =
          selected?.team === team && selected.result.frames.length
            ? selected
            : candidates.reduce<Candidate | undefined>(
                (a, n) => (!a || n.result.score > a.result.score ? n : a),
                undefined,
              )
        return {
          team,
          best,
          ghosts: candidates.filter((n) => n !== best).slice(-2),
        }
      })
      const minM = Math.min(
        -0.35,
        ...lanes.flatMap(
          (l) => l.best?.result.frames.map((f) => f.x / m - 0.25) ?? [],
        ),
      )
      const maxM = Math.max(
        race.bellMeters + 0.25,
        ...lanes.flatMap(
          (l) => l.best?.result.frames.map((f) => f.x / m + 0.2) ?? [],
        ),
      )
      // Project the track and every body part with the same scale so that
      // planted feet stay at their world positions as the torso advances.
      const scale = Math.min((right - left) / ((maxM - minM) * m), h * 0.3 / 75)
      const unit = scale * m
      const origin = (left + right - (maxM + minM) * unit) / 2
      const frame = (n?: Candidate) => {
        const frames = n?.result.frames
        return frames?.length
          ? replayFrame(frames, seconds.current)
          : restPose(c)
      }
      ctx.font = '10px ui-monospace, monospace'
      ctx.textAlign = 'center'
      for (let i = Math.ceil(minM); i <= maxM; i++) {
        const x = origin + i * unit
        ctx.strokeStyle = i === race.bellMeters ? '#738950' : '#30382c'
        ctx.setLineDash([2, 6])
        ctx.beginPath()
        ctx.moveTo(x, 23)
        ctx.lineTo(x, h - 14)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle = '#89927f'
        ctx.fillText(i + ' m', x, h - 4)
      }
      const gx = origin + race.bellMeters * unit
      ctx.save()
      ctx.translate(gx, 10)
      ctx.strokeStyle = '#c1e58e'
      ctx.fillStyle = '#35442a'
      ctx.beginPath()
      ctx.moveTo(-6, 5)
      ctx.quadraticCurveTo(-4, 3, -4, 0)
      ctx.arc(0, 0, 4, Math.PI, 0)
      ctx.quadraticCurveTo(4, 3, 6, 5)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(0, 7, 1, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
      lanes.forEach(({ team, best, ghosts }, i) => {
        const y = heights[i]
        ctx.textAlign = 'left'
        ctx.fillStyle = colors[team]
        ctx.font = '10px ui-monospace, monospace'
        ctx.fillText(team === 'strong' ? 'STRONG' : 'SWARM', 12, y - 7)
        ctx.strokeStyle = '#46503d'
        ctx.beginPath()
        ctx.moveTo(0, y + 1)
        ctx.lineTo(w, y + 1)
        ctx.stroke()
        for (const ghost of ghosts) {
          const f = frame(ghost)
          plotWalker(
            ctx,
            c,
            f,
            origin,
            y,
            scale,
            colors[team],
            0.14,
          )
        }
        const f = frame(best)
        plotWalker(
          ctx,
          c,
          f,
          origin,
          y,
          scale,
          colors[team],
        )
      })
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <section className="panel track">
      <header className="panel-head">
        <h2>
          <Icon name="wave" />
          Race replay
        </h2>
        <span className="track-label">
          {selected ? 'Inspecting ' + selected.id : 'Best controllers'} · flat
          pose
        </span>
        <div className="push controls">
          {selected && <button onClick={clear}>Return to best</button>}
          <button
            aria-label="Restart replay"
            onClick={() => reset((n) => n + 1)}
          >
            <Icon name="repeat" />
          </button>
          <button
            aria-label={playing ? 'Pause replay' : 'Play replay'}
            onClick={() => setPlaying(!playing)}
          >
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
        </div>
      </header>
      <canvas
        ref={canvas}
        aria-label="Creature race with two lanes and a bell at three meters"
      />
    </section>
  )
}
