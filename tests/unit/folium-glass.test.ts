import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import { createLiziSession } from '../../src/folia/liziSession'
import { deferred } from '../helpers/deferred'

const id = 'lizi-581-spatial-glass'
const plugin = '../../third-party/folia/build-renderer.mjs'
const { default: createPlugin } = await import(plugin)
async function transform(name: string) {
  const file = resolve('third-party/folia/mods/lizi', name)
  return createPlugin().transform(readFileSync(file, 'utf8'), file) as string
}
const first = { staticMode: false, seed: 'private', lines: [], song: { title: '甲' } }
const initial = { session: 7, coverUrl: 'light://cover/a' }

it('玻璃视窗提交后才交接播放会话，同曲换图沿用歌词快照，同名重开也更新代号', () => {
  expect(createLiziSession(id, { ...first, staticMode: true }, initial)).toBeUndefined()
  expect(createLiziSession(id, first)).toBeUndefined()
  const stage = createLiziSession(id, first, initial)!
  const { matchesLiziSession: matches, readLiziSong: read } = stage.context
  const original = read()
  expect(matches?.(7)).toBe(true)
  expect(matches?.(8)).toBe(false)
  stage.commit(first, { ...initial })
  expect(read()).toBe(original)
  stage.commit(first, { session: 7 })
  expect(read()).toBe(original)
  expect(stage.context.readLiziCover?.()).toBe('')
  stage.commit(first, { session: 8 })
  expect(matches?.(7)).toBe(false)
  expect(matches?.(8)).toBe(true)
  expect(read().songKey).not.toBe(original.songKey)
  expect(read().songKey).not.toContain(first.seed)
})

it('共享桥不等待封面即可发歌词，回切、换图失败及关闭后均不传递迟到图片', async () => {
  const code = await transform('shared/bridge.mjs')
  const body = code.slice(code.indexOf('const songOf ='), code.indexOf('let pageLoaded ='))
  const stage = createLiziSession(id, first, initial)!
  const requests: Array<ReturnType<typeof deferred<string>>> = []
  const readCoverDataUrl = vi.fn((source: string) => {
    if (source.endsWith('/failure')) return Promise.reject(Error('读取失败'))
    const pending = deferred<string>()
    requests.push(pending)
    return pending.promise
  })
  const send = vi.fn()
  const bridge = runInNewContext(`
    let content = ctx.readLiziSong(), disposed = false, currentKwKey = ''
    const linesOf = () => content.lines
    ${body}
    ;({ initialize, close: () => { disposed = true } })
  `, {
    ctx: { ...stage.context, isPaused: () => false, lyricTime: { get: () => 0.25 } },
    config: {}, state: { settings: {}, accentRgb: [1, 2, 3] }, send, readCoverDataUrl, isBackground: false
  })
  const change = (session: number, coverUrl?: string) => {
    stage.commit(first, { session, coverUrl })
    bridge.initialize()
  }
  bridge.initialize()
  expect(send.mock.calls).toMatchObject([
    ['tick', { time: 0.25 }], ['init', { song: { cover: '' }, lines: [] }]
  ])
  expect(JSON.stringify(send.mock.calls)).not.toMatch(/light:|private/)
  change(8, 'light://cover/b')
  change(9, initial.coverUrl)
  change(9, initial.coverUrl)
  expect(requests).toHaveLength(3)
  const art = 'data:image/jpeg;base64,QQ=='
  requests[2].resolve(art)
  requests[0].resolve('data:image/jpeg;base64,Qg==')
  requests[1].resolve('data:image/jpeg;base64,Qw==')
  await Promise.all(requests.map(r => r.promise))
  change(10, initial.coverUrl)
  expect(send.mock.lastCall?.[1].song.cover).toBe(art)
  change(11)
  expect(send.mock.lastCall?.[1].song.cover).toBe('')
  change(12, 'light://cover/failure')
  await Promise.resolve()
  expect(send.mock.lastCall?.[1].song.cover).toBe('')
  change(13, 'light://cover/late')
  bridge.close()
  requests[3].resolve(art)
  await requests[3].promise
  expect(send.mock.calls.filter(([type]) => type === 'lm-cover')).toEqual([
    ['lm-cover', { id: 'folia-2', cover: art }]
  ])
})

