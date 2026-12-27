import { it, expect, vi } from 'vitest'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { empty, type Local } from '../../src/shared/model'
import {
  barActions,
  barExtras,
  barGroups,
  barSuggestion,
  toggleBarSlot,
  validPlayerChoice,
  bindSongTheme,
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

it('keeps track shortcuts separate from playback tools on either side of the hover divider', () => {
  expect(barGroups('')).toEqual({ tools: barActions, shortcuts: [] })
  for (const id of barExtras) {
    const order = ['volume', id, 'speed', 'queue', 'quality', 'covers', 'lyrics']
    for (let i = 0; i <= order.length; i++) {
      const items = order.toSpliced(i, 0, 'float')
      expect(barGroups(items.join(','))).toEqual({
        tools: items.filter(item => item !== id),
        shortcuts: [{ id, hover: i <= 1 }]
      })
    }
  }
  expect(barGroups('queue,like,quality,float,speed,lyrics,volume,sleep,covers')).toEqual({
    tools: ['queue', 'quality', 'float', 'speed', 'lyrics', 'volume', 'covers'],
    shortcuts: [{ id: 'like', hover: false }, { id: 'sleep', hover: true }]
  })
})

it('accepts two distinct optional slots and offers a manual command only once',()=>{
  const counts = new Map<string,number>()
  for(const key of barExtras) expect(validPlayerChoice('barLayout',toggleBarSlot('',key))).toBe(true)
  expect([1,2,3,4,5].map(()=>barSuggestion(counts,'','sleep'))).toEqual([false,false,true,false,false])
  const one = toggleBarSlot('','sleep')
  const two = toggleBarSlot(one,'like')
  expect(validPlayerChoice('barLayout',two)).toBe(true)
  expect(validPlayerChoice('barLayout',one+',sleep')).toBe(false)
  expect(validPlayerChoice('barLayout',two+',mini')).toBe(false)
  expect(toggleBarSlot(two,'mark')).toBe(two)
  expect(toggleBarSlot(two,'like')).toBe(one)
  expect(barSuggestion(counts,two,'sleep')).toBe(false)
  expect(barSuggestion(counts,'','unknown')).toBe(false)
})
it('keeps existing offsets and queue scope, validates permutations and resets only the right page', () => {
  const s = empty()
  restorePreferences(s.prefs, { offset: -1.325 })
  expect(s.prefs).toMatchObject({ ...playerChoices, offset: -1.325 })
  update(s.prefs, {
    barLayout: 'volume,volume',
    barLift: 2049,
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
  expect(result.lines[1].endTime).toBe(4)
  expect(displayLines(lines, {...filter, lyricRulesPaused:true}).lines).toBe(lines)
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
    await writeFile(join(dir,'song.t.vtt'),'WEBVTT\n\n00:00:02.000 --> 00:00:03.000\nWeb subtitle\n')
    await writeFile(join(dir,'song.t.lrc'),'[00:02]LRC translation')
    expect((await sidecar(file,undefined,undefined,'vtt,lrc,ttml,qrc,krc,yrc,srt,ass'))?.translation).toContain('Web subtitle')
    expect((await pick())?.translation).toContain('LRC translation')
    await writeFile(join(dir, 'song.lrc'), 'untimed')
    expect((await pick())?.format).toBe('qrc')
    await writeFile(join(dir, 'song.qrc'), '')
    expect((await pick())?.lyric).toContain('untimed')
    await writeFile(join(dir,'song.lml'),'[00:02]legacy')
    expect((await pick())?.lyric).toContain('legacy')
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
    search: vi.fn(async (_q: string, source: string) => [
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
  await resolveLyrics(t, false, new AbortController().signal, providers, 'local', {
    ...playerChoices,
    crossLyrics: 'best',
    keepWordLyrics: false,
    preferredLyrics: 'KG',
    excludedLyrics: 'QQ'
  }, report)
  expect(providers.search.mock.calls[0][1]).toBe('KG')
  expect(providers.search.mock.calls.map(([, source]) => source)).not.toContain('QQ')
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

it('keeps original lookup independent from secondary provider consent and retries a missing release once', async () => {
  const song: Local = {source:'NC', title:'River', artist:'April', duration:140, album:'Lake', id:'song', remote:{}, format:'mp3'}
  const report: LookupReport = {}
  const providers = {
    search:vi.fn(async (_query:string, source:string)=> ['empty','empty','match','unused'].map(id=>({...song,id,source}))),
    lyrics:vi.fn(async (track:Local)=> track.id==='match'?{lyric:'[00:03]second issue'}:undefined)
  }
  const result = await resolveLyrics(song, false, new AbortController().signal, providers, 'local',
    {...playerChoices, crossLyrics:'missing', excludedLyrics:'MG,KW,KG,NC'},report)
  expect(result?.matchedSource).toBe('QQ')
  expect(providers.search).toHaveBeenCalledTimes(1)
  expect(providers.lyrics.mock.calls.map(([track])=>track.id)).toEqual(['song','empty','match'])
  expect(report).toEqual({NC:'missing', MG:'disabled', KW:'disabled', KG:'disabled', QQ:'timed'})
})
it('rejects invalid secondary provider lists and wall shortcuts, restoring all affected controls', () => {
  const s = empty()
  for(const excludedLyrics of ['UNKNOWN','QQ,QQ',',QQ','QQ,','qq'])
    update(s.prefs,{excludedLyrics,wallAction:'other',wallShortcutKey:'Ctrl+S'})
  expect(s.prefs).toMatchObject(playerChoices)
  update(s.prefs,{excludedLyrics:'KG,MG', lyricRulesPaused:true,wallAction:'search',wallShortcutKey:'F',persistentBack:false})
  expect(pageReset('appearance',s).patch).toMatchObject({wallAction:'commands',wallShortcutKey:'S',persistentBack:true})
  expect(pageReset('lyrics',s).patch).toMatchObject({excludedLyrics:'',lyricRulesPaused:false})
  update(s.prefs,{cardSeconds:60})
  update(s.prefs,{cardSeconds:61})
  expect(s.prefs.cardSeconds).toBe(60)
})
it('evicts only derived colors for manual bindings at capacity',()=>{
  const full = Object.fromEntries(Array.from({length:256},(_,i)=>['k'+i,i===0?'-':'dark']))
  expect(bindSongTheme(full,'new','light')).toBeUndefined()
  expect(bindSongTheme(full,'k5','light')?.k5).toBe('light')
  full.k10='#334455'
  const after=bindSongTheme(full,'new','light')!
  expect(Object.keys(after)).toHaveLength(256)
  expect(after).toMatchObject({new:'light',k0:'-',k5:'dark'})
  expect(after.k10).toBeUndefined()
  expect(full.k10).toBe('#334455')
  expect(bindSongTheme(full,'__proto__','red')).toBeUndefined()
})
