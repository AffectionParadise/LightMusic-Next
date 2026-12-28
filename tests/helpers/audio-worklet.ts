import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileFunction } from 'node:vm'
import { build } from 'vite'

// 按客户端的模块边界生成独立脚本。参考测量可传入另一版处理器的入口。
export async function registerSignal(
  entry = fileURLToPath(new URL('../../src/renderer/src/audio/signal.js', import.meta.url))
) {
  const result = await build({
    configFile: false,
    logLevel: 'error',
    build: {
      write: false,
      minify: false,
      rollupOptions: { input: entry, output: { format: 'es' } }
    }
  })
  if (!('output' in result)) throw Error('缺少音频处理器构建结果')
  const [chunk] = result.output
  if (
    result.output.length !== 1 ||
    chunk.type !== 'chunk' ||
    chunk.imports.length ||
    chunk.dynamicImports.length
  )
    throw Error('音频处理器必须独立加载')
  return compile(chunk.code, entry)
}

// 参数绑定音频线程的全局变量，避免每次采样跨虚拟机读取 Math。
// 每次注册创建新类，各实例独享消息端口、历史和采样率。
function compile(code: string, filename: string) {
  return compileFunction(
    '"use strict";\n' + code,
    ['sampleRate', 'AudioWorkletProcessor', 'registerProcessor'],
    { filename, lineOffset: -1 }
  )
}

export async function compileWorklet(name: 'signal' | 'sceneProcessor') {
  const filename = 'src/renderer/src/audio/' + name + '.js'
  const register =
    name === 'signal' ? await registerSignal() : compile(readFileSync(filename, 'utf8'), filename)
  return function load<T>(sampleRate: number, collect: (key: string, processor: T) => void) {
    class AudioWorkletProcessor {
      port = {}
    }
    register(sampleRate, AudioWorkletProcessor, collect)
  }
}
