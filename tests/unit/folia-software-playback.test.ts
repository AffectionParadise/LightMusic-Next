import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import { createLiziSession } from '../../src/folia/liziSession'

it.each([
  'lizi-542-thunderhead', 'lizi-552-rainpavilion', 'lizi-604-noir', 'lizi-621-overpass',
  'lizi-561-popart', 'lizi-628-paperflash', 'lizi-631-startrack'
])(
  '相同时间换歌词时 %s 交接快照，不重建画布或提前切换原词',
  id => {
    const first = {
      lines: [{ startTime: 1, endTime: 5, fullText: '天' }],
      song: { title: '样本' }, seed: '一', staticMode: false
    }
    const session = createLiziSession(id, first)!
    expect(createLiziSession(id, { ...first, staticMode: true })).toBeUndefined()
    const view = session.context
    const read = view.readLiziSong
    const original = read()
    session.commit(structuredClone(first))
    expect(read()).toBe(original)
    session.commit({ ...first, lines: [{ ...first.lines[0], fullText: '雨' }] })
    expect(session.context).toBe(view)
    expect(read().lines[0].fullText).toBe('雨')
    expect(original.lines[0].fullText).toBe('天')
    session.commit(first)
    expect(read().lines[0].fullText).toBe('天')
  }
)

const resets = [
  'lizi-001-particles', 'lizi-002-starfield', 'lizi-010-embers', 'lizi-031-cube',
  'lizi-067-etch', 'lizi-083-frost', 'lizi-099-bioluma', 'lizi-559-highway', 'lizi-563-arcade'
]
const readsTime = [
  'lizi-542-thunderhead', 'lizi-552-rainpavilion', 'lizi-604-noir', 'lizi-621-overpass',
  'lizi-561-popart', 'lizi-628-paperflash', 'lizi-631-startrack', 'lizi-582-tunnel', 'lizi-614-portal'
]
const plugin = '../../third-party/folia/build-renderer.mjs'
async function transform(name: string) {
  const { default: make } = await import(plugin)
  const path = resolve('third-party/folia/mods/lizi', name)
  return make().transform(readFileSync(path, 'utf8'), path) as string
}

it.each([...resets, ...readsTime])('%s 首帧、换词、改色与换歌均按场景顺序交接时钟', async id => {
  // 直接执行构建钩子生成的客户端，保留真实歌词序列化、加载回调、设置回调和帧回调。
  const code = await transform(id + '/client.mjs')
  const body = code.slice(code.indexOf('const DEFAULTS'), code.indexOf('export default function'))
  const messages: Array<{ type: string; payload: { song?: { id: string } } }> = []
  let load!: () => void, change!: () => void, draw!: (now: number) => void
  let time = 4.5, paused = true, accentColor = '#111111', opacity = 1
  const first = {
    lines: [{ startTime: 1, endTime: 5, fullText: '天' }],
    song: { title: '同名' }, seed: 'private-first', staticMode: false,
    getDisplay: () => ({}), getTheme: () => ({}), getLineIndex: () => 0, getDuration: () => 30,
    isPaused: () => paused, lyricTime: { get: () => time }, getSettings: () => ({ accentColor, opacity }),
    onFrame: (fn: typeof draw) => { draw = fn }, onChange: (fn: typeof change) => { change = fn },
    audio: { getBands: () => ({ bass: 0, lowMid: 0, mid: 0, vocal: 0, treble: 0 }) }
  }
  const session = createLiziSession(id, first)!
  let signal: ((event: unknown) => void) | undefined, pending = false
  const child = { postMessage: (packet: typeof messages[number]) => messages.push(packet) }
  const element = () => ({
    style: {},
    setAttribute(key: string) { if (key === 'data-folia-initializing') pending = true },
    removeAttribute(key: string) { if (key === 'data-folia-initializing') pending = false },
    appendChild() {}, isConnected: true, clientWidth: 300, clientHeight: 200,
    addEventListener(event: string, callback: typeof load) { if (event === 'load') load = callback },
    contentWindow: child
  })
  runInNewContext(body + '\nmountStage(container, ctx)', {
    ctx: session.context, STAGE_HTML: '<head></head>', container: element(), document: { createElement: element },
    window: {
      addEventListener(_type: string, callback: typeof signal) { signal = callback },
      removeEventListener() { signal = undefined }
    },
    ResizeObserver: class {
      constructor(private callback: () => void) {}
      observe() { this.callback() }
      disconnect() {}
    }
  })
  function take(text: string) {
    const sent = messages.splice(0).filter(item => ['tick', 'init'].includes(item.type))
    const tick = { type: 'tick', payload: { time, playing: !paused } }
    const init = { type: 'init', payload: { playing: !paused, lines: [{ text }] } }
    expect(sent).toMatchObject(resets.includes(id) ? [init, tick] : [tick, init])
    const key = sent.find(item => item.type === 'init')!.payload.song!.id
    expect(key).toBeTruthy()
    expect(JSON.stringify(sent)).not.toContain('private-')
    return key
  }
  const edited = { ...first, lines: [{ ...first.lines[0], fullText: '云' }] }
  session.commit(edited)
  accentColor = '#010101'
  change()
  draw(10)
  expect(messages).toHaveLength(0)
  if (['lizi-542-thunderhead', 'lizi-552-rainpavilion', 'lizi-559-highway', 'lizi-563-arcade'].includes(id)) {
    const notify = (type: string, source: unknown = child) => signal!({ source, data: { __c100: 1, type } })
    notify('ready', null)
    notify('ready', {})
    notify('lm-painted')
    expect(pending).toBe(true)
    expect(messages).toHaveLength(0)
    notify('ready')
    notify('ready')
    notify('lm-painted', {})
    expect(pending).toBe(true)
    notify('lm-painted')
    expect(pending).toBe(false)
    expect(signal).toBeUndefined()
  } else load()
  expect(messages.find(item => item.type === 'init')?.payload).toMatchObject({ accent: [1, 1, 1] })
  const key = take('云')
  time = 3
  opacity = 0.8
  accentColor = '#020304'
  change()
  expect(messages.find(item => item.type === 'init')?.payload).toMatchObject({ accent: [2, 3, 4] })
  expect(take('云')).toBe(key)
  session.commit(first)
  draw(20)
  expect(take('天')).toBe(key)
  draw(40)
  expect(messages.splice(0).some(item => item.type === 'init')).toBe(false)
  paused = false
  time = 0.25
  session.commit({ ...first, seed: 'private-second' })
  draw(80)
  const next = take('天')
  expect(next).not.toBe(key)
  session.commit(first)
  draw(100)
  expect(take('天')).not.toBe(next)
})

