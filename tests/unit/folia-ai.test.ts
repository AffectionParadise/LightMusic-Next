import { expect, it } from 'vitest'
import { timeline } from '../../src/core/lyrics'
import {
  applyLyricSegments,
  lyricSegmentEntries,
  lyricTextDigest,
  localSegmentParts,
  parseSegmentationJson,
  partsFromCuts,
  segmentCuts
} from '../../src/core/lyricSegmentation'
import { generateFoliaTheme } from '../../src/core/foliaTheme'
import catalog from '../../src/shared/catalog.json'
import { validLyricSegmentStore } from '../../src/shared/lyricSegmentation'
import { commandSchema } from '../../src/main/commands'

it('keeps grapheme clusters intact while validating segmentation', () => {
  const text = '👩‍💻夜色'
  expect(segmentCuts(text, ['👩‍💻', '夜色'])).toEqual([1])
  expect(partsFromCuts(text, [1])).toEqual(['👩‍💻', '夜色'])
  expect(segmentCuts(text, ['👩', '‍💻夜色'])).toBeUndefined()
  expect(parseSegmentationJson('{"lines":[["👩‍💻","夜色"]]}', [text])).toEqual([['👩‍💻', '夜色']])
})

it('rejects missing rows and changed text in imported results', () => {
  expect(() => parseSegmentationJson('{"lines":[]}', ['夜色'])).toThrow()
  expect(() => parseSegmentationJson('{"lines":[["夜色","正好"]]}', ['夜色刚好'])).toThrow()
})

it('uses local word suggestions and applies only a matching stored row', () => {
  const lines = [{
    time: 1,
    text: '夜色刚好',
    words: [
      { text: '夜色', startTime: 1, endTime: 1.4 },
      { text: '刚好', startTime: 1.4, endTime: 2 }
    ]
  }, { time: 3, text: '第二句', words: [] }]
  const entries = lyricSegmentEntries(lines)
  const rows = [{
    startMs: 1000,
    textDigest: lyricTextDigest('夜色刚好'),
    occurrence: entries[0].occurrence,
    voice: 'lead' as const,
    cuts: [2],
    source: 'manual' as const
  }]
  const result = applyLyricSegments(lines, rows)
  const split = applyLyricSegments(lines, [
    { ...rows[0], cuts: [1, 3] },
    { ...rows[0], startMs: 3000, textDigest: lyricTextDigest('第二句'), cuts: [2] }
  ])
  expect(split[0].words).toBe(lines[0].words)
  expect(split[1].words).toEqual([])
  expect(timeline(split, 4).lines[0].wordSegments).toEqual(['夜', '色刚', '好'])
  expect(timeline(split.slice(1), 4).isWordByWord).toBe(false)
  expect(timeline(split, 4).lines[1].words).toEqual(timeline(lines, 4).lines[1].words)
  expect(result[0].words).toEqual([
    { text: '夜色', startTime: 1, endTime: 1.4 },
    { text: '刚好', startTime: 1.4, endTime: 2 }
  ])
  expect(result[1].words).toEqual([])
  expect(localSegmentParts('hello world')).toEqual(['hello', ' ', 'world'])
})

it('creates a bounded local theme draft without an image or remote value', () => {
  const theme = generateFoliaTheme(catalog.themes[0], ' 夜色\n刚好 ', '#d45a66')
  expect(theme.id).toBe('folia-ai-preview')
  expect(theme.zh).toBe('夜色刚好 · Folia')
  expect(theme.image).toBe('')
  expect(theme.background).toMatch(/^#[0-9a-f]{6}$/)
  expect(theme.colors.textPrimary).toMatch(/^#[0-9a-f]{6}$/)
})

it('validates persisted segmentation records and rejects malformed cuts', () => {
  const good = {
    song: [{ startMs: 1000, textDigest: 'deadbeef', occurrence: 0, voice: 'lead', cuts: [1], source: 'manual' }]
  }
  expect(validLyricSegmentStore(good)).toBe(true)
  expect(validLyricSegmentStore({ song: [{ ...good.song[0], cuts: [2, 2] }] })).toBe(false)
  expect(validLyricSegmentStore({ song: [{ ...good.song[0], cuts: [0] }] })).toBe(false)
  expect(commandSchema.safeParse({ type: 'settings', patch: { lyricSegments: good } }).success).toBe(true)
  expect(commandSchema.safeParse({ type: 'settings', patch: { lyricSegments: { song: [{ ...good.song[0], cuts: [0] }] } } }).success).toBe(false)
})

it('validates song theme commands before they reach the main process', () => {
  const command = {
    type: 'saveSongTheme',
    track: 'track-1',
    theme: {
      name: '夜色 · Folia',
      background: '#151a23',
      textPrimary: '#eff4fc',
      accent: '#d45a66',
      lyricHighlight: '#f07a84',
      spectrum: '#d45a66',
      mode: 'DARK'
    }
  }
  expect(commandSchema.parse(command)).toEqual(command)
  expect(commandSchema.safeParse({ ...command, theme: { ...command.theme, background: 'url(x)' } }).success).toBe(false)
})
