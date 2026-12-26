import { expect, it } from 'vitest'
import {
  lyricDepths, lyricLoadState, lyricPosition, lyricScrollTarget, lyricTracks, timingMode
} from '../../src/core/lyricReading'
import { parseLyric, type Line } from '../../src/core/lyrics'
import { commandSchema } from '../../src/main/commands'
import { restorePreferences, update } from '../../src/main/preferences/preferences'
import { empty } from '../../src/shared/model'
import { pageReset } from '../../src/shared/settingsDefaults'

const line: Line = { time: 1, text: '云', words: [] }
const translated = { ...line, sub: 'cloud', roman: 'yun' }
const wait = { ...line, kind: 'instrumental' as const }
const defaults = { ...empty().prefs, translation: true, romaji: true }

it('uses only explicit source outcomes when explaining an empty reader', () => {
  const paused = { lyricLookup: { source: { pausedUntil: 1000 } } }
  expect(lyricLoadState({ loadingLyrics: true, lyricLookup: { source: 'timeout' } })).toBe('loading')
  expect(lyricLoadState({ lyricLookup: { a: 'timeout', b: 'missing' } })).toBe('failed')
  expect(lyricLoadState({ lyricLookup: { a: 'error' } })).toBe('failed')
  expect(lyricLoadState(paused, 999)).toBe('paused')
  expect(lyricLoadState(paused, 1000)).toBe('empty')
  expect(lyricLoadState({})).toBe('empty')
})

it('accepts only boolean reading preferences, persists them and restores the original layout', () => {
  const s = empty()
  restorePreferences(s.prefs, { romaji: true })
  const off = { lyricReadingFirst: false, lyricHideOriginal: false }
  expect(s.prefs).toMatchObject(off)
  const patch = { lyricReadingFirst: true, lyricHideOriginal: true }
  expect(commandSchema.parse({ type: 'settings', patch })).toMatchObject({ patch })
  for (const field of Object.keys(patch)) {
    const invalid = { [field]: 1 }
    expect(commandSchema.safeParse({ type: 'settings', patch: invalid }).success).toBe(false)
    update(s.prefs, invalid)
    expect(s.prefs).toMatchObject(off)
  }
  update(s.prefs, patch)
  const fresh = empty()
  restorePreferences(fresh.prefs, JSON.parse(JSON.stringify(s.prefs)))
  expect(fresh.prefs).toMatchObject(patch)
  expect(pageReset('lyrics', fresh).patch).toMatchObject(off)
})

it('chooses tracks independently per voice and never removes the only useful text', () => {
  const first = { ...defaults, lyricReadingFirst: true }
  const hide = { ...first, lyricHideOriginal: true }
  expect(lyricTracks(translated, defaults)).toEqual(['text', 'roman', 'sub'])
  expect(lyricTracks(translated, first)).toEqual(['roman', 'text', 'sub'])
  expect(lyricTracks(translated, hide)).toEqual(['roman', 'sub'])
  expect(lyricTracks(translated, { ...hide, romaji: false })).toEqual(['sub'])
  expect(lyricTracks({ ...line, sub: '  ' }, hide)).toEqual(['text'])
  expect(lyricTracks(wait, hide)).toEqual(['text'])
})

it('reports timing of the displayed primary track, without borrowing timing from another track', () => {
  const p = { ...defaults, simulateLyrics: true, wordByWord: true }
  const timed = { ...translated, words: [{ text: '云', startTime: 1, endTime: 2 }] }
  expect(timingMode(timed, p)).toBe('words')
  expect(timingMode(timed, { ...p, wordByWord: false })).toBe('wordsOff')
  expect(timingMode(timed, { ...p, lyricReadingFirst: true })).toBe('line')
  expect(timingMode(line, p)).toBe('simulated')
  expect(timingMode(line, { ...p, simulateLyrics: false })).toBe('line')
  expect(timingMode({ ...line, time: -1 }, p)).toBe('plain')
  expect(timingMode(wait, p)).toBe('wait')
})

it('counts readable neighbours from both singers without counting hidden rests', () => {
  const rows = [line, wait, line, line, wait, line, line, line, line]
  expect([...lyricDepths(rows, new Set([2, 3]))]).toEqual([1, 1, 0, 0, 1, 1, 2, 3, 4])
})

it('uses one scroll destination for a brief timed singer tag and the following phrase', () => {
  for (const ms of [20, 50, 70]) {
    const next = (1.93 + ms / 1000).toFixed(3)
    const lines = parseLyric(
      `[00:01.930]<0,10>合<10,${ms - 10}>：\n[00:0${next}]<0,300>轻<300,600>风`
    )
    const original = structuredClone(lines)
    expect(lyricScrollTarget(lines, 0, 0)).toBe(1)
    expect(lyricScrollTarget(lines, 1, 1)).toBe(1)
    expect(lines).toEqual(original)
    expect(Math.round(lines[1].words[0].startTime * 1000)).toBe(1930 + ms)
  }
})

it('keeps real syllables, overlapping parts, gaps and untimed cues on their own rows', () => {
  const [tag, phrase] = parseLyric('[00:01]<0,20>男：\n[00:01.020]<0,350>风')
  expect(lyricScrollTarget([tag, phrase], -1, -1)).toBe(-1)
  expect(lyricScrollTarget([tag, phrase], 0, 1)).toBe(0)
  expect(lyricScrollTarget([tag, phrase, phrase], 0, 0)).toBe(0)
  for (const change of [
    { text: '啊！' }, { text: '前言：' }, { endTime: 1.2 }, { agent: 'A' }, { words: [] },
    { words: [{ text: '男：', startTime: 1, endTime: 1.5 }] }
  ]) expect(lyricScrollTarget([{ ...tag, ...change }, phrase], 0, 0)).toBe(0)
  for (const change of [
    { time: 1 }, { time: 1.071 }, { words: [] }, { backing: [line] }, { text: '女：' }
  ]) expect(lyricScrollTarget([tag, { ...phrase, ...change }], 0, 0)).toBe(0)
})

it('keeps both lead bands inside the mask or gives the entering voice priority when impossible', () => {
  const lead = { top: 1200, bottom: 1282 }
  for (const h of [300, 376, 520, 649]) {
    for (const span of [150, 300, 376, 420]) {
      const next = { top: lead.top + span - 82, bottom: lead.top + span }
      for (const preferred of [0, 940, 1000, 1900]) {
        const { scroll, fade } = lyricPosition(h, preferred, lead, next)
        expect(next.bottom - scroll).toBeLessThanOrEqual(h - fade)
        expect((span <= h ? lead.top : next.top) - scroll).toBeGreaterThanOrEqual(fade)
      }
    }
  }
})
