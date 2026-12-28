import assert from 'node:assert/strict'
import { reserveAudioOutput } from './audio-output.mjs'

const option = name => process.argv.find(arg => arg.startsWith('--' + name + '='))?.split('=')[1]
const engine = option('engine')
const output = option('output')
export const route = engine || output ? { engine: engine ?? 'media', output: output ?? 'browser' } : null
if (route) {
  assert.ok(['media', 'pcm'].includes(route.engine))
  assert.ok(['browser', 'shared', 'exclusive'].includes(route.output))
  assert.ok(route.output === 'browser' || process.platform === 'win32')
}

export async function reserveRoute() {
  return route ? reserveAudioOutput() : () => {}
}

export async function installRoute(app, w) {
  if (!route) return
  // 在真实设备接收前统计信号并清零。浏览器的静音开关不覆盖原生输出。
  if (route.output !== 'browser') {
    await app.evaluate(({ ipcMain }) => {
      globalThis.activePackets = 0
      ipcMain.prependListener('pcm', (_event, _token, _rate, bytes) => {
        if (bytes.some(n => n !== 0)) globalThis.activePackets++
        bytes.fill(0)
      })
    })
  }
  // 只让首选解码器拒绝输入，后续转换、播放和设备选择全部走客户端实际路径。
  if (route.engine === 'pcm') {
    await w.evaluate(() => {
      const proto = HTMLMediaElement.prototype
      const src = Object.getOwnPropertyDescriptor(proto, 'src')
      Object.defineProperty(proto, 'src', {
        ...src,
        set(value) {
          src.set.call(this, String(value).startsWith('light://media/') ? 'data:audio/wav,invalid' : value)
        }
      })
    })
  }
}

export async function verifyRoute(app, w) {
  if (!route) return
  await w.waitForFunction(async ({ engine, output }) => {
    const s = await window.light.initial()
    return document.querySelector('#audio-system')?.dataset.engine === engine &&
      s.playing && s.prefs.output === output && !s.outputFallback && (output === 'browser' || !!s.outputInfo)
  }, route)
  const count = await app.evaluate(() => globalThis.activePackets)
  if (route.output !== 'browser') assert.ok(count > 0, 'No signal before the native endpoint')
  console.log('verified', route.engine, route.output, count ?? '')
}
