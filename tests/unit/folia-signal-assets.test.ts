import { runInNewContext } from 'node:vm'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const plugin = '../../src/folia/signalAssets.mjs'

it('失真频道的独立资源与内嵌文件逐字节相同，并且只引用当前构建的文件', async () => {
  const { emitSignalAssets } = await import(plugin)
  const source = readFileSync('third-party/folia/mods/community/signal-channel/vendor/signal-engine.mjs', 'utf8')
  const files = new Map<string, Buffer>()
  const script = emitSignalAssets(source, ({ name, source }: { name: string; source: Buffer }) => {
    files.set(name, source)
    return 'asset' + files.size
  })
  expect(files.size).toBe(7)
  expect(files.has('signal-stage.glb')).toBe(true)
  const originals = [...source.matchAll(/data:(?:image\/png|application\/octet-stream);base64,([\w+/=]+)"/g)]
  expect(originals).toHaveLength(files.size)
  Array.from(files.values()).forEach((bytes, index) => {
    expect(bytes.equals(Buffer.from(originals[index][1], 'base64'))).toBe(true)
    expect(script).toContain('import.meta.ROLLUP_FILE_URL_asset' + (index + 1))
  })
  expect(script).not.toContain('base64,')
  expect(() => emitSignalAssets(script, () => 'bad')).toThrow('缺失')
})

it('失真频道在软件帧未完成时合并时钟推进，参数刷新、暂停和强制重绘仍能提交', async () => {
  const startup = '../../src/folia/visualizerStartup.mjs'
  const { adaptVisualizerStartup } = await import(startup)
  const file = 'third-party/folia/mods/community/signal-channel/client.mjs'
  const code = adaptVisualizerStartup(readFileSync(file, 'utf8'), file)
  const start = code.indexOf('const paint = (hard = false)')
  const end = code.indexOf('const pendingScene', start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  const frames: number[] = []
  let time = 1, busy = true, paused = false
  const context = {
    visible: true, disposed: false, failed: false, preparing: false, force: false, staticIndex: -1,
    options: {}, song: {}, reduced: false, wordColors: [], energy: 0, lastMs: 0,
    ctx: { lyricTime: { get: () => time }, isPaused: () => paused },
    read: (fn: () => unknown) => fn(),
    engine: {
      previewBusy: () => busy, needsFrame: () => false,
      draw: ({ positionMs }: { positionMs: number }) => frames.push(positionMs)
    }
  }
  const paint = runInNewContext(code.slice(start, end) + '\npaint', context)
  paint()
  expect(context.lastMs).toBe(0)
  time = 2
  busy = false
  paint()
  busy = true
  time = 3
  context.force = true
  paint()
  time = 4
  paused = true
  paint()
  paint()
  paint(true)
  context.disposed = true
  paint(true)
  expect(frames).toEqual([2000, 3000, 4000, 4000])
})

it('失真频道顺播交换两张纹理，跳句、变更背景时补绘，普通侧屏不随歌词同步重绘', async () => {
  const startup = '../../src/folia/visualizerStartup.mjs'
  const { adaptVisualizerStartup } = await import(startup)
  const file = 'third-party/folia/mods/community/signal-channel/vendor/signal-engine.mjs'
  const code = adaptVisualizerStartup(readFileSync(file, 'utf8'), file)
  expect(code).toContain("foliumHost.isPreview('mod:signal-channel:signal-channel')")
  expect(code).toContain('previewBusy: world.previewBusy')
  expect(code).toContain('previewBusy: preview.busy')
  expect(code).toContain('preview.presented()')
  expect(code).toContain('preview.release()')
  // 执行适配后的屏幕更新函数。只模拟绘图调用，不依赖 GPU 或字体。
  const start = code.indexOf('function update(frame)', code.indexOf('function crt(no)'))
  const end = code.indexOf('function paint(g, cue,', start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  function screen(lyric: boolean, number = false) {
    const canvas = () => ({ image: { getContext: () => ({}) } })
    const map = canvas()
    const history = canvas()
    const mat = { map, history, previousInput: { value: history }, progress: { value: {} } }
    const paints: number[] = []
    const update = runInNewContext(code.slice(start, end) + '\nupdate', {
      lyric, number, mat, map, hero: false, tile: 0, sidePhase: 0, no: 2, old: -1, lastColors: null,
      lastCue: null, lastBackdrop: null, lastPaintAt: 0, displayFace: {}, paletteSettling: false,
      rows: [], g: {}, performance, follow() {}, paint: (_: unknown, cue: number) => paints.push(cue)
    })
    function draw(cue: number, previous: number | null, backdrop = 1) {
      update({ cue, previous, backdrop, index: cue, time: 1, progress: [0] })
      expect(mat.previousInput.value).toBe(mat.history)
      expect(mat.history).not.toBe(mat.map)
    }
    return { draw, paints, mat, map, history }
  }

  const main = screen(true)
  main.draw(1, null)
  main.draw(2, 1)
  expect(main.mat.history).toBe(main.map)
  main.draw(3, 2)
  expect(main.mat.history).toBe(main.history)
  expect(main.paints).toEqual([1, 2, 3])
  main.draw(8, 7)
  main.draw(9, 8, 2)
  expect(main.paints).toEqual([1, 2, 3, 8, 7, 9, 8])
  for (const numbered of [false, true]) {
    const side = screen(false, numbered)
    side.draw(1, null)
    side.draw(2, 1)
    expect(side.paints).toEqual(numbered ? [1, 2] : [1])
  }
})
