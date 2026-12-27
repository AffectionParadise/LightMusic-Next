import { expect, it } from 'vitest'
import { defaults, miniDefaults } from '../../src/shared/model'
import {
  interfaceLanguage, materialOverlay, materialTint, materialTransparency,
  miniInteraction, miniRows, playbackSurface
} from '../../src/shared/windowOptions'
import { artworkDimensions, smtcCommand, smtcDisplay, systemArtworkURL } from '../../src/shared/mediaSession'
import { restorePreferences, update } from '../../src/main/preferences/preferences'
import { pageReset } from '../../src/shared/settingsDefaults'
import { stageModels, stageMemoryPeak } from '../../src/shared/stageMeasurement'
import { moveSeat, seatResponse } from '../../src/shared/listening'

it('preserves every stored tint while presenting transparency in tenths of a percent', () => {
  const prefs = structuredClone(defaults)
  restorePreferences(prefs, {})
  expect(materialTransparency(prefs.glassTint)).toBe(87.5)
  for (let tint = 0; tint <= 1000; tint++) {
    expect(materialTint(materialTransparency(tint))).toBe(tint)
  }
  for (const [tint, percent] of [[335, 66.5], [800, 20], [900, 10], [1000, 0], [0, 100]]) {
    restorePreferences(prefs, { glassTint: tint })
    expect(materialTransparency(prefs.glassTint)).toBe(percent)
  }
  expect(materialOverlay(materialTint(100))).toBe(100 / 255 + '%')
  expect(materialOverlay(materialTint(0))).toBe('100%')
  expect(materialOverlay(materialTint(66.5))).toBe('33.5%')
  update(prefs, { glassTint: materialTint(9.9) })
  for (const glassTint of [-1, 1001, 0.1, NaN, Infinity, '800', null]) {
    update(prefs, { glassTint })
    expect(prefs.glassTint).toBe(901)
  }
  expect(pageReset('themes', { prefs, scenes: {} }).patch).toMatchObject({ glassTint: 125 })
})

it('keeps the old language, window and lyric behaviour and rejects invalid saved settings', () => {
  const prefs = structuredClone(defaults)
  restorePreferences(prefs, { language: 'en', miniLyric: true })
  expect(prefs).toMatchObject({ language: 'en', languageSystem: false, miniNext: false, playerMaterial: 'follow',
    systemMediaCover: 'off', nativeSmtc: false, miniClickThrough: false })
  update(prefs, { miniCurrentRow: 'off', miniNextExtra: [], playerMaterial: 'mica', systemMediaCover: '8192' })
  expect(prefs).toMatchObject({ miniCurrentRow: 'text', miniNextExtra: 'off', playerMaterial: 'follow', systemMediaCover: 'off' })
  update(prefs, { miniClickThrough: true, miniSkipTaskbar: true, miniNext: true })
  expect(pageReset('mini', { prefs, scenes: {} }).patch).toEqual({ miniClickThrough: false, miniSkipTaskbar: false, miniNext: false })
  expect(miniInteraction(prefs, false, false)).toEqual({ locked: false, skip: false })
  expect(miniInteraction(prefs, true, false)).toEqual({ locked: true, skip: true })
  expect(miniInteraction(prefs, true, true)).toEqual({ locked: true, skip: false })
})

it('chooses the first supported OS language and supports regional tags', () => {
  expect(interfaceLanguage(['es', 'zh-Hant-HK', 'en'])).toEqual('zh')
  expect(interfaceLanguage(['EN_uk', 'zh'])).toEqual('en')
  expect(interfaceLanguage(['vi'])).toEqual('en')
})

