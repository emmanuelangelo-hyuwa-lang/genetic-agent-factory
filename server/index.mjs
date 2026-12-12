import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { appendFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { configuration, generate, makeLedger } from './providers.mjs'
const root = fileURLToPath(new URL('../', import.meta.url))
const app = express(),
  port = Number(process.env.PORT || 4175)
const settings = configuration(process.env)
// Run logs live outside the project: a file watcher on the project folder
// would otherwise restart the server mid-race on every write.
const runLogDir =
  process.env.RUN_LOG_DIR || path.join(tmpdir(), 'genetic-agent-factory-runs')
let experiment = { id: randomUUID(), strong: makeLedger(), swarm: makeLedger() }
app.disable('x-powered-by')
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  const origin = req.get('origin')
  const host = req.get('host')
  if (
    !['127.0.0.1:' + port, 'localhost:' + port].includes(host) ||
    (origin && origin !== 'http://' + host)
  )
    return res.sendStatus(403)
  if (req.method === 'POST' && !req.is('application/json'))
    return res.sendStatus(415)
  next()
})
app.use(express.json({ limit: '48kb' }))
app.get('/api/config', (_req, res) => res.json(settings))
app.post('/api/runs', (_req, res) => {
  experiment = { id: randomUUID(), strong: makeLedger(), swarm: makeLedger() }
  console.log('[run] started ' + experiment.id)
  res.json({ id: experiment.id })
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
  if (req.get('x-run-id') && req.get('x-run-id') !== experiment.id)
    return res.status(409).json({ error: 'Run superseded' })
  const abort = new AbortController()
  res.on('close', () => {
    if (!res.writableEnded) abort.abort()
  })
  const result = await generate({
    team,
    prompt,
    model,
    settings,
    env: process.env,
    ledger: experiment[team],
    signal: abort.signal,
  })
  if (!res.destroyed) res.json(result)
  // Local debugging record: every prompt and returned controller, no secrets.
  const record = {
    at: new Date().toISOString(),
    run: experiment.id,
    team,
    ...result,
    prompt,
  }
  const file = path.join(runLogDir, experiment.id + '.jsonl')
  console.log(
    `[generate] ${team}${result.model ? ' ' + result.model : ''} ${result.latencyMs} ms · ${result.inputTokens}+${result.outputTokens} tokens · ${result.error || 'code ' + result.code.length + ' chars'}`,
  )
  mkdir(runLogDir, { recursive: true })
    .then(() => appendFile(file, JSON.stringify(record) + '\n'))
    .catch((err) => console.error('[generate] could not write run log:', err.code))
})
app.use('/api', (_req, res) => res.sendStatus(404))
if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite')
  const vite = await createServer({
    root,
    server: { middlewareMode: true, hmr: false },
    appType: 'spa',
  })
  app.use(vite.middlewares)
} else {
  app.use(express.static(path.join(root, 'dist')))
  app.get(['/', '/valley'], (_req, res) =>
    res.sendFile(path.join(root, 'dist/index.html')),
  )
}
app.listen(port, '127.0.0.1', (error) => {
  if (error) {
    console.error('Could not start the local server:', error.code)
    process.exitCode = 1
  } else {
    console.log('Genetic Agent Factory at http://127.0.0.1:' + port)
    console.log('Run logs: ' + runLogDir)
  }
})
