import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import {
  duetDelay, duetLines, fitVocalBands, lyricDepths, lyricLoadState, lyricPosition, lyricScrollTarget, lyricTracks, timingMode, vocalWindows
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
const duet = readFileSync('tests/fixtures/lyric-duet.lml', 'utf8')

it('uses timed role labels for display only and preserves each original syllable and entry time', () => {
  const rows = parseLyric(duet)
  const original = structuredClone(rows)
  const view = duetLines(rows)
  expect(view.map(l => [l.singer, l.side])).toEqual([
    ['male', 'start'], ['female', 'end'], ['both', undefined], ['male', 'start']
  ])
  for (const [i, row] of view.entries()) {
    expect(row.words).toBe(rows[i * 2 + 1].words)
    expect(row.time).toBe(rows[i * 2 + 1].time)
  }
  expect(view.map((_, i) => duetDelay(view, i))).toEqual([0, 300, 0, 0])
  expect(rows).toEqual(original)
  const reversed = duetLines(parseLyric(duet.replaceAll(/男|女/g, s => s === '男' ? '女' : '男')))
  expect(reversed[0]).toMatchObject({ side: 'start', singer: 'female' })
  expect(reversed[1]).toMatchObject({ side: 'end', singer: 'male' })
})

it('leaves ambiguous, annotated and multi-voice lyrics intact and does not delay rapid lines', () => {
  for (const change of [
    { text: '白：' }, { sub: 'Narrator' }, { words: [] }, { agent: 'A' }, { side: 'end' as const },
    { backing: [line] }, { endTime: 1.4 }, { after: ['旁白'] }
  ]) {
    const rows = parseLyric(duet)
    rows[0] = { ...rows[0], ...change }
    expect(duetLines(rows)).toBe(rows)
  }
  const one = parseLyric(duet.replaceAll('女', '男'))
  expect(duetLines(one)).toBe(one)
  const view = duetLines(parseLyric(duet))
  view[2].time = 4.2
  expect(duetDelay(view, 1)).toBe(0)
})

it('uses the same timing rules on either side, only for tightly adjacent non-overlapping voices', () => {
  for (const input of [duet, duet.replaceAll(/男|女/g, s => s === '男' ? '女' : '男')]) {
    const rows = duetLines(parseLyric(input))
    expect(duetDelay(rows, -1)).toBe(0)
    rows[1].words = rows[1].words.slice(0, 2)
    expect(duetDelay(rows, 1)).toBe(420)
    rows[2].time = rows[1].time + 1
    expect(duetDelay(rows, 1)).toBe(390)
    rows[0].endTime = rows[1].time + 0.01
    expect(duetDelay(rows, 1)).toBe(0)
    delete rows[0].endTime
    const tail = rows[0].words.at(-1)!
    tail.endTime = rows[1].time - 0.07
    expect(duetDelay(rows, 1)).toBe(390)
    tail.endTime -= 0.001
    expect(duetDelay(rows, 1)).toBe(0)
  }
})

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

it('keeps a timed secondary track in view before expanding to the full lyric', () => {
  const band = (top: number, bottom: number) => ({ top, bottom })
  const voice = { full: band(100, 320), text: band(150, 300), focus: band(210, 250) }
  expect(fitVocalBands(120, [voice])).toEqual({ ...voice.focus, complete: false })
  expect(fitVocalBands(150, [voice])).toEqual({ ...voice.text, complete: false })
  expect(fitVocalBands(220, [voice])).toEqual({ ...voice.full, complete: true })
  const next = { full: band(330, 440), text: band(330, 410), focus: band(330, 365) }
  const together = fitVocalBands(160, [next, voice])
  expect(together).toEqual({ top: 210, bottom: 365, complete: false })
  expect(fitVocalBands(60, [next, voice])).toEqual({ ...next.focus, complete: false })
})

it('uses the whole viewport before dropping translations for animation clearance', () => {
  const full = { top: 125, bottom: 217 }
  const text = { top: 125, bottom: 169 }
  const voice = { full, text, focus: text }
  for (const height of [92, 92.5, 94, 98, 110]) {
    const band = fitVocalBands(height, [voice], 8)
    expect(band).toEqual({ ...full, complete: true })
    const { scroll } = lyricPosition(height, 100, band, band)
    expect(scroll).toBeLessThanOrEqual(full.top)
    expect(scroll + height).toBeGreaterThanOrEqual(full.bottom)
  }
  expect(fitVocalBands(91, [voice], 8)).toEqual({ ...text, complete: false })
})

it('fits distant active words into distinct windows without changing their relative sizes', () => {
  const band = (top: number, height: number) => ({ top, bottom: top + height })
  const voices = [0, 1200, 2000].map((top, i) => ({
    full: band(top, 700), text: band(top + 100, 540), focus: band(top + 410, i ? 62 : 84)
  }))
  expect(vocalWindows(3000, voices, 10)).toBeUndefined()
  expect(vocalWindows(145, voices.slice(1, 2), 10)).toBeUndefined()
  const [solo] = vocalWindows(70, voices.slice(1, 2), 14)!
  expect(solo).toMatchObject({ key: 'focus', scale: 1 })
  expect(solo.top + solo.shift).toBe(0)
  expect(solo.shift + 410 + 62).toBe(70)
  for (const height of [110, 208, 320, 690, 2200]) {
    const plan = vocalWindows(height, voices, 14)!
    let last = 0
    for (const [i, { scale, shift, top, bottom }] of plan.entries()) {
      const { focus, full } = voices[i]
      const a = (focus.top - full.top - 14) * scale + shift
      const b = (focus.bottom - full.top) * scale + shift
      expect(top + full.top).toBeLessThanOrEqual(focus.top - 14)
      expect(full.bottom - bottom).toBeGreaterThanOrEqual(focus.bottom)
      expect(scale).toBe(plan[0].scale)
      expect(scale).toBeGreaterThan(0)
      expect(scale).toBeLessThanOrEqual(1)
      expect(a).toBeGreaterThan(last)
      expect(b).toBeLessThan(height)
      last = b
    }
  }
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
