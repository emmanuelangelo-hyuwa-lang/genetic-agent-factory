import { useEffect, useRef, useState } from 'react'
import { clamp } from '../config'
import { Brand, Icon } from './Icons'
type Dot = { x: number; y: number }
const wells = [
  [-1.05, 0.64, -2.3, 1.35],
  [0.95, -0.8, -0.93, 1.2],
  [0.8, 1.26, -0.6, 1.42],
  [-1.3, -1.2, -0.5, 1.3],
]
function elevation(x: number, y: number) {
  return Math.min(
    ...wells.map(([a, b, h, k]) => h + k * ((x - a) ** 2 + (y - b) ** 2)),
  )
}
const cost = (d: Dot) => elevation(d.x, d.y)
function step(d: Dot) {
  const e = 0.002
  return {
    x: clamp(d.x - (0.12 * (elevation(d.x + e, d.y) - cost(d))) / e, -2, 2),
    y: clamp(d.y - (0.12 * (elevation(d.x, d.y + e) - cost(d))) / e, -2, 2),
  }
}
export function Valley() {
  const canvas = useRef<HTMLCanvasElement>(null),
    state = useRef({
      dots: [{ x: 1.85, y: -0.1 }],
      generation: 0,
      mode: 'idle',
      paths: [] as Dot[][],
    })
  const [view, setView] = useState({ mode: 'idle', generation: 0, best: 0 })
  function begin(mode: string) {
    const dots =
      mode === 'one'
        ? [{ x: 1.85, y: -0.1 }]
        : Array.from({ length: 20 }, (_, i) => ({
            x: -2 + ((i % 5) + Math.random()) * 0.8,
            y: -2 + (Math.floor(i / 5) + Math.random()),
          }))
    state.current = { dots, generation: 0, mode, paths: [] }
    setView({ mode, generation: 0, best: Math.min(...dots.map(cost)) })
  }
  useEffect(() => {
    const el = canvas.current!,
      ctx = el.getContext('2d')!
    let raf = 0,
      next = 0
    let lastDrawing = ''
    function draw(now: number) {
      const s = state.current
      if (s.mode !== 'idle' && s.generation < 36 && now > next) {
        next = now + 160
        s.generation++
        if (s.mode === 'one') {
          s.paths.push([s.dots[0], step(s.dots[0])])
          s.dots = [step(s.dots[0])]
        } else {
          const ranked = [...s.dots].sort((a, b) => cost(a) - cost(b))
          const parents = [
            ...ranked.slice(0, 4),
            ranked[5 + Math.floor(Math.random() * 15)],
          ]
          const radius = Math.max(0.025, 0.95 * (1 - s.generation / 37))
          s.dots = [
            ...parents,
            ...Array.from({ length: 15 }, (_, i) => {
              const p = parents[i % 5]
              return {
                x: clamp(p.x + (Math.random() * 2 - 1) * radius, -2, 2),
                y: clamp(p.y + (Math.random() * 2 - 1) * radius, -2, 2),
              }
            }),
          ]
        }
        setView({
          mode: s.mode,
          generation: s.generation,
          best: Math.min(...s.dots.map(cost)),
        })
      }
      const w = el.clientWidth,
        h = el.clientHeight,
        dpr = Math.min(devicePixelRatio, 2)
      const drawing = [w, h, dpr, s.mode, s.generation, s.dots[0].x].join('/')
      if (lastDrawing === drawing) {
        raf = requestAnimationFrame(draw)
        return
      }
      lastDrawing = drawing
      if (
        el.width !== Math.round(w * dpr) ||
        el.height !== Math.round(h * dpr)
      ) {
        el.width = Math.round(w * dpr)
        el.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      const scale = Math.min((w - 28) / 6.16, (h - 36) / 2.9)
      const project = (x: number, y: number, z: number) => [
        w * 0.5 + (x - y) * scale * 0.77,
        h * 0.5 + ((x + y) * 0.33 - z * 0.49 + 0.36) * scale,
      ]
      // Paint cells in increasing depth, then overlay the moving sample points.
      const count = 38,
        unit = 4 / count
      for (let depth = 0; depth < count * 2 - 1; depth++)
        for (
          let i = Math.max(0, depth - count + 1);
          i <= Math.min(depth, count - 1);
          i++
        ) {
          const x = -2 + i * unit,
            y = -2 + (depth - i) * unit,
            z = elevation(x, y)
          const points = [
            [x, y],
            [x + unit, y],
            [x + unit, y + unit],
            [x, y + unit],
          ].map(([a, b]) => project(a, b, elevation(a, b)))
          const v = clamp((z + 2.3) / 3, 0, 1)
          ctx.beginPath()
          points.forEach(([a, b], j) =>
            j ? ctx.lineTo(a, b) : ctx.moveTo(a, b),
          )
          ctx.closePath()
          ctx.fillStyle = `hsl(${100 - 24 * v} 22% ${13 + v * 12}%)`
          ctx.fill()
          ctx.strokeStyle = `hsla(89,55%,${49 + v * 15}%,.49)`
          ctx.lineWidth = 0.65
          ctx.stroke()
        }
      for (const path of s.paths) {
        ctx.beginPath()
        path.forEach((p, i) => {
          const [x, y] = project(p.x, p.y, cost(p) + 0.05)
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)
        })
        ctx.strokeStyle = '#b2a2ff'
        ctx.lineWidth = 2
        ctx.stroke()
      }
      for (const p of s.dots) {
        const [x, y] = project(p.x, p.y, cost(p) + 0.06)
        ctx.fillStyle = s.mode === 'population' ? '#d1ff87' : '#c8b9ff'
        ctx.shadowBlur = 10
        ctx.shadowColor = ctx.fillStyle
        ctx.beginPath()
        ctx.arc(x, y, 4.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.shadowBlur = 0
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <>
      <header className="nav">
        <Brand />
        <a href="/">
          <Icon name="back" />
          Evolution arena
        </a>
      </header>
      <main className="valley-page">
        <div className="hero">
          <div>
            <div className="eyebrow">
              <i className="legend-dot lime" /> Fitness landscape
            </div>
            <h1>
              Find the lowest valley<span>.</span>
            </h1>
          </div>
        </div>
        <section className="panel valley">
          <canvas
            ref={canvas}
            aria-label="Three-dimensional fitness landscape with four valleys and evolving search points"
          />
          <footer>
            <div>
              <small>
                {view.mode === 'population'
                  ? 'POPULATION'
                  : view.mode === 'one'
                    ? 'GRADIENT DESCENT'
                    : 'SEARCH METHOD'}
              </small>
              <p>
                {view.mode === 'idle'
                  ? 'Choose a search to begin.'
                  : `Step ${view.generation} / 36 · best elevation ${view.best.toFixed(2)}`}
              </p>
            </div>
            <div className="button-row">
              <button onClick={() => begin('one')}>One dot</button>
              <button className="primary" onClick={() => begin('population')}>
                Population
              </button>
            </div>
          </footer>
        </section>
        <a className="arena-link" href="/">
          Open evolution arena →
        </a>
      </main>
    </>
  )
}
