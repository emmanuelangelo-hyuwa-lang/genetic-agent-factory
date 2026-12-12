import { blankResult, race, type Creature, type Result } from '../config'
let active = 0
const waiting: (() => void)[] = []
async function acquire() {
  if (active < race.workers) active++
  else await new Promise<void>((r) => waiting.push(r))
}
function release() {
  const next = waiting.shift()
  if (next) next()
  else active--
}
export async function score(
  creature: Creature,
  code: string,
  signal?: AbortSignal,
): Promise<Result> {
  await acquire()
  try {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
    return await new Promise<Result>((resolve, reject) => {
      const worker = new Worker(new URL('./worker.ts', import.meta.url), {
        type: 'module',
      })
      const cleanup = () => {
        clearTimeout(timer)
        worker.terminate()
        signal?.removeEventListener('abort', abort)
      }
      const finish = (result: Result) => {
        cleanup()
        resolve(result)
      }
      const abort = () => {
        cleanup()
        reject(new DOMException('Cancelled', 'AbortError'))
      }
      let timer = setTimeout(
        () => finish(blankResult('timeout', 'Worker startup timeout')),
        8000,
      )
      worker.onmessage = (e) => {
        if (e.data === 'ready') {
          clearTimeout(timer)
          timer = setTimeout(
            () => finish(blankResult('timeout', 'Simulation timeout')),
            2000,
          )
        } else finish(e.data)
      }
      worker.onerror = (e) => finish(blankResult('crashed', e.message))
      signal?.addEventListener('abort', abort, { once: true })
      worker.postMessage({ creature, code })
    })
  } finally {
    release()
  }
}
