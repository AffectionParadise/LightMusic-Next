import { expect, it } from 'vitest'
import { defaults, miniDefaults } from '../../src/shared/model'
import { interfaceLanguage, miniInteraction, miniRows, playbackSurface } from '../../src/shared/windowOptions'
import { artworkDimensions, smtcCommand, systemArtworkURL } from '../../src/shared/mediaSession'
import { restorePreferences, update } from '../../src/main/preferences/preferences'
import { pageReset } from '../../src/shared/settingsDefaults'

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
  expect(playbackSurface('transparent', true, 'linux', 0, false)).toEqual({ status: 'unavailable' })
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
})
