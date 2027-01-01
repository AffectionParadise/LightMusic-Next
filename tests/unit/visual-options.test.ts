import { afterEach, expect, it, vi } from 'vitest'
import { validVisualOption, visualOptions } from '../../src/shared/visualOptions'
import { introCountdown } from '../../src/core/lyrics'
import { deskToolbarTimings } from '../../src/core/desktop'
import { noticeMilliseconds, noticeTimer } from '../../src/renderer/src/lib/noticeTiming'
import { lyricCopyText, lyricPointerSeek, previewPlayback } from '../../src/renderer/src/features/lyrics/lyricsModel'
import { moviePreset, sameMoviePreset } from '../../src/renderer/src/features/lyrics/moviePreset'

afterEach(() => { vi.useRealTimers() })

it('桌面首句倒计时按真实前奏结束点和秒数显示，不越过首句或无时间轴的边界', () => {
  const vocal = { time: 10, text: '一', words: [] }
  const lead = { ...vocal, kind: 'instrumental' as const, time: 0, endTime: 9.5 }
  for (const seconds of [2, 3, 5] as const) {
    const lines = [lead, vocal]
    expect(introCountdown(lines, 9.49 - seconds, seconds)).toBeUndefined()
    expect(introCountdown(lines, 9.5 - seconds, seconds)).toBe(Array(seconds).fill('•').join(' '))
    expect(introCountdown(lines, 9.49, seconds)).toBe('•')
    expect(introCountdown(lines, 9.5, seconds)).toBeUndefined()
    expect(introCountdown([{ ...vocal, time: -1 }], -2, seconds)).toBeUndefined()
    expect(introCountdown([], 0, seconds)).toBeUndefined()
  }
  expect(deskToolbarTimings.standard).toEqual({ enter: 100, leave: 340 })
  expect(deskToolbarTimings.deliberate).toEqual({ enter: 300, leave: 340 })
  expect(deskToolbarTimings.easy).toEqual({ enter: 100, leave: 1000 })
})

it('歌词复制使用当前声部与实际显示顺序，无时间轴、空译文和隐藏原文仍保留可读行', () => {
  const line = { time: -1, text: '原文', sub: '译文', roman: 'roman', words: [] }
  const p = { ...visualOptions, translation: true, romaji: false, lyricReadingFirst: true, lyricHideOriginal: true }
  expect(lyricCopyText(line, p)).toBe('原文\nroman\n译文')
  expect(lyricCopyText(line, { ...p, lyricCopyMode: 'original' })).toBe('原文')
  const shown = { ...p, lyricCopyMode: 'visible' as const }
  expect(lyricCopyText(line, shown)).toBe('译文')
  expect(lyricCopyText({ ...line, sub: ' ' }, shown)).toBe('原文')
  expect(lyricCopyText(line, { ...shown, romaji: true, lyricHideOriginal: false })).toBe('roman\n原文\n译文')
  expect(lyricCopyText({ ...line, text: '和声', roman: undefined }, { ...shown, translation: false })).toBe('和声')
})

it('同一次双击序列只定位一次，按钮模式保留辅助操作与触屏', () => {
  for (const mode of ['double', 'single', 'button'] as const) {
    const sequence = [lyricPointerSeek(mode, 1, false, false), lyricPointerSeek(mode, 2, false, false),
      lyricPointerSeek(mode, 2, false, true)]
    expect(sequence).toEqual([mode === 'single', false, mode === 'double'])
    expect(lyricPointerSeek(mode, 1, true, false)).toBe(true)
    expect(lyricPointerSeek(mode, 0, false, false)).toBe(true)
    expect(lyricPointerSeek(mode, 2, true, true)).toBe(false)
  }
})

