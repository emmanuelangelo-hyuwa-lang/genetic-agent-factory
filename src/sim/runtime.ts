import type { QuickJSWASMModule } from 'quickjs-emscripten-core'
import type { Controller } from './world'

// Each pose gets its own isolated JS heap. Controller code sees no fetch,
// filesystem, worker messaging or host objects. Only JSON crosses the boundary.
export function motorRuntime(
  module: QuickJSWASMModule,
  code: string,
  deadline: number,
): Controller {
  const vm = module.newContext()
  vm.runtime.setMemoryLimit(4 * 1024 * 1024)
  vm.runtime.setMaxStackSize(128 * 1024)
  vm.runtime.setInterruptHandler(() => performance.now() >= deadline)
  try {
    const source = `"use strict";\n${code}\nreturn control;`
    const init = vm.evalCode(`(() => {
      const control = new Function(${JSON.stringify(source)})();
      const memory = {};
      return input => {
        const s = JSON.parse(input);
        s.memory = memory;
        const legs = s.jointAngles.length;
        const out = control(s);
        if (!Array.isArray(out)) throw Error("Expected an array of " + legs + " target angles");
        if (out.length !== legs) throw Error("Expected " + legs + " target angles; received " + out.length);
        for (let i = 0; i < legs; i++) {
          if (!Number.isFinite(out[i])) throw Error("Leg " + (i+1) + " returned a non-finite target angle at t=" + s.t.toFixed(2));
        }
        return JSON.stringify(out.map(Number));
      };
    })()`)
    const fn = vm.unwrapResult(init)
    return {
      tick(s) {
        const input = vm.newString(JSON.stringify(s))
        try {
          const out = vm.unwrapResult(vm.callFunction(fn, vm.undefined, input))
          try {
            return JSON.parse(vm.getString(out))
          } finally {
            out.dispose()
          }
        } finally {
          input.dispose()
        }
      },
      dispose() {
        fn.dispose()
        vm.dispose()
      },
    }
  } catch (error) {
    vm.dispose()
    throw error
  }
}
