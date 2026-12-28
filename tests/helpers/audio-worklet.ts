import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'

// 测试应用随附的实际处理器。通过参数绑定 AudioWorklet 全局对象，避免逐样本循环每次读取
// Math 都跨虚拟机上下文。每次注册仍创建新类，各实例独享消息端口、历史和采样率。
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
