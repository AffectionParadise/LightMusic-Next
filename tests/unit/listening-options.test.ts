import { expect, it, vi } from 'vitest'
import { listeningOptions, validListeningOption } from '../../src/shared/listeningOptions'
import { empty, type Local } from '../../src/shared/model'
import { canRememberPosition } from '../../src/shared/playbackTools'
import { ListeningLog } from '../../src/core/listening'
import { PlayHistory } from '../../src/core/playHistory'
import { createSettingsHandler } from '../../src/main/preferences/applySettings'
import { PlaybackTools } from '../../src/main/playback/playbackTools'
import { sleepDraft } from '../../src/core/sleepClock'
import { wallGeometry, wallLayout, wallScrollAfterResize } from '../../src/renderer/src/features/player/wallLayout'

vi.mock('electron', () => ({ app: {}, dialog: {} }))
vi.mock('../../src/main/work', () => ({}))
vi.mock('../../src/main/system', () => ({}))
vi.mock('../../src/main/preferences/historyCommands', () => ({ confirmHistoryPolicy: () => undefined }))
vi.mock('../../src/main/integrations/foliaCommands', () => ({}))
vi.mock('../../src/main/decision', () => ({}))
vi.mock('../../src/main/playback/playbackOffline', () => ({
  PlaybackOffline: class {
    cancel = vi.fn()
    status = vi.fn()
  }
}))

function recording(position = 200): Local {
  return {
    id: 'a', artist: '甲', title: '节目', album: '专辑', format: 'wav', duration: 600,
    playbackNotes: { marks: [], position }
  }
}

it('逐项校验播放偏好，非法菜单值、非整数及数字字符串均不可写入', () => {
  const invalid = {
    volumeStepPercent: [0, 11, 1.5],
    longMediaMinutes: [0, 15, 61],
    failedSkipSeconds: [0, 4],
    resumeRewindSeconds: [-1, 1, 20],
    previousBehavior: ['next'],
    queueInitialTab: ['queue'],
    historyRepeatMinutes: [10],
    wallDensity: ['large'],
    audioIdleMs: [0, 2.6],
    outputPriority: ['auto'],
    sleepDefaultMinutes: [0, 1441, 10.2],
    practiceDefaultBeats: [1, 5, 10],
    practiceDefaultBpm: [19, 301, 99.9]
  } satisfies Record<keyof typeof listeningOptions, unknown[]>
  for (const [key, values] of Object.entries(invalid)) {
    const value = listeningOptions[key as keyof typeof listeningOptions]
    expect(validListeningOption(key, value)).toBe(true)
    if (typeof value === 'number') expect(validListeningOption(key, String(value))).toBe(false)
    for (const bad of [...values, null, NaN, undefined]) expect(validListeningOption(key, bad)).toBe(false)
  }
  expect(validListeningOption('other', undefined)).toBe(true)
})

it('主窗口步长读取最新偏好，视频和迷你滚轮的独立设置仍生效', async () => {
  const s = empty()
  const settings = createSettingsHandler({
    lib: { s, data: {} }, queries: {}, playback: { settings: vi.fn() }, player: { applySettings: vi.fn() },
    finishCommand: () => ''
  } as unknown as Parameters<typeof createSettingsHandler>[0])
  Object.assign(s.prefs, { mute: true, volume: 0.82, volumeStepPercent: 7, miniVolumeStep: 1 })
  const up = () => settings({ type: 'volumeStep', direction: 1 })
  await Promise.all([up(), up(), up()])
  expect(s.prefs.volume).toBe(1)
  expect(s.prefs.mute).toBe(false)
  await settings({ type: 'volumeStep', direction: -1, miniWheel: true })
  expect(s.prefs.volume).toBe(0.99)
  s.current = 'row'
  s.queue = [{ id: 'mv', key: 'row' }]
  s.tracks.mv = { ...recording(), id: 'mv', video: true }
  Object.assign(s.prefs, { separateVideoVolume: true, videoVolume: 0.05, volumeStepPercent: 3 })
  await settings({ type: 'volumeStep', direction: -1 })
  expect(s.prefs.videoVolume).toBe(0.02)
  await settings({ type: 'volumeStep', direction: -1 })
  expect(s.prefs.videoVolume).toBe(0)
  expect(s.prefs.volume).toBe(0.99)
})