it('主播放暂停时允许单独试听，隐藏或手动暂停的预览不被主播放唤醒', () => {
  const input = { mode: 'follow' as const, live: false, enabled: true, ready: true, audition: false, playing: false }
  for (const live of [true, false]) {
    const sample = { ...input, live }
    expect(previewPlayback(sample).running).toBe(false)
    expect(previewPlayback({ ...sample, audition: true })).toEqual({ running: true, followPlayer: false })
    expect(previewPlayback({ ...sample, playing: true })).toEqual({ running: true, followPlayer: live })
    expect(previewPlayback({ ...sample, ready: false, playing: true }).running).toBe(false)
    expect(previewPlayback({ ...sample, mode: 'manual', enabled: false, playing: true }).running).toBe(false)
    expect(previewPlayback({ ...sample, mode: 'auto', audition: true }).running).toBe(true)
    expect(previewPlayback({ ...sample, mode: 'auto' }).running).toBe(!live)
  }
})

it('歌词视频仅输出五项画面参数，等待探测和临时回退不会更改偏好或覆盖手动切换', () => {
  const draft = { codec: 'vp9', portrait: true, size: 1080, fps: 60, placement: 'center',
    audio: 'file', path: 'private', token: 'secret', start: 15 } as const
  expect(moviePreset(draft, true, undefined).checking).toBe(true)
  const fallback = moviePreset(draft, true, false)
  expect(fallback).toMatchObject({ checking: false, fallback: true, codec: 'qtrle' })
  const saved = moviePreset(draft, false, true).patch
  expect(saved).toEqual({ movieDefaultCodec: 'vp9', movieDefaultPortrait: true, movieDefaultSize: 1080,
    movieDefaultFps: 60, movieDefaultPlacement: 'center' })
  expect(sameMoviePreset(saved, fallback.patch)).toBe(false)
  expect(sameMoviePreset(saved, moviePreset(draft, true, true).patch)).toBe(true)
  expect(moviePreset({ ...draft, codec: 'prores' }, undefined, true).checking).toBe(true)
  expect(moviePreset({ ...draft, codec: 'qtrle' }, true, true).codec).toBe('qtrle')
})

it('各项接受自身默认值并拒绝宽松转换，域外字段交还各自的校验器', () => {
  for (const [key, value] of Object.entries(visualOptions)) {
    expect(validVisualOption(key, value), key).toBe(true)
    for (const bad of [null, undefined, [], {}, NaN, Infinity, -1, 1, String(value) + ' '])
      expect(validVisualOption(key, bad), key).toBe(false)
  }
  expect(validVisualOption('miniVolumeStep', 5)).toBe(true)
  expect(validVisualOption('movieDefaultPortrait', 'false')).toBe(false)
  expect(validVisualOption('tooltipDelay', '420')).toBe(false)
  expect(validVisualOption('islandFocusHideMs', 0)).toBe(true)
})

it('通知时长只调整普通反馈与可操作消息，保留更新和加载的原有生命周期', () => {
  for (const duration of ['standard', 'extended'] as const) {
    const factor = duration === 'standard' ? 1 : 2
    expect(noticeMilliseconds(duration)).toBe(3500 * factor)
    expect(noticeMilliseconds(duration, { kind: 'success' })).toBe(3500 * factor)
    expect(noticeMilliseconds(duration, { kind: 'playback', sourceId: 'QQ' })).toBe(8000 * factor)
    expect(noticeMilliseconds(duration, { kind: 'error', update: true })).toBe(8000 * factor)
    expect(noticeMilliseconds(duration, { kind: 'loading' })).toBe(3500)
    expect(noticeMilliseconds(duration, { kind: 'loading', update: true })).toBeUndefined()
  }
})

it('连续悬停和键盘暂停只扣除已用时间，替换或卸载后迟到的恢复不会重开计时', () => {
  vi.useFakeTimers()
  const dismiss = vi.fn()
  const notice = noticeTimer(8000, dismiss)
  vi.advanceTimersByTime(1350)
  notice.pause(true)
  vi.advanceTimersByTime(7500)
  notice.pause(true)
  notice.pause(false)
  vi.advanceTimersByTime(1650)
  notice.pause(true)
  vi.advanceTimersByTime(3450)
  notice.pause(false)
  vi.advanceTimersByTime(4999)
  expect(dismiss).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(dismiss).toHaveBeenCalledOnce()
  const stale = noticeTimer(3500, dismiss)
  stale.pause(true)
  stale.cancel()
  stale.pause(false)
  vi.advanceTimersByTime(20000)
  expect(dismiss).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})
