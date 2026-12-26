import { beatLevel } from '../../src/folia/playbackClock'
import { expect, it } from 'vitest'
import { foliaContent, foliaPlaceholder, nextFoliaStyle, supportsFolia } from '../../src/shared/folia'
import catalog from '../../src/shared/catalog.json'
import { defaults } from '../../src/shared/model'
import { restorePreferences, update } from '../../src/main/preferences/preferences'

it('keeps shuffle dormant for standard lyrics and reaches every other Folia style without a repeat', () => {
  expect(nextFoliaStyle('normal')).toBe('normal')
  for (const { id } of catalog.styles.slice(1)) {
    const choices = catalog.styles.map((s) => s.id).filter((x) => x !== id && x !== 'normal')
    expect(choices.map((_, i) => nextFoliaStyle(id, () => (i + 0.5) / choices.length))).toEqual(choices)
  }
})

it('keeps all installed effects available independently of lyric timing', () => {
  for (const { id } of catalog.styles) expect(supportsFolia(id)).toBe(id !== 'normal')
  expect(supportsFolia('unregistered')).toBe(false)
})

it('keeps timed rows of a mixed document on stage and offers its untimed text for reading', () => {
  const line = { time: 0, text: '晚风', words: [] }
  expect(foliaContent([line])).toBe('timed')
  expect(foliaContent([])).toBe('empty')
  expect(foliaContent([{ ...line, text: '  ' }])).toBe('empty')
  expect(foliaContent([{ ...line, kind: 'instrumental' }])).toBe('empty')
  expect(foliaContent([{ ...line, time: -1 }])).toBe('reading')
  expect(foliaContent([line, { ...line, before: ['间奏'] }])).toBe('mixed')
  expect(foliaContent([{ ...line, after: ['尾声'] }])).toBe('mixed')
})

it('loops only distinct track metadata, with bounded reveals regardless of track length', () => {
  const { lines, duration } = foliaPlaceholder(' 秋日\n回声 ', '云岸乐队', '山川来信')
  expect(lines.map((line) => line.fullText)).toEqual(['秋日 回声', '云岸乐队', '山川来信'])
  expect(lines.map((line) => line.startTime)).toEqual([0, 8, 16])
  expect(lines.at(-1)?.endTime).toBe(duration)
  for (const { words, fullText, startTime } of lines)
    expect(words).toEqual([{ text: fullText, startTime, endTime: startTime + 2 }])
  expect(foliaPlaceholder('秋日', '', ' 秋日 ').lines).toHaveLength(1)
  expect(foliaPlaceholder().lines[0].fullText).toBe('LightMusic')
  expect(foliaPlaceholder('长'.repeat(200)).lines[0].fullText).toMatch(/^长{35}…$/)
})

it('defaults Folia playback options off and rejects non-boolean preferences', () => {
  const prefs = structuredClone(defaults)
  restorePreferences(prefs, { style: 'tune' })
  expect([prefs.foliaRandom, prefs.foliaAutoHide]).toEqual([false, false])
  expect(prefs.foliaBeatPulse).toBe(false)
  update(prefs, { foliaRandom: 'true', foliaAutoHide: 1, foliaBeatPulse: 'true' })
  expect(prefs.foliaBeatPulse).toBe(false)
  expect([prefs.foliaRandom, prefs.foliaAutoHide]).toEqual([false, false])
  restorePreferences(prefs, { foliaRandom: true, foliaAutoHide: true, foliaBeatPulse: true })
  expect(prefs.foliaBeatPulse).toBe(true)
  expect([prefs.foliaRandom, prefs.foliaAutoHide]).toEqual([true, true])
})

it('recomputes beat level on backward seeks without latching a peak', () => {
  const cursor = { index: -1 }
  const beats = [1, 2, 3, 5, 8]
  expect(beatLevel(beats, 8, cursor)).toBe(180)
  expect(beatLevel(beats, 1.11, cursor)).toBeCloseTo(90)
  expect(beatLevel(beats, 1.23, cursor)).toBe(0)
  expect(beatLevel(beats, 0.8, cursor)).toBe(0)
})
