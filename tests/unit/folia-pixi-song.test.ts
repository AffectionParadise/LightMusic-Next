import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

const path = '../../src/folia/visualizerStartup.mjs'
const { adaptVisualizerStartup: adapt } = await import(path)

it('商籁暂停换词时复用同曲原有图标和片尾，替换段落并补绘，同名异曲和新主题仍预热', async () => {
  const file = 'folia-major-770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/visualizer/sonnet/createSonnetPixiRuntime.ts'
  const source = execFileSync('tar', ['-xOf', 'third-party/folia/folia-v0.8.6.tar.gz', file],
    { encoding: 'utf8', windowsHide: true })
  const code = adapt(source, file)
  const start = code.indexOf('if (isSoftwarePlayback() && this.options.paused && !this.songSwap')
  const end = code.indexOf('const pendingIcons = ', start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  const commit = runInNewContext('(function(next, signal, software){const isSoftwarePlayback=()=>software; ' +
    code.slice(start, end) + 'return "warm"})')
  const clearScenes = vi.fn(), renderOnce = vi.fn()
  const theme = { palette: ['a'] }
  const scene = { options: { paused: true, songSeed: 's', theme, program: '旧' }, clearScenes, renderOnce }
  const song = { seed: 's', theme: structuredClone(theme), program: '新' }
  expect(commit.call(scene, song, undefined, true)).toBeUndefined()
  expect(scene.options.program).toBe('新')
  expect(commit.call(scene, song, undefined, false)).toBe('warm')
  expect(commit.call(scene, song, { aborted: true }, true)).toBe('warm')
  expect(commit.call(scene, { ...song, theme: {} }, undefined, true)).toBe('warm')
  expect(commit.call(scene, { ...song, seed: 'b' }, undefined, true)).toBe('warm')
  scene.options.paused = false
  expect(commit.call(scene, song, undefined, true)).toBe('warm')
  expect(clearScenes).toHaveBeenCalledOnce()
  expect(renderOnce).toHaveBeenCalledOnce()
})

it('tempera 暂停换稿保留同色边框，换歌、换配色、交叠和硬件绘制保留原交接', () => {
  const file = 'folia-major-770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/visualizer/tempera/createTemperaPixiRuntime.ts'
  const source = execFileSync('tar', ['-xOf', 'third-party/folia/folia-v0.8.6.tar.gz', file],
    { encoding: 'utf8', windowsHide: true })
  const code = adapt(source, file)
  const start = code.indexOf('if (isSoftwarePlayback() && this.options.paused && !this.songSwap.active')
  const end = code.indexOf('this.options.songSeed = next.seed;', start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  const commit = runInNewContext('(function(next, staged, software){const isSoftwarePlayback=()=>software; ' +
    code.slice(start, end) + 'return "rebuild"})')
  const opts = { paused: true, songSeed: 'a', theme: { ink: 5 }, program: '旧', coverColors: ['red'] }
  const scene = { options: opts, clearScenes: vi.fn(), songSwap: { active: false } }
  const song = { seed: 'a', theme: { ink: 5 }, program: '新', coverColors: ['red'] }
  expect(commit.call(scene, song, null, true)).toBeUndefined()
  expect(opts.program).toBe('新')
  for (const change of [{ seed: 'b' }, { theme: { ink: 7 } }, { coverColors: [] }])
    expect(commit.call(scene, { ...song, ...change }, null, true)).toBe('rebuild')
  expect(commit.call(scene, song, null, false)).toBe('rebuild')
  expect(commit.call(scene, song, {}, true)).toBe('rebuild')
  scene.songSwap.active = true
  expect(commit.call(scene, song, null, true)).toBe('rebuild')
  expect(scene.clearScenes).toHaveBeenCalledOnce()
})

it('甜词暂停仅合并重复装饰帧，换稿、清空、定位、缩放和恢复播放立即绘制', () => {
  const file = 'third-party/folia/mods/community/sweet-lyrics/client.mjs'
  const code = adapt(readFileSync(file, 'utf8'), file)
  const start = code.indexOf('const resolveLines =')
  const end = code.indexOf('const pickLineIndex', start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  expect(code).toContain('if (skipDecoration(now, ts)) return;')
  let lines = ['首稿']
  let paused = true
  const ctx = { lines, readStageLines: () => lines, isPaused: () => paused }
  const scope = { ctx, mainMetrics: true }
  const { resolveLines, skipDecoration } = runInNewContext(code.slice(start, end) +
    '({ resolveLines, skipDecoration })', scope)
  expect(skipDecoration(2.5, 10)).toBe(false)
  expect(skipDecoration(2.5, 50)).toBe(true)
  expect(skipDecoration(2.5, 110)).toBe(false)
  lines = ['新稿']
  expect(skipDecoration(2.5, 120)).toBe(false)
  expect(resolveLines()).toBe(lines)
  expect(skipDecoration(4.5, 130)).toBe(false)
  scope.mainMetrics = false
  expect(skipDecoration(4.5, 140)).toBe(false)
  scope.mainMetrics = true
  lines = []
  expect(skipDecoration(4.5, 150)).toBe(false)
  expect(resolveLines()).toEqual([])
  paused = false
  expect(skipDecoration(4.5, 160)).toBe(false)
  paused = true
  expect(skipDecoration(4.5, 170)).toBe(false)
  const hardware = runInNewContext(code.slice(start, end) + 'skipDecoration',
    { ctx: { lines, isPaused: () => true }, mainMetrics: true })
  expect(hardware(4.5, 170) || hardware(4.5, 171)).toBe(false)
})

it('52Hz 同一时间与行号换稿只重建当前字形和距离场，清空及纯音乐不会残留旧词', () => {
  const file = 'third-party/folia/mods/visualizer52hz/stage.mjs'
  const code = adapt(readFileSync(file, 'utf8'), file)
  const start = code.indexOf('let lines = ctx.readStageLines')
  const end = code.indexOf('const songSeed', start)
  const tick = code.slice(code.indexOf('const tick = () => {'), code.indexOf('    rebuildGeometry();\n    applyLook();'))
  expect(start).toBeGreaterThan(0)
  expect(tick).toContain('if (!dirty')
  const hide = vi.fn(), render = vi.fn(), reset = vi.fn(), show = vi.fn()
  let lines = [{ fullText: '同' }]
  const draw = runInNewContext(code.slice(start, end) + `
    let lastTime = 2.5, lastWall = 0, openSlot = 0, shownKey = 'line:0', renderedTime = 2.5
    let dirty = false, historyStart = 0
    const sourceAt = () => ({ key: hasLyrics ? 'line:0' : 'pith:0' })
    const switchSource = source => { shownKey = source.key; show(lines[0]?.fullText, shownKey) }
    const recordAudio = () => { if (lastTime === null) reset(openSlot) }
    ${tick}
    tick`, {
    ctx: { lyricTime: { get: () => 2.5 }, readStageLines: () => lines }, app: { render },
    text: { hide, update: () => false }, ring: { uniforms: {} }, applyWindows: vi.fn(),
    performance, reset, show
  })
  draw()
  lines = [{ fullText: '新' }]
  draw()
  draw()
  expect(show).toHaveBeenCalledWith('新', 'line:0')
  expect(reset).toHaveBeenCalledWith(-1)
  lines = []
  draw()
  expect(show).toHaveBeenLastCalledWith(undefined, 'pith:0')
  expect(render).toHaveBeenCalledTimes(2)
  expect(hide).toHaveBeenCalledTimes(2)
})
