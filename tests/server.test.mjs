import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from '../server/app.mjs'

async function serve(env) {
  const { app } = createApp({ RUN_LOG_DIR: '/tmp/gaf-test-logs', ...env }, { port: 0 })
  const server = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)) })
  const port = server.address().port
  // Local mode checks the Host header against the configured port.
  const { app: local } = createApp({ RUN_LOG_DIR: '/tmp/gaf-test-logs', ...env }, { port })
  server.removeAllListeners('request'); server.on('request', env.VERCEL ? app : local)
  const post = (path, headers = {}) =>
    fetch(`http://127.0.0.1:${port}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: '{}',
    })
  return { port, post, get: (p) => fetch(`http://127.0.0.1:${port}${p}`), close: () => server.close() }
}

test('a hosted copy refuses paid runs until ACCESS_CODE is set', async () => {
  const s = await serve({ VERCEL: '1' })
  try {
    assert.equal((await s.post('/api/runs')).status, 503)
    assert.equal((await (await s.get('/api/config')).json()).accessRequired, true)
  } finally { s.close() }
})

test('a hosted copy needs the right access code for paid requests', async () => {
  const s = await serve({ VERCEL: '1', ACCESS_CODE: 'bell-at-three' })
  try {
    assert.equal((await s.post('/api/runs')).status, 401)
    assert.equal((await s.post('/api/runs', { 'x-access-code': 'wrong' })).status, 401)
    const ok = await s.post('/api/runs', { 'x-access-code': 'bell-at-three' })
    assert.equal(ok.status, 200)
    assert.ok((await ok.json()).id)
    // Cross-site posts are refused even with the code.
    assert.equal((await s.post('/api/runs', { 'x-access-code': 'bell-at-three', origin: 'https://evil.example' })).status, 403)
    // The config never contains the code.
    assert.doesNotMatch(await (await s.get('/api/config')).text(), /bell-at-three/)
  } finally { s.close() }
})

test('the local server needs no code unless one is set', async () => {
  const s = await serve({})
  try {
    assert.equal((await s.post('/api/runs')).status, 200)
    assert.equal((await (await s.get('/api/config')).json()).accessRequired, false)
  } finally { s.close() }
})
