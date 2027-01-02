import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import { createLiziSession } from '../../src/folia/liziSession'

const plugin = '../../third-party/folia/build-renderer.mjs'
const { default: createPlugin } = await import(plugin)
const file = resolve('third-party/folia/mods/lizi/shared/bridge.mjs')
const code = await createPlugin().transform(readFileSync(file, 'utf8'), file) as string

// 执行完整的构建后共享桥。等尺寸回报前 iframe 还没有窗口，已移除的旧文档也可能回传空来源。
function prepare(view = {}) {
  const register = vi.fn()
  const subscribe = vi.fn()
  const unsubscribe = vi.fn()
  const onFrame = vi.fn()
  const onChange = vi.fn()
  const postMessage = vi.fn()
  const frame = {
    style: {}, setAttribute: vi.fn(), addEventListener: vi.fn(), srcdoc: '',
    contentWindow: null as null | { postMessage: typeof postMessage }
  }
  const host = {
    isConnected: true, clientWidth: 512, clientHeight: 320, style: {}, remove: vi.fn(),
    appendChild: () => { frame.contentWindow = { postMessage } }
  }
  let resize!: () => void
  const context = {
    AbortController, window: { addEventListener: subscribe, removeEventListener: unsubscribe },
    document: { createElement: (tag: string) => tag === 'iframe' ? frame : host },
    ResizeObserver: class {
      constructor(callback: () => void) { resize = callback }
      observe = vi.fn()
      disconnect = vi.fn()
    }
  }
  const install = runInNewContext(code.replace('export const registerLiziStage', 'const registerLiziStage')
    .replace(/export \{ LOCALES,.*?\};/, '') + '\nregisterLiziStage', context)
  install({ registries: { visualizers: { register } } }, { html: '<head></head>' })
  const song = { title: '旧' }
  const dispose = register.mock.calls[0][0].mount({ appendChild: vi.fn() }, {
    getDisplay: () => ({ showText: true }), isPaused: () => false, onFrame, onChange,
    song, lines: [{ text: '测试', startTime: 0 }], lyricTime: { get: () => 0.4 },
    audio: { getBands: () => ({ bass: 0, lowMid: 0, mid: 0, vocal: 0, treble: 0 }) }, ...view
  })
  const receive = subscribe.mock.calls.find(([type]) => type === 'message')![1]
  const ready = (source: unknown) => receive({ source, data: { __c100: 1, type: 'ready' } })
  const draw = () => onFrame.mock.calls[0][0](100)
  const change = () => onChange.mock.calls[0][0]()
  const load = () => frame.addEventListener.mock.calls.find(([type]) => type === 'load')?.[1]()
  const messages = () => postMessage.mock.calls.map(([data]) => data)
  return { frame, ready, receive, resize, load, song, draw, change, dispose, unsubscribe, messages }
}

it('玻璃视窗封面迟到只更新纹理，封面移除或不是受支持的图片时清空旧图', async () => {
  const first = { staticMode: false, seed: 'a', lines: [], song: { title: '测试' } }
  const session = createLiziSession('lizi-581-spatial-glass', first, { session: 1 })!
  const stage = prepare(session.context)
  stage.resize()
  stage.ready(stage.frame.contentWindow)
  const cover = 'data:image/png;base64,QQ=='
  for (const coverUrl of [cover, cover, undefined, 'https://invalid.example/image.jpg']) {
    session.commit(first, { session: 1, coverUrl })
    stage.change()
    stage.draw()
    await Promise.resolve()
  }
  const messages = stage.messages()
  expect(messages.filter(m => m.type === 'init')).toHaveLength(1)
  expect(messages.filter(m => m.type === 'lm-cover').map(m => m.payload.cover)).toEqual(['', cover, '', ''])
  stage.dispose()
})

it('切歌时旧窗口的就绪消息不能消费新舞台的首次初始化', () => {
  const stage = prepare()
  stage.ready(null)
  stage.ready({})
  stage.song.title = '新'
  stage.resize()
  stage.ready({})
  stage.draw()
  expect(stage.messages()).toEqual([])
  stage.ready(stage.frame.contentWindow)
  stage.load()
  stage.ready(stage.frame.contentWindow)
  stage.draw()
  expect(stage.messages().filter(m => m.type === 'init')).toMatchObject([
    { payload: { song: { name: '新' }, lines: [{ text: '测试' }] } }
  ])
  expect(stage.messages().some(m => m.type === 'live')).toBe(true)
  stage.dispose()
})

it('没有主动发送就绪的模组等到舞台脚本装好，忽略临时空白文档的加载事件', () => {
  const stage = prepare()
  stage.resize()
  stage.load()
  const subscribe = vi.fn()
  const child = {
    document: {
      readyState: 'loading', addEventListener: subscribe,
      documentElement: { style: { setProperty: vi.fn() }, toggleAttribute: vi.fn(), appendChild: vi.fn() },
      createElement: () => ({ setAttribute: vi.fn() })
    },
    window: {
      addEventListener: vi.fn(),
      parent: { postMessage: (data: unknown) => stage.receive({ source: stage.frame.contentWindow, data }) }
    },
    HTMLCanvasElement: class {}, setInterval: vi.fn(), setTimeout: vi.fn()
  }
  // 连同内嵌前导脚本一起执行，避免单测自行发出模组在真实页面中不会发送的消息。
  const prelude = stage.frame.srcdoc.match(/<script>([\s\S]*?)<\/script>/)![1]
  runInNewContext(prelude, child)
  expect(stage.messages()).toEqual([])
  subscribe.mock.calls.find(([type]) => type === 'DOMContentLoaded')![1]()
  expect(stage.messages().filter(m => m.type === 'init')).toHaveLength(1)
  stage.ready(stage.frame.contentWindow)
  expect(stage.messages().filter(m => m.type === 'init')).toHaveLength(1)
  stage.dispose()
})

it('共享桥在卸载后忽略迟到的尺寸、文档和字体回报', () => {
  const stage = prepare()
  stage.dispose()
  stage.resize()
  stage.ready(null)
  stage.load()
  stage.receive({ source: null, data: { __foliaFontDone: true } })
  stage.draw()
  expect(stage.frame.contentWindow).toBeNull()
  expect(stage.unsubscribe).toHaveBeenCalledWith('message', stage.receive)
  expect(stage.messages()).toEqual([])
})