it('distinguishes disabled, suspended and incomplete analysis models before the benchmark', () => {
  const prefs = structuredClone(defaults)
  expect(stageModels({ prefs }).reason).toBe('off')
  Object.assign(prefs, { mixBeatModel: true, mixKeyModel: true })
  expect(stageModels({ prefs, mixFiles: [1, 0, 0, 0] }).reason).toBe('missing')
  expect(stageModels({ prefs, mixFiles: [1, 1, 0, 0] })).toEqual({ models: [false, true, false], reason: 'partial' })
  expect(stageModels({ prefs, mixFiles: [1, 1, 0, 1] }).reason).toBe('ready')
  prefs.mixSuspend = true
  expect(stageModels({ prefs, mixFiles: [1, 1, 0, 1] })).toEqual({ models: [false, false, false], reason: 'paused' })
})

it('uses independent peaks for app and GPU working sets and ignores missing process metrics', () => {
  const sample = (type: string, workingSetSize: number) => ({ type, memory: { workingSetSize } })
  const first = stageMemoryPeak([sample('GPU', 1024), sample('Browser', 4096)])
  expect(first).toEqual({ total: 5, gpu: 1 })
  const second = stageMemoryPeak([sample('GPU', 2048), sample('Browser', NaN)], first)
  expect(second).toEqual({ total: 5, gpu: 2 })
  expect(stageMemoryPeak([], second)).toEqual(second)
  expect(stageMemoryPeak([])).toBeUndefined()
})

it('keeps keyboard moves in the current seat row and supports row and hall boundaries', () => {
  expect(moveSeat(5, 'ArrowLeft')).toBe(5)
  expect(moveSeat(4, 'ArrowRight')).toBe(4)
  expect(moveSeat(7, 'ArrowDown')).toBe(12)
  expect(moveSeat(12, 'ArrowDown')).toBe(12)
  expect(moveSeat(7, 'Home')).toBe(5)
  expect(moveSeat(7, 'End')).toBe(9)
  expect(moveSeat(7, 'Home', true)).toBe(0)
  expect(moveSeat(7, 'End', true)).toBe(14)
  expect(moveSeat(7, 'Escape')).toBeUndefined()
  expect(seatResponse('speakers', 15)).toBeNull()
  expect(seatResponse('headphones', NaN)).toBeNull()
})

it('keeps the scratchpad handle opt-in and resets its position with appearance', () => {
  const prefs = structuredClone(defaults)
  update(prefs, { scratchHandle: 'unknown', scratchPosition: 'top' })
  expect(prefs).toMatchObject({ scratchHandle: 'off', scratchPosition: 50 })
  update(prefs, { scratchHandle: 'slim', scratchPosition: 25 })
  expect(prefs).toMatchObject({ scratchHandle: 'slim', scratchPosition: 25 })
  expect(pageReset('appearance', { prefs, scenes: {} }).patch)
    .toMatchObject({ scratchHandle: 'off', scratchPosition: 50 })
})

it('renders two lyric pairs without leaking a missing secondary or losing the final line', () => {
  const lines = [{ time: 2, text: '雨', sub: 'Rain', words: [] },
    { time: 4, text: '雪', sub: 'Snow', providedRoman: 'yuki', words: [] }]
  const p = { ...miniDefaults, miniNext: true, miniCurrentExtra: 'sub', miniNextExtra: 'roman' }
  expect(miniRows(lines, -1, p)).toEqual([])
  expect(miniRows(lines, 0, p).map(r => r.text)).toEqual(['雨', 'Rain', '雪', 'yuki'])
  expect(miniRows(lines, 1, p).map(r => r.text)).toEqual(['雪', 'Snow'])
  expect(miniRows(lines, 0, { ...p, miniCurrentRow: 'sub' }).map(r => r.text)).toEqual(['Rain', '雪', 'yuki'])
  expect(miniRows(lines, 0, { ...p, miniCurrentExtra: 'roman', miniNext: false }).map(r => r.text)).toEqual(['雨'])
  expect(lines[1]).not.toHaveProperty('roman')
})

