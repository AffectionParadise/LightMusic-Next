import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import { createLiziSession } from '../../src/folia/liziSession'

it.each([
  'lizi-542-thunderhead', 'lizi-552-rainpavilion', 'lizi-604-noir', 'lizi-621-overpass',
  'lizi-561-popart', 'lizi-628-paperflash'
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

it.each([
  'lizi-001-particles', 'lizi-002-starfield', 'lizi-010-embers', 'lizi-031-cube',
  'lizi-067-etch', 'lizi-083-frost', 'lizi-099-bioluma',
  'lizi-559-highway', 'lizi-563-arcade'
])('在 %s 中替换歌词，初始化清零后立即恢复暂停位置', async id => {
  const plugin = '../../third-party/folia/build-renderer.mjs'
  const { default: make } = await import(plugin)
  const path = resolve('third-party/folia/mods/lizi', id, 'client.mjs')
  const code = make().transform(readFileSync(path, 'utf8'), path) as string
  const begin = code.indexOf('const next = ctx.readLiziSong')
  const end = code.lastIndexOf('try {', code.indexOf('const lyricIndex', begin))
  expect(begin).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(begin)
  const first = {
    lines: [{ startTime: 1, endTime: 5, fullText: '天' }],
    song: null, seed: null, staticMode: false, isPaused: () => true
  }
  const session = createLiziSession(id, first)!
  const ctx = session.context
  const send = vi.fn()
  const update = runInNewContext(`
    let content = ctx.readLiziSong(), lastLive, lastBeatAt, beatIndex, bassAverage, keywordLine;
    () => { ${code.slice(begin, end)} }
  `, { ctx, send, seconds: 4.5, keywordReady: true, initPayload: ctx.readLiziSong })
  session.commit({ ...first, lines: [{ ...first.lines[0], fullText: '云' }] })
  update()
  update()
  expect(send.mock.calls).toMatchObject([
    ['init', { lines: [{ fullText: '云' }], playing: false }],
    ['tick', { time: 4.5, playing: false }]
  ])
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
