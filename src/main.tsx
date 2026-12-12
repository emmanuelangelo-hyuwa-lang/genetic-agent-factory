import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  race,
  type Team,
  type Settings,
  type Creature,
  type Candidate,
  modelLabel,
} from './config'
import { presets } from './sim/creature'
import {
  initialState,
  startExperiment,
  type Handle,
  type Snapshot,
} from './evolution'
import { Editor } from './ui/Editor'
import { Tree } from './ui/Tree'
import { Track } from './ui/Track'
import { Valley } from './ui/Valley'
import { Brand, Icon } from './ui/Icons'
import './style.css'

function ScoreCard({
  team,
  s,
  settings,
  rehearsal,
}: {
  team: Team
  s: Snapshot
  settings?: Settings
  rehearsal: boolean
}) {
  const p = settings?.providers[team],
    lane = s.lanes[team],
    strong = team === 'strong'
  const valid = s.nodes.filter(
    (n) => n.team === team && n.result.status === 'ok',
  )
  const best = valid.length
    ? Math.max(...valid.map((n) => n.result.score))
    : undefined
  const lastFailure =
    best === undefined
      ? s.nodes
          .filter((n) => n.team === team && n.result.status !== 'ok')
          .at(-1)
      : undefined
  const price = (n: number | null | undefined) => (n == null ? '—' : '$' + n)
  // The server prices every call with that call's model.
  const cost = p?.ready ? lane.spend : undefined
  const mix = !rehearsal && (p?.models?.length ?? 0) > 1 ? p!.models! : undefined
  const span = (xs: number[]) => {
    const lo = Math.min(...xs), hi = Math.max(...xs)
    return lo === hi ? '$' + lo : '$' + lo + '–' + hi
  }
  const status =
    s.phase === 'ready' && !rehearsal ? (p?.status ?? 'Loading') : lane.status
  return (
    <section className={'panel score ' + team}>
      <div className="score-head">
        <div className="team-icon">
          <Icon name={strong ? 'chain' : 'tree'} size={21} />
        </div>
        <div>
          <h2>{strong ? 'Strong agent' : 'Evolving swarm'}</h2>
          <small>
            {rehearsal
              ? 'Local rehearsal'
              : mix
                ? `Mixed swarm · ${mix.length} models`
                : p?.model || 'Model unset'}{' '}
            <span> / </span> {strong ? 'Anthropic' : 'Nebius Token Factory'}
          </small>
        </div>
        <span className={'status ' + (status === 'Running' ? 'active' : '')}>
          <i />
          {status}
        </span>
      </div>
      <div className="metrics">
        <div>
          <small>BEST DISTANCE</small>
          <strong>
            {best?.toFixed(2) ?? '—'} <em>m</em>
          </strong>
        </div>
        <div>
          <small>TOKENS</small>
          <b title={`Input ${lane.input} · output ${lane.output}`}>
            {rehearsal ? '—' : (lane.input + lane.output).toLocaleString()}
          </b>
        </div>
        <div>
          <small>SPEND</small>
          <b>
            {lane.unknown ? '≥ ' : ''}
            {rehearsal
              ? '$0'
              : cost === undefined
                ? '—'
                : '$' + cost.toFixed(5)}
          </b>
        </div>
        <div>
          <small>ELAPSED</small>
          <b>
            {(lane.elapsed / 1000).toFixed(1)}
            <em>s</em>
          </b>
        </div>
      </div>
      <div className="rate">
        {rehearsal
          ? 'Local controllers · no API usage'
          : mix
            ? `${mix.map((m) => modelLabel(m.model)).join(' · ')} · per 1M tokens ${span(mix.map((m) => m.inputPrice))} input / ${span(mix.map((m) => m.outputPrice))} output`
            : `Per 1M tokens · ${price(p?.inputPrice)} input / ${price(p?.outputPrice)} output`}
        {lane.unknown ? ' · usage incomplete' : ''}
      </div>
      {lastFailure && (
        <p className="controller-error">
          {lastFailure.id} failed ·{' '}
          {lastFailure.result.reason || lastFailure.result.status}
        </p>
      )}
    </section>
  )
}
function Inspector({ node, close }: { node: Candidate; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className="modal inspect" onCancel={close}>
      <div className="modal-head">
        <div>
          <small>CONTROLLER</small>
          <h2>
            {node.id}{' '}
            <span className="soft">/ {node.result.score.toFixed(2)} m</span>
          </h2>
        </div>
        <button onClick={close} aria-label="Close controller">
          ×
        </button>
      </div>
      <p>
        {node.result.status} ·{' '}
        {node.fate === 'wildcard' ? 'kept for diversity' : node.fate} ·{' '}
        {node.parent ? 'parent ' + node.parent : 'seed'}
        {node.model ? ' · ' + modelLabel(node.model) : ''}
        {node.latency
          ? ' · ' + (node.latency / 1000).toFixed(1) + ' s generation'
          : ''}
      </p>
      <div className="poses">
        {node.result.telemetry.distances.map((v, i) => (
          <div key={i}>
            <small>{['FLAT', '+8°', '−8°'][i]}</small>
            <b>{v.toFixed(2)} m</b>
            <span>Last 2 s · {node.result.telemetry.travelBy2s[i].at(-1)?.toFixed(2)} m</span>
            <span>{node.result.telemetry.flipSeconds[i] === null
              ? 'Stayed upright'
              : `Flipped at ${node.result.telemetry.flipSeconds[i]?.toFixed(1)} s · scores 0`}</span>
          </div>
        ))}
      </div>
      {(node.result.telemetry.atStop ?? []).some((x) => x > 0.2) && (
        <p>
          Hips pinned at their range limit:{' '}
          {node.result.telemetry.atStop
            .map((x, i) => `leg ${i + 1} ${Math.round(x * 100)}%`)
            .join(' · ')}
        </p>
      )}
      {node.result.reason && <p>{node.result.reason}</p>}
      <pre>{node.code || 'Provider returned no controller.'}</pre>
      <button className="primary" onClick={close}>
        {node.result.frames.length ? (
          <>
            <Icon name="play" />
            Watch replay
          </>
        ) : (
          'Close controller'
        )}
      </button>
    </dialog>
  )
}
function Vote({
  ids,
  submit,
}: {
  ids: string[]
  submit: (ids: string[]) => void
}) {
  const [kept, setKept] = useState(ids)
  return (
    <section className="vote panel">
      <div>
        <small>STAGE VOTE · CLOCK PAUSED</small>
        <h2>Which lineages continue?</h2>
      </div>
      {ids.map((id) => (
        <div key={id}>
          <b>{id}</b>
          <div className="toggle">
            <button
              aria-pressed={kept.includes(id)}
              onClick={() => setKept([...new Set([...kept, id])])}
            >
              Keep
            </button>
            <button
              aria-pressed={!kept.includes(id)}
              onClick={() => setKept(kept.filter((n) => n !== id))}
            >
              Kill
            </button>
          </div>
        </div>
      ))}
      <button className="primary" onClick={() => submit(kept)}>
        Resume race →
      </button>
    </section>
  )
}
function App() {
  const [settings, setSettings] = useState<Settings>(),
    [mode, setMode] = useState<'rehearsal' | 'live'>('rehearsal'),
    [stage, setStage] = useState(
      new URLSearchParams(location.search).get('mode') === 'stage',
    )
  const [creature, setCreature] = useState<Creature>(presets[0]),
    [s, setS] = useState(initialState),
    [edit, setEdit] = useState(false),
    [inspect, setInspect] = useState<string>(),
    [selected, setSelected] = useState<string>(),
    [error, setError] = useState('')
  const handle = useRef<Handle | null>(null)
  useEffect(() => {
    let active = true
    fetch('/api/config')
      .then((r) => {
        if (!r.ok) throw Error()
        return r.json()
      })
      .then((v: Settings) => {
        if (active) {
          setSettings(v)
          setMode(
            Object.values(v.providers).some((p) => p.ready)
              ? 'live'
              : 'rehearsal',
          )
        }
      })
      .catch(() => {
        if (active)
          setError('Could not connect to the local API. Reload to reconnect.')
      })
    return () => {
      active = false
      handle.current?.stop()
    }
  }, [])
  const busy = s.phase === 'running' || s.phase === 'voting',
    rehearsal = mode === 'rehearsal'
  const node = s.nodes.find((n) => n.id === inspect),
    activeNode = s.nodes.find((n) => n.id === selected)
  function changeStage(value: boolean) {
    setStage(value)
    const u = new URL(location.href)
    u.searchParams.set('mode', value ? 'stage' : 'table')
    history.replaceState(null, '', u)
  }
  function start() {
    if (!settings || busy) return
    setSelected(undefined)
    setInspect(undefined)
    handle.current = startExperiment(creature, settings, rehearsal, stage, setS)
  }
  function reset() {
    setS(initialState())
    setSelected(undefined)
    setInspect(undefined)
  }
  function pick(n: Candidate) {
    setSelected(n.result.frames.length ? n.id : undefined)
    setInspect(n.id)
  }
  return (
    <div className={stage ? 'app stage' : 'app'}>
      <header className="nav">
        <Brand />
        <div className="nav-right">
          <a
            href="/valley"
            onClick={(e) => {
              if (busy) e.preventDefault()
            }}
            aria-disabled={busy}
          >
            <Icon name="mountain" />
            Valley demo
          </a>
          <div className="toggle" aria-label="Presentation mode">
            <button
              disabled={busy}
              aria-pressed={!stage}
              onClick={() => changeStage(false)}
            >
              Table
            </button>
            <button
              disabled={busy}
              aria-pressed={stage}
              onClick={() => changeStage(true)}
            >
              Stage
            </button>
          </div>
        </div>
      </header>
      <main>
        <div className="hero">
          <div>
            <div className="eyebrow">
              <i className="legend-dot lime" />
              {s.phase === 'finished'
                ? 'Run finished'
                : busy
                  ? 'Experiment in progress'
                  : 'Experiment workspace'}
            </div>
            <h1>
              Evolution arena<span>.</span>
            </h1>
          </div>
          <div className="hero-actions">
            <select
              aria-label="Generation source"
              disabled={busy || !settings}
              value={mode}
              onChange={(e) => {
                setMode(e.target.value as typeof mode)
                reset()
              }}
            >
              <option value="rehearsal">Local rehearsal</option>
              <option value="live">Live APIs</option>
            </select>
            <button disabled={busy} onClick={() => setEdit(true)}>
              <Icon name="edit" />
              Edit creature
            </button>
            {busy ? (
              <button
                className="primary"
                onClick={() => handle.current?.stop()}
              >
                <Icon name="stop" />
                Stop run
              </button>
            ) : (
              <button
                className="primary"
                disabled={
                  !settings ||
                  (!rehearsal &&
                    !Object.values(settings.providers).some((p) => p.ready))
                }
                onClick={start}
              >
                <Icon name="play" />
                {rehearsal ? 'Start rehearsal' : 'Start live run'}
              </button>
            )}
          </div>
        </div>
        {error && <p role="alert">{error}</p>}
        {!rehearsal &&
          settings &&
          !Object.values(settings.providers).some((p) => p.ready) && (
            <p className="notice">
              Live mode needs a model ID, API key, and both token prices for at
              least one team in the server’s .env file.
            </p>
          )}
        <div className="scores">
          {(['strong', 'swarm'] as const).map((team) => (
            <ScoreCard key={team} {...{ team, s, settings, rehearsal }} />
          ))}
        </div>
        <div className="experiment-info">
          <span>
            <Icon name="grid" />
            <b>{creature.name}</b> · {creature.legs.length} legs
          </span>
          <span>3 starting poses</span>
          <span>
            <Icon name="time" />
            {rehearsal
              ? `${race.deadlineMs / 1000} s deadline`
              : `Swarm ${race.deadlineMs / 1000} s · strong agent until the swarm finishes`}
          </span>
          <span>
            {rehearsal
              ? 'Local physics'
              : `Swarm $${settings?.budget.toFixed(2)} · strong cap $${(settings?.strongBudget ?? settings?.budget ?? 0).toFixed(2)}`}
          </span>
        </div>
        <div className="trees">
          {(['strong', 'swarm'] as const).map((team) => (
            <Tree
              key={team}
              team={team}
              nodes={s.nodes.filter((n) => n.team === team)}
              generation={s.generation}
              onPick={pick}
              selected={selected}
              models={
                rehearsal
                  ? []
                  : (settings?.providers[team].models ?? []).map((m) => m.model)
              }
            />
          ))}
        </div>
        {s.phase === 'voting' && (
          <Vote ids={s.voteIds} submit={(ids) => handle.current?.vote(ids)} />
        )}
        <Track
          creature={creature}
          nodes={s.nodes}
          selected={activeNode}
          clear={() => setSelected(undefined)}
        />
        <div className="run-log" role="status">
          <i className="legend-dot lime" />
          {s.message}
          <span className="push">{s.nodes.length} controllers evaluated</span>
        </div>
      </main>
      {edit && (
        <Editor
          creature={creature}
          close={() => setEdit(false)}
          save={(c) => {
            setCreature(c)
            setEdit(false)
            reset()
          }}
        />
      )}
      {node && <Inspector node={node} close={() => setInspect(undefined)} />}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(
  location.pathname === '/valley' ? <Valley /> : <App />,
)