it('霓虹雨巷首帧与换曲使用最新快照，按当前时钟初始化并保留暂停状态', async () => {
  const code = await transform('shared/bridge.mjs')
  const body = code.slice(code.indexOf('const songOf ='), code.indexOf('let pageLoaded ='))
  const frame = code.slice(code.indexOf('const next = ctx.readLiziSong'), code.indexOf('if (!isBackground) updateKeyword();'))
  const first = { song: { title: '同名' }, seed: 'private-a', lines: [], staticMode: false }
  const session = createLiziSession('lizi-674-neon-alley', first)!
  const send = vi.fn()
  const stage = runInNewContext(`
    let content = ctx.readLiziSong(), currentKwKey = '上一首'
    const linesOf = () => content.lines
    ${body}
    ;({ start, initialize, draw: seconds => { ${frame} } })
  `, {
    ctx: { ...session.context, isPaused: () => true, lyricTime: { get: () => 3.5 } },
    send, config: {}, isBackground: false, disposed: false, hostTheme() {}, updateKeyword() {},
    stageSettings: [], state: { settings: {}, accentRgb: [1, 2, 3] }
  })
  const initial = session.context.readLiziSong().songKey
  session.commit({ ...first, song: { title: '补充标题' } })
  stage.start()
  expect(send.mock.calls).toMatchObject([
    ['tick', { time: 3.5, playing: false }],
    ['init', { playing: false, song: { id: initial, title: '补充标题' } }]
  ])
  expect(initial).not.toContain('private-')
  send.mockClear()
  session.commit({ ...first, seed: 'private-b' })
  stage.draw(0.5)
  const key = session.context.readLiziSong().songKey
  expect(key).not.toBe(initial)
  stage.draw(0.6)
  stage.initialize()
  expect(send.mock.calls).toMatchObject([
    ['tick', { time: 0.5, playing: false }],
    ['init', { playing: false, song: { id: key, title: '同名' } }],
    ['tick', { time: 0.6, playing: false }],
    ['tick', { time: 3.5, playing: false }],
    ['init', { playing: false, song: { id: key, title: '同名' } }]
  ])
})

it('没有曲库标识时使用歌曲信息区分换词和切歌', () => {
  const first = { song: { title: '甲' }, seed: null, lines: [{ startTime: 1, endTime: 5, fullText: '天' }], staticMode: false }
  const session = createLiziSession('lizi-628-paperflash', first)!
  const key = session.context.readLiziSong().songKey
  session.commit({ ...first, lines: [] })
  expect(session.context.readLiziSong().songKey).toBe(key)
  session.commit({ ...first, song: { title: '乙' } })
  expect(session.context.readLiziSong().songKey).not.toBe(key)
})

it('高密度屏的软件场景限制像素量，切出后恢复设备倍率且不残留监听器', async () => {
  const source = '../../src/folia/sampling.js'
  const { installSampling } = await import(source)
  const removeEventListener = vi.fn()
  const addEventListener = vi.fn()
  const surface = { devicePixelRatio: 2, removeEventListener, addEventListener }
  vi.stubGlobal('document', { documentElement: { dataset: {} } })
  vi.stubGlobal('window', surface)
  vi.stubGlobal('HTMLCanvasElement', class {})
  try {
    const restore = installSampling(false, false, 0.5, true, true)
    expect(surface.devicePixelRatio).toBe(1)
    restore()
    expect(surface.devicePixelRatio).toBe(2)
    const release = installSampling(false, false, 0.5, true, false)
    expect(surface.devicePixelRatio).toBe(2)
    release()
    expect(addEventListener).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})
