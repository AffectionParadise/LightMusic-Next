import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'

// Test the exact processor shipped by the app. Bind AudioWorklet globals
// as parameters so the per-sample loop does not cross a VM context for
// every Math lookup. Each registration still creates fresh classes and
// each instance owns its own message port, history and sample rate.
export function compileWorklet(name: 'signal' | 'sceneProcessor') {
  const filename = 'src/renderer/src/audio/' + name + '.js'
  const register = compileFunction(
    '"use strict";\n' + readFileSync(filename, 'utf8'),
    ['sampleRate', 'AudioWorkletProcessor', 'registerProcessor'],
    { filename, lineOffset: -1 }
  )
  return function load<T>(sampleRate: number, collect: (key: string, processor: T) => void) {
    class AudioWorkletProcessor {
      port = {}
    }
    register(sampleRate, AudioWorkletProcessor, collect)
  }
}