it('restores the normal material and reports platform limitations before switching the player surface', () => {
  expect(playbackSurface('acrylic', true, 'win32', 22621, false)).toEqual({ override: 'acrylic' })
  expect(playbackSurface('acrylic', false, 'win32', 22621, false)).toEqual({})
  expect(playbackSurface('acrylic', true, 'win32', 19045, false)).toEqual({ status: 'unavailable' })
  expect(playbackSurface('transparent', true, 'darwin', 0, false)).toEqual({ status: 'restart' })
  expect(playbackSurface('transparent', true, 'win32', 22621, true)).toEqual({ override: 'transparent' })
  expect(playbackSurface('transparent', false, 'win32', 22621, true)).toEqual({})
  expect(playbackSurface('follow', false, 'win32', 22621, true, 'mica')).toEqual({ status: 'restart' })
  expect(playbackSurface('follow', false, 'win32', 22621, true, 'none')).toEqual({})
  expect(playbackSurface('follow', true, 'win32', 22621, false, 'acrylic')).toEqual({})
  expect(playbackSurface('transparent', true, 'linux', 0, false)).toEqual({ status: 'unavailable' })
})

it('hides duplicate secondary text and falls back to an upcoming lyric only for a single automatic pair', () => {
  const lines = [{ time: 1, text: '夜', sub: ' 夜 ', providedRoman: 'yoru', words: [] },
    { time: 2, text: '光', sub: 'light', roman: 'hikari', words: [] }]
  const p = { ...miniDefaults, miniCurrentExtra: 'auto', miniNextExtra: 'auto', translation: true, romaji: true }
  expect(miniRows(lines, 0, p).map(r => r.text)).toEqual(['夜', 'yoru'])
  expect(miniRows(lines, 0, { ...p, romaji: false }).map(r => r.text)).toEqual(['夜', '光'])
  expect(miniRows(lines, 0, { ...p, miniCurrentExtra: 'sub' }).map(r => r.text)).toEqual(['夜'])
  expect(miniRows(lines, 0, { ...p, miniNext: true }).map(r => r.text)).toEqual(['夜', 'yoru', '光', 'light'])
  expect(miniRows(lines, 1, { ...p, miniCurrentRow: 'sub' }).map(r => r.text)).toEqual(['light', 'hikari'])
})

it('caps artwork, preserves aspect ratio and rejects stale or out-of-range media events', () => {
  expect(artworkDimensions(1200, 800, '300')).toEqual({ width: 300, height: 200 })
  expect(artworkDimensions(255, 212, '1024')).toEqual({ width: 255, height: 212 })
  expect(artworkDimensions(100000, 100000, 'original')).toBeUndefined()
  expect(systemArtworkURL('light://art/abc', 'original')).toEqual('light://art/abc?large')
  expect(systemArtworkURL('https://example.com', '512')).toBeUndefined()
  expect(systemArtworkURL('light://cover/abc', 'off')).toBeUndefined()
  expect(smtcCommand('4 Seek 23000000', 4, true, 8)).toEqual({ type: 'seek', session: 4, time: 2.3 })
  expect(smtcCommand('4 Seek 23000000', 4, true, 1)).toBeUndefined()
  expect(smtcCommand('4 Pause', 3, true, 1)).toBeUndefined()
  expect(smtcCommand('4 Play', 4, true, 1)).toBeUndefined()
  expect(smtcCommand('4 Pause', 4, true, 1)).toEqual({ type: 'toggle' })
  expect(smtcCommand('4 Pause 90', 4, true, 1)).toBeUndefined()
  expect(smtcCommand('4 Seek 0', 4, true, 0)).toBeUndefined()
})

it('retains anonymous transport controls without title, artwork or artist in private mode', () => {
  const track = { id: 'a', title: 'Track', artist: 'Artist', album: 'Album', duration: 42, format: 'WAV', cover: 'light://art/abc' }
  expect(smtcDisplay(track, true, '300')).toEqual({ info: { title: 'LightMusic', artist: '', album: '' } })
  expect(smtcDisplay(track, false, '300')?.src).toBe(track.cover)
  expect(smtcDisplay(undefined, true, '300')).toBeUndefined()
})
