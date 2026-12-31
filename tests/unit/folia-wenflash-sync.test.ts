import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import { createWenflashSession } from '../../src/folia/wenflashSession'

const startup = '../../src/folia/visualizerStartup.mjs'
const file = 'third-party/folia/mods/community/wenflash/client.mjs'
const source = readFileSync(file, 'utf8')
const line = (text: string, translation: string) => ({
  fullText: text, translation, startTime: 1, endTime: 5,
  words: [{ text, startTime: 1, endTime: 5 }]
})

async function mount(software: boolean) {
  const { adaptVisualizerStartup } = await import(startup)
  const code = adaptVisualizerStartup(source, file)
  const begin = code.indexOf('const DEFAULTS =')
  const end = code.indexOf('export default function activate')
  expect(begin).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(begin)
  let now = 0, time = 2.5
  const engine = {
    setSong: vi.fn(), update: vi.fn(), setPalette: vi.fn(), setTheme: vi.fn(), dispose: vi.fn()
  }
  const createWenflashEngine = vi.fn(() => engine)
  const element = () => ({ style: {}, appendChild: vi.fn(), remove: vi.fn() })
  const mountWenflash = runInNewContext(code.slice(begin, end) + '\nmountWenflash', {
    createWenflashEngine, document: { createElement: element },
    fallbackColors: () => ({ palette: ['#fff'] }),
    performance: { now: () => now }, setTimeout: vi.fn()
  })
  let draw = () => {}
  const onFrame = (callback: () => void) => { draw = callback; return vi.fn() }
  const initial = {
    seed: 'a', song: { title: '曲名' }, lines: [line('风', '風')],
    lyricTime: { get: () => time }, onFrame, onResize: () => vi.fn(), onChange: () => vi.fn()
  }
  const session = createWenflashSession(initial)
  const dispose = await mountWenflash({}, element(), software ? session.context : initial)
  now = 400
  return {
    engine, createWenflashEngine, dispose, draw,
    seek(seconds: number) { time = seconds },
    replace(lines: typeof initial.lines) { session.commit({ ...initial, lines }) }
  }
}

it('文闪同曲原位换词，暂停在同一毫秒也重画新原词和翻译', async () => {
  const { draw, engine, createWenflashEngine, dispose, replace, seek } = await mount(true)
  draw()
  expect(createWenflashEngine).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ textureResolution: 0.75 }))
  expect(engine.update).toHaveBeenLastCalledWith(2500)
  replace([line('新', '旧译')])
  replace([line('新', '新译')])
  expect(engine.setSong).not.toHaveBeenCalled()
  draw()
  expect(engine.setSong).toHaveBeenCalledOnce()
  expect(engine.setSong.mock.calls[0][0]).toMatchObject({
    title: '曲名', lines: [{ text: '新', translation: '新译', words: [{ startMs: 1000, endMs: 5000 }] }]
  })
  expect(engine.update).toHaveBeenCalledTimes(2)
  expect(engine.update).toHaveBeenLastCalledWith(2500)
  expect(engine.setSong.mock.invocationCallOrder[0]).toBeLessThan(engine.update.mock.invocationCallOrder[1])
  draw()
  expect(engine.update).toHaveBeenCalledTimes(2)
  replace([line('新', '另一译文')])
  seek(4.5)
  draw()
  expect(engine.setSong.mock.calls[1][0].lines[0].translation).toBe('另一译文')
  expect(engine.update).toHaveBeenLastCalledWith(4500)
  replace([])
  seek(2.5)
  draw()
  expect(engine.setSong.mock.calls[2][0].lines).toEqual([])
  expect(engine.update).toHaveBeenLastCalledWith(2500)
  expect(createWenflashEngine).toHaveBeenCalledOnce()
  dispose()
  replace([line('迟', '晚')])
  draw()
  expect(engine.dispose).toHaveBeenCalledOnce()
  expect(engine.setSong).toHaveBeenCalledTimes(3)
})

it('未接管的文闪仍使用上游画质和初始歌词', async () => {
  const { draw, createWenflashEngine, engine, dispose } = await mount(false)
  draw()
  expect(createWenflashEngine).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    textureResolution: 1.5, song: expect.objectContaining({ lines: [expect.objectContaining({ text: '风' })] })
  }))
  expect(engine.setSong).not.toHaveBeenCalled()
  dispose()
})

it('文闪上游锚点缺失或重复时中止构建', async () => {
  const { adaptVisualizerStartup } = await import(startup)
  const key = 'const song = toZiluxSong(ctx, staticIndex);'
  expect(() => adaptVisualizerStartup(source.replace(key, ''), file)).toThrow()
  expect(() => adaptVisualizerStartup(source + key, file)).toThrow()
})