// 用构建后的消息处理器和纹理加载回调，保留真实的先后关系。绘制由桌面回归另验。
async function glassScene() {
  const code = await transform(id + '/stage.mjs')
  const html = JSON.parse(code.slice(code.indexOf('export default ') + 15).trim().replace(/;$/, '')) as string
  const cover = html.slice(html.indexOf('var glassSong,'), html.indexOf('var dustPts ='))
  const start = html.lastIndexOf('window.addEventListener("message", function(ev){', html.indexOf('var songId = p.song'))
  expect(start).toBeGreaterThan(0)
  const messages = html.slice(start, html.indexOf('function relayoutText()', start))
  let receive!: (event: object) => void
  const parent = {}
  const fallbackTex = { dispose: vi.fn() }
  const coverMat = { map: fallbackTex }
  const load = vi.fn()
  const live = { bass: 0, spectrum: null as number[] | null }
  const panels = [{ energy: 0 }]
  const spectrumSmooth = new Float32Array(18)
  const resetSignalBudget = vi.fn()
  const noop = () => {}
  runInNewContext(cover + messages, {
    window: { addEventListener(_name: string, fn: typeof receive) { receive = fn } }, parent, S: {}, live, panels,
    spectrumSmooth, fnum: Number, clamp01: Number, reportErr(error: Error) { throw error },
    normAccent: noop, applyPalette: noop, drawTimecode: noop, drawRing: noop, drawInfo: noop, syncLine: noop,
    clearAllText: noop, cancelSignal: noop, resetSignalBudget, wmEl: {}, glReady: true, coverMat, fallbackTex, coverUrlSeen: '',
    THREEJS: { TextureLoader: class { load = load } }
  })
  const send = (type: string, payload: object, source = parent) => receive({ source, data: { __c100: 1, type, payload } })
  const init = (id: string, cover = '') => send('init', { song: { id, cover } })
  return { init, send, live, panels, spectrumSmooth, load, fallbackTex, coverMat, resetSignalBudget }
}

it('换歌清空玻璃视窗的频谱平滑值和节拍，歌词回填保留本曲动态', async () => {
  const { init, send, live, panels, spectrumSmooth, resetSignalBudget } = await glassScene()
  init('a')
  send('beat', { level: 1 })
  send('live', { bass: 1, spectrum: [123] })
  expect(resetSignalBudget).toHaveBeenCalledTimes(1)
  spectrumSmooth.fill(1)
  init('a')
  expect(live.spectrum).toEqual([123])
  expect(panels[0].energy).toBeGreaterThan(0)
  expect(spectrumSmooth[0]).toBe(1)
  init('b')
  expect(resetSignalBudget).toHaveBeenCalledTimes(3)
  expect(live).toMatchObject({ bass: 0, spectrum: null })
  expect(panels[0].energy).toBe(0)
  expect(spectrumSmooth.every(x => x === 0)).toBe(true)
})

it('换图只释放旧纹理，拒绝外部消息、旧歌迟到和同图回切的旧加载回调', async () => {
  const { init, send, load, fallbackTex, coverMat } = await glassScene()
  const a = 'data:image/jpeg;base64,QQ=='
  const b = 'data:image/jpeg;base64,Qg=='
  init('a')
  send('lm-cover', { id: 'a', cover: a }, {})
  send('lm-cover', { id: 'old', cover: a })
  send('lm-cover', { id: 'a', cover: 'light://art/old' })
  expect(load).not.toHaveBeenCalled()
  send('lm-cover', { id: 'a', cover: a })
  init('b', b)
  init('c', a)
  init('c', a)
  expect(load.mock.calls.map(([url]) => url)).toEqual([a, b, a])
  const next = { dispose: vi.fn() }, stale = { dispose: vi.fn() }
  load.mock.calls[2][1](next)
  load.mock.calls[0][1](stale)
  load.mock.calls[1][3]()
  expect(coverMat.map).toBe(next)
  expect(stale.dispose).toHaveBeenCalledOnce()
  init('d')
  expect(next.dispose).toHaveBeenCalledOnce()
  expect(coverMat.map).toBe(fallbackTex)
  expect(fallbackTex.dispose).not.toHaveBeenCalled()
})
