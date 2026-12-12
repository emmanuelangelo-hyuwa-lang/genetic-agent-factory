// Vercel serverless entry: the same API the local server runs.
// Static files come from the Vite build (dist/), see vercel.json.
import { createApp } from '../server/app.mjs'
export default createApp(process.env).app
