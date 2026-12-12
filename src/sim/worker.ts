import {
  newQuickJSWASMModuleFromVariant,
  newVariant,
} from 'quickjs-emscripten-core'
import release from '@jitl/quickjs-wasmfile-release-sync'
import wasmLocation from '@jitl/quickjs-wasmfile-release-sync/wasm?url'
import { simulate } from './world'
import { motorRuntime } from './runtime'
import { blankResult, type Creature } from '../config'

self.onmessage = async ({
  data,
}: MessageEvent<{ code: string; creature: Creature }>) => {
  let deadline = Infinity
  try {
    const module = await newQuickJSWASMModuleFromVariant(
      newVariant(release, { wasmLocation }),
    )
    self.postMessage('ready')
    deadline = performance.now() + 1800
    self.postMessage(
      simulate(data.creature, () => motorRuntime(module, data.code, deadline)),
    )
  } catch (err) {
    const timedOut = performance.now() >= deadline
    self.postMessage(
      blankResult(
        timedOut ? 'timeout' : 'crashed',
        timedOut
          ? 'Controller exceeded its time limit'
          : String(err).slice(0, 180),
      ),
    )
  }
}
