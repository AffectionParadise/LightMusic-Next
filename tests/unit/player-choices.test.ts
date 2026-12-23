import { it, expect, vi } from 'vitest'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { empty, type Local } from '../../src/shared/model'
import {
  barActions,
  companionTypes,
  linePattern,
  playerChoices,
  type LookupReport
} from '../../src/shared/playerChoices'
import { pageReset } from '../../src/shared/settingsDefaults'
import { restorePreferences, update } from '../../src/main/preferences/preferences'
import { displayLines } from '../../src/core/lyricDisplay'
import { sidecar } from '../../src/services/lyrics/localLyrics'
import { resolveLyrics } from '../../src/services/lyrics/songLyrics'

it('keeps existing offsets and queue scope, validates permutations and resets only the right page', () => {
  const s = empty()
  restorePreferences(s.prefs, { offset: -1.325 })
  expect(s.prefs).toMatchObject({ ...playerChoices, offset: -1.325 })
  update(s.prefs, {
    barLayout: 'volume,volume',
    barLift: 400,
    lyricPreference: 'x',
    cursorMode: 'x',
    crossLyrics: 'always',
    lyricPattern: '(a+)+'
  })
  expect(s.prefs).toMatchObject(playerChoices)
  const patch = {
    filteredQueue: false,
    lyricPreference: companionTypes.slice().reverse().join(','),
    crossLyrics: 'best',
    preferredLyrics: 'NC',
    lyricPattern: '^Intro|bye$',
    barLayout: ['float', ...barActions].join(','),
    barLift: 29,
    offset: 0.025
  }
  update(s.prefs, patch)
  expect(s.prefs).toMatchObject(patch)
  expect(pageReset('lyrics', s).patch).toMatchObject({ lyricPreference: '', offset: 0, crossLyrics: 'off' })
  expect(pageReset('appearance', s).patch).toMatchObject({ barLift: 0, barLayout: '' })
  expect(pageReset('playback', s).patch).toMatchObject({ filteredQueue: true })
})
it('filters only displayed text and preserves translations, times and original lines', () => {
  const lines = ['作词：名字', '作曲：某人', '第一句', '编曲：歌词里的词', 'Intro', '伴奏', '最后一句'].map(
    (text, i) => ({ text, time: i, words: [], sub: '译' + i })
  )
  const raw = structuredClone(lines)
  const filter = { hideLyricCredits: true, lyricKeywords: '伴奏,无关', lyricPattern: '^Intro' }
  const result = displayLines(lines, filter)
  expect(result.lines.map((l) => l.time)).toEqual([2, 3, 6])
  expect(result.lines[1].sub).toBe('译3')
  expect(lines).toEqual(raw)
  const plain = [{ ...lines[0], time: -1 }]
  expect(displayLines(plain, filter)).toMatchObject({ fallback: true, lines: plain })
  expect(linePattern('a.*')).toBeUndefined()
  expect(linePattern('(?=hello)')).toBeUndefined()
})
it('chooses the requested timed format and falls back on corruption and plain text', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-companions-'))
  try {
    const file = join(dir, 'song.wav')
    await writeFile(join(dir, 'song.lrc'), '[00:02]line')
    await writeFile(join(dir, 'song.qrc'), '[0,400]夢(0,400)')
    const pick = () => sidecar(file, undefined, undefined, companionTypes.join(','))
    expect((await sidecar(file))?.format).toBe('qrc')
    expect((await pick())?.format).toBe('lrc')
    await writeFile(join(dir, 'song.lrc'), 'untimed')
    expect((await pick())?.format).toBe('qrc')
    await writeFile(join(dir, 'song.qrc'), '')
    expect((await pick())?.lyric).toContain('untimed')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
it('restricts cross-catalogue matching to opted-in songs and the same version', async () => {
  const t: Local = {
    source: 'NC',
    id: 'S',
    remote: {},
    title: 'Garden',
    artist: 'Bird',
    duration: 120,
    album: 'Sun',
    format: 'mp3'
  }
  let lyric = '[00:01]original'
  const providers = {
    search: vi.fn(async (q: string, source: string) => [
      { ...t, id: 'x', source, title: source === 'KG' ? 'Garden (Live)' : 'Garden' }
    ]),
    lyrics: vi.fn(async (track: Local) => ({ lyric: track.id === 'S' ? lyric : '[00:01]<1000,500>other' }))
  }
  const report: LookupReport = {}
  const run = (crossLyrics: string, song = t) =>
    resolveLyrics(
      song,
      false,
      new AbortController().signal,
      providers,
      'local',
      { ...playerChoices, crossLyrics, preferredLyrics: 'KG' },
      report
    )
  await run('off')
  await run('missing')
  await run('best', { ...t, restricted: true })
  expect(providers.search).not.toHaveBeenCalled()
  const result = await run('best')
  expect(result?.lyric).toContain('other')
  expect(result?.matchedSource).toBe('QQ')
  expect(result?.translation).toBeUndefined()
  expect(report).toEqual({ NC: 'timed', KG: 'missing', QQ: 'words', KW: 'enough', MG: 'enough' })
  providers.search.mockClear()
  lyric = '[00:01]<1000,230>word'
  expect((await run('best'))?.lyric).toBe(lyric)
  expect(report.KG).toBe('retained')
  expect(providers.search).not.toHaveBeenCalled()
})

it('aborts matching on disable or song change and never dispatches later providers', async () => {
  const t: Local = {
    source: 'NC',
    id: 'a',
    remote: {},
    title: 'First',
    artist: 'Performer',
    album: '',
    duration: 95,
    format: 'mp3'
  }
  const controller = new AbortController()
  const search = vi.fn(async () => {
    controller.abort()
    return []
  })
  const progress = vi.fn()
  const lyrics = vi.fn(async () => undefined)
  await expect(
    resolveLyrics(t, true, controller.signal, { search, lyrics, progress }, 'local', {
      ...playerChoices,
      crossLyrics: 'missing'
    })
  ).rejects.toMatchObject({ name: 'AbortError' })
  expect(progress).toHaveBeenCalledWith({ NC: 'missing', QQ: 'searching' })
  expect(search).toHaveBeenCalledTimes(1)
  expect(lyrics).toHaveBeenCalledTimes(1)
})

it('limits automatic theme storage, accepts only theme identifiers and preserves old bindings on malformed input', () => {
  const s = empty()
  const songThemes = { demo: '#336699', locked: 'light', excluded: '-' }
  update(s.prefs, { songThemes, songThemeMode: 'auto' })
  expect(s.prefs.songThemes).toEqual(songThemes)
  for (const value of [
    { demo: 'file:///tmp/x' },
    { constructor: 'abc' },
    Object.fromEntries(Array.from({ length: 257 }, (_, i) => [i, 'dark']))
  ]) {
    update(s.prefs, { songThemes: value })
    expect(s.prefs.songThemes).toEqual(songThemes)
  }
  expect(pageReset('themes', s).patch).toMatchObject({ songThemes: {}, songThemeMode: 'off' })
})

it('backs off a failed cross-source lookup and reports its actual pause to the user', async () => {
  const t: Local = {
    source: 'NC',
    id: 'a',
    remote: {},
    title: 'First',
    artist: 'Performer',
    album: '',
    duration: 95,
    format: 'mp3'
  }
  const search = vi.fn(async (_: string, id: string) => {
    if (id === 'KG') throw Error('offline')
    return []
  })
  const report: LookupReport = {}
  const run = () =>
    resolveLyrics(
      t,
      true,
      new AbortController().signal,
      { search, lyrics: async () => undefined },
      'local',
      { ...playerChoices, crossLyrics: 'missing', preferredLyrics: 'KG' },
      report
    )
  await run()
  expect(report.KG).toBe('error')
  await run()
  expect(report.KG).toMatchObject({ pausedUntil: expect.any(Number) })
  expect(search.mock.calls.filter(([, id]) => id === 'KG')).toHaveLength(1)
})