it('调整长节目门槛立即过滤旧位置，再调低时仍可恢复原位置', () => {
  const s = empty()
  const book = new PlayHistory(s, new ListeningLog())
  const a = recording()
  s.prefs.rememberLongMedia = true
  expect(canRememberPosition(599.9, s.prefs)).toBe(false)
  expect(canRememberPosition(600, s.prefs)).toBe(true)
  expect(canRememberPosition(Infinity, s.prefs)).toBe(false)
  book.load(undefined, undefined, ['a'])
  const resume = () => book.page(0, { a }).positions?.a
  expect(resume()).toBe(200)
  s.prefs.longMediaMinutes = 20
  expect(resume()).toBeUndefined()
  s.prefs.longMediaMinutes = 5
  expect(resume()).toBe(200)
  s.prefs.rememberLongMedia = false
  expect(resume()).toBeUndefined()
})

function replay(position: number) {
  const s = empty()
  const a = recording(position)
  s.duration = a.duration
  s.prefs.rememberLongMedia = true
  s.prefs.resumeRewindSeconds = 10
  const persist = vi.fn()
  const playback = new PlaybackTools(() => s, vi.fn(), persist, vi.fn(), () => ({ a }), '', vi.fn())
  return { s, a, playback, persist }
}

it('回听期间退出和重开均不累计回退，播放超过原进度后恢复写入', () => {
  const { s, a, playback, persist } = replay(200)
  for (const key of ['a1', 'a2', 'a3']) {
    s.time = playback.start(a, key, 0)
    expect(s.time).toBe(190)
    s.time += 6
    playback.tick()
    expect(a.playbackNotes?.position).toBe(200)
    expect(persist).not.toHaveBeenCalled()
  }
  s.time = 201
  playback.tick()
  expect(a.playbackNotes?.position).toBe(201)
  expect(persist).toHaveBeenCalledOnce()
  playback.close()
})

it('回听最早从零开始，手动定位和显式起点不受回听限制', () => {
  const { s, a, playback } = replay(8)
  s.time = playback.start(a, 'a1', 0)
  expect(s.time).toBe(0)
  s.time = 5
  playback.beforeSeek()
  playback.tick()
  expect(a.playbackNotes?.position).toBe(5)
  expect(playback.start(a, 'a2', 4, true)).toBe(4)
  expect(playback.start(a, 'a3', 0, true)).toBe(0)
  playback.close()
})

it('倒计时仅预填新计划，跨日的截止时间基于建议结束时刻', () => {
  const now = +new Date(2026, 8, 1, 23, 30)
  expect(sleepDraft({}, now, 50)).toEqual({ minutes: '50', clock: '23:00', cutoff: '01:20' })
  const running = { timer: now + 61000, latest: now + 600000 }
  expect(sleepDraft(running, now, 1440)).toEqual({ minutes: '2', clock: '23:31', cutoff: '23:40' })
})

it.each(['grid', 'bravais', 'poster', 'radio'])('封面密度改变目标尺寸，%s 保持首行条目和偏移', suite => {
  const height = 520
  const geometry = (density: typeof listeningOptions.wallDensity, h = height) => {
    const view = wallGeometry(1360, h, 14, 14, density, suite === 'radio' || suite === 'grid',
      suite === 'poster' || suite === 'radio', suite === 'bravais')
    return { ...view, height: h, layout: wallLayout(0, view.columns), end: 10000 }
  }
  const dense = geometry('compact')
  const mid = geometry('standard')
  const wide = geometry('spacious')
  expect(dense.columns).toBeGreaterThan(mid.columns)
  expect(mid.columns).toBeGreaterThan(wide.columns)
  const next = wallScrollAfterResize(mid, wide, 3.25 * mid.stride)
  expect(next / wide.stride).toBeCloseTo(wide.layout.row(mid.columns * 3) + 0.25)
  if (suite === 'grid' || suite === 'radio') {
    expect(geometry('compact', 95).sideTitle).toBe(true)
    expect(geometry('compact', 95).columns).toBeGreaterThan(geometry('spacious', 95).columns)
    expect(geometry('spacious', 95).stride).toBeLessThanOrEqual(95)
  }
})
