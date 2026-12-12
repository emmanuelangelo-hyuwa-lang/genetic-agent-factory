import { useEffect, useRef } from 'react'
import {
  type Candidate,
  type Team,
  race,
  modelColor,
  modelLabel,
} from '../config'
import { Icon } from './Icons'
export function Tree({
  team,
  nodes,
  generation,
  onPick,
  selected,
  models = [],
}: {
  models?: string[]
  team: Team
  nodes: Candidate[]
  generation: number
  onPick: (n: Candidate) => void
  selected?: string
}) {
  const strong = team === 'strong',
    width = strong ? 310 : 820,
    height = strong ? Math.max(146, nodes.length * 26 + 10) : 146,
    colors = strong ? '#b0a0ff' : '#b8f16c'
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (strong && scroll.current)
      scroll.current.scrollTop = scroll.current.scrollHeight
  }, [strong, nodes.length])
  const positions = new Map<string, [number, number]>()
  // Columns compress as generations arrive: four at first, up to the cap.
  const columns = Math.min(
    race.generations,
    Math.max(4, ...nodes.map((n) => n.generation + 1)),
  )
  const step = (width - 64 - 50) / (columns - 1)
  const columnX = (g: number) => 64 + g * step
  const roomy = step >= 150
  // Mixed swarm: fill each agent with its model's colour; failures stay grey.
  const mixed = !strong && models.length > 1
  const grouped = Array.from({ length: columns }, (_, g) =>
    nodes
      .filter((n) => n.generation === g)
      .sort((a, b) => a.id.localeCompare(b.id)),
  )
  const chain = nodes
  if (strong) chain.forEach((n, i) => positions.set(n.id, [48, 18 + i * 26]))
  else
    grouped.forEach((column, g) =>
      column.forEach((n, i) =>
        positions.set(n.id, [
          columnX(g),
          16 + ((i + 0.5) * 117) / column.length,
        ]),
      ),
    )
  const visible = strong ? chain : nodes
  const scoreColor = (n: Candidate) =>
    n.result.status !== 'ok'
      ? '#717671'
      : n.result.score < 0
        ? '#e98375'
        : n.result.score < 0.65
          ? '#e7bf69'
          : '#b5ee74'
  return (
    <section className={'panel tree ' + team}>
      <header className="panel-head">
        <h2>
          <Icon name={strong ? 'chain' : 'tree'} />
          {strong ? 'Single lineage' : 'Population tree'}
        </h2>
        <span className="count">
          {nodes.length}{' '}
          {strong
            ? nodes.length === 1 ? 'attempt' : 'attempts'
            : nodes.length === 1 ? 'agent' : 'agents'}
        </span>
      </header>
      <div className="tree-scroll" ref={scroll}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={
            strong && nodes.length > 5 ? { height: height + 'px' } : undefined
          }
          role="group"
          aria-label={strong ? 'Strong model lineage' : 'Swarm family tree'}
          className="tree-chart"
        >
          {!strong &&
            Array.from({ length: columns }, (_, g) => (
              <g key={g}>
                <text
                  x={columnX(g)}
                  y={10}
                  textAnchor="middle"
                  className="axis"
                >
                  G{String(g).padStart(2, '0')}
                </text>
                <line
                  x1={columnX(g)}
                  x2={columnX(g)}
                  y1="18"
                  y2="144"
                  stroke="#333930"
                  strokeDasharray="2 6"
                />
              </g>
            ))}
          {!nodes.length &&
            (strong ? (
              <g className="plan">
                <path d="M48 28v87" />
                {[28, 71, 114].map((y) => (
                  <circle key={y} cx={48} cy={y} r="6" />
                ))}
                <text x="67" y="32">
                  Seed controller
                </text>
                <text x="67" y="75">
                  Revision
                </text>
                <text x="67" y="118">
                  Revision
                </text>
              </g>
            ) : (
              <g className="plan">
                {[0, 1, 2].map((g) => {
                  const x = columnX(g)
                  return (
                    <g key={g}>
                      {[42, 78, 114].map((y, i) => (
                        <g key={y}>
                          <path
                            d={`M${x},${g === 0 ? 78 : [42, 78, 114][i]} C${x + 100},${g === 0 ? 78 : 78} ${x + 110},${y} ${x + step},${y}`}
                          />
                          <circle cx={x + step} cy={y} r="5" />
                        </g>
                      ))}
                    </g>
                  )
                })}
                <circle cx="64" cy="78" r="7" />
              </g>
            ))}
          {visible.map((n) => {
            const p = positions.get(n.id)!,
              q = positions.get(n.parent ?? '')
            if (!q) return null
            const mid = (p[0] + q[0]) / 2
            return (
              <path
                key={n.id}
                d={`M${q[0]} ${q[1]} C${mid} ${q[1]},${mid} ${p[1]},${p[0]} ${p[1]}`}
                fill="none"
                stroke={n.fate === 'wildcard' ? '#c8a55e' : colors}
                strokeOpacity={n.fate === 'pruned' ? 0.18 : 0.5}
              />
            )
          })}
          {visible.map((n) => {
            const [x, y] = positions.get(n.id)!
            return (
              <g
                key={n.id}
                className="tree-node"
                role="button"
                tabIndex={0}
                aria-label={`Inspect ${n.id}, ${n.result.score.toFixed(2)} meters`}
                onClick={() => onPick(n)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onPick(n)
                  }
                }}
                opacity={n.fate === 'pruned' ? 0.25 : 1}
              >
                <title>
                  {n.id} · {n.result.status} · {n.result.score.toFixed(2)} m ·{' '}
                  {n.fate}
                  {n.model ? ' · ' + modelLabel(n.model) : ''}
                </title>
                <rect
                  x={x - 10}
                  y={y - 10}
                  width={strong ? 230 : Math.min(105, step - 6)}
                  height="20"
                  fill="transparent"
                />
                {(n.fate === 'wildcard' || selected === n.id) && (
                  <circle
                    cx={x}
                    cy={y}
                    r="9"
                    stroke={n.fate === 'wildcard' ? '#ffc45e' : '#fff'}
                    fill="none"
                  />
                )}
                <circle
                  cx={x}
                  cy={y}
                  r="5.5"
                  fill={
                    mixed && n.result.status === 'ok'
                      ? modelColor(n.model, models)
                      : scoreColor(n)
                  }
                  stroke="#151812"
                />
                <text x={x + 12} y={y + 3.5} className="node-text">
                  {n.result.status === 'ok'
                    ? n.result.score.toFixed(2) + ' m'
                    : n.result.status === 'timeout'
                      ? '◷ timeout'
                      : '× failed'}
                  {n.fate === 'pruned' && (strong || roomy) ? ' ×' : ''}
                  {strong ? ' · ' + n.id : ''}
                </text>
                {n.fate === 'wildcard' && roomy && (
                  <text
                    x={n.generation === columns - 1 ? x - 13 : x + 68}
                    textAnchor={n.generation === columns - 1 ? 'end' : 'start'}
                    y={y + 3.5}
                    className="wild-text"
                  >
                    kept for diversity
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      </div>
      <footer>
        {strong ? (
          <>
            <i className="legend-dot violet" /> One controller at a time
          </>
        ) : (
          mixed ? (
          <>
            {models.map((m) => (
              <span key={m} className="legend-model">
                <i
                  className="legend-dot"
                  style={{ background: modelColor(m, models) }}
                />{' '}
                {modelLabel(m)}
              </span>
            ))}
            <i className="legend-dot gold" /> Wildcard{' '}
            <span className="push mono">
              GEN {String(generation).padStart(2, '0')}
            </span>
          </>
          ) : (
          <>
            <i className="legend-dot lime" /> Survivor{' '}
            <i className="legend-dot gold" /> Wildcard{' '}
            <i className="legend-dot dim" /> Pruned{' '}
            <span className="push mono">
              GEN {String(generation).padStart(2, '0')}
            </span>
          </>
          )
        )}
      </footer>
    </section>
  )
}
