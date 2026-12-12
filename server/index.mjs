import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.mjs'
const root = fileURLToPath(new URL('../', import.meta.url))
const port = Number(process.env.PORT || 4175)
const { app, runLogDir } = createApp(process.env, { port })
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
