import express from 'express'
import path from 'node:path'
import { randomUUID, timingSafeEqual, createHash } from 'node:crypto'
import { appendFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { configuration, generate, makeLedger } from './providers.mjs'

// Builds the API. The local server (index.mjs) adds static files and listen();
// on Vercel, api/index.mjs exports this app as the serverless function.
export function createApp(env = process.env, { port = Number(env.PORT || 4175) } = {}) {
  const hosted = Boolean(env.VERCEL)
  const settings = configuration(env)
  // Live runs spend real money, so a hosted copy refuses them until
  // ACCESS_CODE is set, and then requires it on every paid request.
  const accessCode = env.ACCESS_CODE || ''
  const accessRequired = hosted || Boolean(accessCode)
  const publicSettings = { ...settings, accessRequired }
  // Run logs live outside the project: a file watcher on the project folder
  // would otherwise restart the server mid-race on every write.
  const runLogDir = env.RUN_LOG_DIR || path.join(tmpdir(), 'genetic-agent-factory-runs')
  // Budgets are kept per run. Locally only the newest run may spend; hosted,
  // several visitors may race at once, so recent runs are kept side by side.
  const runs = new Map()
  let latest = ''
  const newRun = (id = randomUUID()) => {
    runs.set(id, { id, strong: makeLedger(), swarm: makeLedger() })
    while (runs.size > 50) runs.delete(runs.keys().next().value)
    latest = id
    return runs.get(id)
  }
  newRun()
  const digest = (text) => createHash('sha256').update(text).digest()
  const codeOk = (given) =>
    typeof given === 'string' && accessCode !== '' && timingSafeEqual(digest(given), digest(accessCode))

  const app = express()
  app.disable('x-powered-by')
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const origin = req.get('origin')
    const host = req.get('host')
    const localHost = ['127.0.0.1:' + port, 'localhost:' + port].includes(host)
    // Same-origin only: locally on loopback, hosted on the deployment's domain.
    if ((!hosted && !localHost) || (origin && origin !== (hosted ? 'https://' : 'http://') + host))
      return res.sendStatus(403)
    if (req.method === 'POST' && !req.is('application/json')) return res.sendStatus(415)
    if (req.method === 'POST' && accessRequired) {
      if (!accessCode)
        return res.status(503).json({ error: 'Live runs are off: set ACCESS_CODE on the server' })
      if (!codeOk(req.get('x-access-code')))
        return res.status(401).json({ error: 'Wrong access code' })
    }
    next()
  })
  app.use(express.json({ limit: '48kb' }))
  app.get('/api/config', (_req, res) => res.json(publicSettings))
  app.post('/api/runs', (_req, res) => {
    const run = newRun()
    console.log('[run] started ' + run.id)
    res.json({ id: run.id })
  })
  app.post('/api/generate', async (req, res) => {
    const { team, prompt, model } = req.body ?? {}
    if (
      !['strong', 'swarm'].includes(team) ||
      (model !== undefined && (typeof model !== 'string' || model.length > 200)) ||
      typeof prompt !== 'string' ||
      !prompt.trim() ||
      prompt.length > 32000
    )
      return res.status(400).json({ error: 'Invalid generation request' })
    const runId = req.get('x-run-id')
    if (runId && typeof runId === 'string' && runId.length > 100)
      return res.status(400).json({ error: 'Invalid run id' })
    let run = runs.get(runId || latest)
    if (!hosted && runId && runId !== latest) return res.status(409).json({ error: 'Run superseded' })
    // A hosted request can land on a fresh instance that never saw the run.
    if (!run) run = newRun(runId)
    const abort = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) abort.abort()
    })
    const result = await generate({
      team, prompt, model, settings, env, ledger: run[team], signal: abort.signal,
    })
    if (!res.destroyed) res.json(result)
    console.log(
      `[generate] ${team}${result.model ? ' ' + result.model : ''} ${result.latencyMs} ms · ${result.inputTokens}+${result.outputTokens} tokens · ${result.error || 'code ' + result.code.length + ' chars'}`,
    )
    // Local debugging record: every prompt and returned controller, no secrets.
    if (hosted) return
    const record = { at: new Date().toISOString(), run: run.id, team, ...result, prompt }
    mkdir(runLogDir, { recursive: true })
      .then(() => appendFile(path.join(runLogDir, run.id + '.jsonl'), JSON.stringify(record) + '\n'))
      .catch((err) => console.error('[generate] could not write run log:', err.code))
  })
  app.use('/api', (_req, res) => res.sendStatus(404))
  return { app, runLogDir }
}
