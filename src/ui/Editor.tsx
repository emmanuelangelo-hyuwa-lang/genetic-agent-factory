import { useRef, useState, useEffect, type PointerEvent } from 'react'
import { clamp, type Creature, type Point } from '../config'
import { presets, randomCreature } from '../sim/creature'

export function Editor({
  creature,
  save,
  close,
}: {
  creature: Creature
  save: (c: Creature) => void
  close: () => void
}) {
  const [draft, setDraft] = useState(creature)
  const [origin, setOrigin] = useState<Point | null>({ x: 240, y: 82 })
  const [line, setLine] = useState<{ from: Point; to: Point } | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  const scale = 2.2
  function point(e: PointerEvent<SVGSVGElement>) {
    const matrix = svg.current!.getScreenCTM()!
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      matrix.inverse(),
    )
    return { x: p.x, y: p.y }
  }
  function down(e: PointerEvent<SVGSVGElement>) {
    const p = point(e)
    if (!origin) {
      setOrigin({ x: clamp(p.x, 90, 390), y: clamp(p.y, 40, 135) })
      return
    }
    if (draft.legs.length >= 4) return
    const x = (p.x - origin.x) / scale,
      y = (p.y - origin.y) / scale
    if (Math.abs(x) > draft.width / 2 + 4 || Math.abs(y) > draft.height / 2 + 4)
      return
    e.currentTarget.setPointerCapture(e.pointerId)
    setLine({
      from: {
        x: clamp(x, -draft.width / 2, draft.width / 2),
        y: clamp(y, -draft.height / 2, draft.height / 2),
      },
      to: p,
    })
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    if (!origin || !line) return
    const p = point(e),
      dx = (p.x - origin.x) / scale - line.from.x,
      dy = (p.y - origin.y) / scale - line.from.y
    if (Math.hypot(dx, dy) > 9)
      setDraft({
        ...draft,
        name: 'Custom walker',
        legs: [
          ...draft.legs,
          {
            attach: line.from,
            length: clamp(Math.hypot(dx, dy), 15, 80),
            angle: Math.atan2(-dx, dy),
          },
        ],
      })
    setLine(null)
  }
  function preset(c: Creature) {
    setDraft(c)
    setOrigin({ x: 240, y: 82 })
    setLine(null)
  }
  return (
    <dialog ref={dialog} onCancel={close} className="modal editor">
      <div className="modal-head">
        <div>
          <small>MORPHOLOGY</small>
          <h2>Creature workshop</h2>
        </div>
        <button onClick={close} aria-label="Close workshop">
          ×
        </button>
      </div>
      <p>
        {!origin
          ? 'Click the grid to place the body.'
          : 'Drag from the body to add a leg. Use three or four legs.'}
      </p>
      <svg
        className="sketch"
        ref={svg}
        viewBox="0 0 480 250"
        onPointerDown={down}
        onPointerMove={(e) => line && setLine({ ...line, to: point(e) })}
        onPointerUp={up}
        onPointerCancel={() => setLine(null)}
      >
        {origin && (
          <g transform={`translate(${origin.x} ${origin.y}) scale(${scale})`}>
            {draft.legs.map((l, i) => (
              <g
                key={i}
                transform={`translate(${l.attach.x} ${l.attach.y}) rotate(${(l.angle * 180) / Math.PI})`}
              >
                <path
                  d={`M0 0V${l.length}`}
                  stroke="#bafa65"
                  strokeWidth="6"
                  strokeLinecap="round"
                />
                <circle cy={l.length} r="4" fill="#e9ffc1" />
              </g>
            ))}
            <rect
              x={-draft.width / 2}
              y={-draft.height / 2}
              width={draft.width}
              height={draft.height}
              rx="4"
              fill="#435439"
              stroke="#bafa65"
            />
            {draft.legs.map((l, i) => (
              <circle
                key={i}
                cx={l.attach.x}
                cy={l.attach.y}
                r="2.5"
                fill="#bafa65"
              />
            ))}
          </g>
        )}
        {line && origin && (
          <line
            x1={origin.x + line.from.x * scale}
            y1={origin.y + line.from.y * scale}
            x2={line.to.x}
            y2={line.to.y}
            stroke="#bafa65"
            strokeDasharray="4 3"
            strokeWidth="4"
          />
        )}
      </svg>
      <div className="button-row">
        <button
          onClick={() => {
            setOrigin(null)
            setLine(null)
            setDraft({ ...presets[0], legs: [], name: 'Custom walker' })
          }}
        >
          Draw new
        </button>
        {presets.map((p) => (
          <button key={p.name} onClick={() => preset(p)}>
            {p.name}
          </button>
        ))}
        <button onClick={() => preset(randomCreature())}>
          Random creature
        </button>
      </div>
      <footer>
        <span>{draft.legs.length} / 4 legs</span>
        <button
          className="primary"
          disabled={draft.legs.length < 3}
          onClick={() => save(draft)}
        >
          Use creature →
        </button>
      </footer>
    </dialog>
  )
}
