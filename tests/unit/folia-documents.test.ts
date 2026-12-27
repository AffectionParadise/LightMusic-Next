import { describe, expect, it } from 'vitest'
import { decodeLyrics } from '../../src/services/lyrics/decodeLyrics'
import { parseLyric, timeline, type Line } from '../../src/core/lyrics'
import { lyricSegmentEntries } from '../../src/core/lyricSegmentation'
import { foliaProject, projectParts } from '../../src/core/foliaProject'
import { Broadcast, lyricSnapshot, stageConfig } from '../../src/main/integrations/stream'
import { empty } from '../../src/shared/model'
import { connectionDefaults, optionsWith, type ConnectionOptions } from '../../src/shared/connections'
import { isLyricFormat, songExtensions } from '../../src/shared/lyricFiles'
import { calibrate, calibrationDraft, calibrationWords, revise, type CalibrationHistory } from '../../src/core/lyricCalibration'
import { serializeFia } from '../../src/core/foliaProject'
import { commandSchema } from '../../src/main/commands'

const note = { text: 'A', startTime: 1.1, endTime: 1.4 }
const syllable = { ...note, endsWithSpace: true, ruby: [{ ...note, text: 'a' }] }
const voice = { text: 'B', startTime: 0.5, endTime: 2.5, words: [], agentId: 'v2' }
const track = { role: 'translation', language: 'zh', text: '甲', syllables: [{ ...note, text: '甲' }] }
const row = {
  fullText: 'A', startTime: 1, endTime: 2, words: [{ ...note, syllables: [syllable] }],
  id: 'p1', agentId: 'v1', alternateTexts: [track], translation: '甲', wordSegments: ['A'],
  backgroundVocals: [voice], songPart: 'Verse', blockIndex: 2
}
const file = {
  format: 'folia-lyricdata', version: 1, offsetMs: 320, source: 'local',
  song: { title: 'Sample', artist: 'Test', album: 'Fixtures', durationMs: 5000 },
  lyrics: { lines: [row], isWordByWord: true, ttml: { timingMode: 'Word', agents: { v1: { id: 'v1', name: 'Lead' } } } }
}
function read(doc: unknown, ext = 'fia') {
  return decodeLyrics(Buffer.from('\uFEFF' + JSON.stringify(doc)), ext)
}
const encoded = (text: string) => Buffer.from(text).toString('base64').replace(/=+$/, '')

it('keeps an external clip start separate from the manual offset and applies each exactly once', async () => {
  const state = empty()
  const broadcast = new Broadcast(() => state, () => connectionDefaults, () => '', () => {})
  const packet = { title: 'Sample', lyricsText: '[00:30]A\n[00:32]B', clipStartMs: 30000,
    durationMs: 15000, positionMs: 1250, offset: 250, paused: true }
  await broadcast.stage.receive('/stage/lyrics', packet)
  const { position, song, offset } = broadcast.current
  expect(position + offset).toBe(31)
  expect(lyricSnapshot(song, offset, connectionDefaults)).toMatchObject({
    clipStartMs: 30000, offset: 250
  })
  await broadcast.stage.receive('/stage/lyrics/clock', { positionMs: 2250 })
  expect(broadcast.current.position + broadcast.current.offset).toBe(32)
  for (const clipStartMs of [-1, Infinity, 604800001, '30'])
    await expect(broadcast.stage.receive('/stage/lyrics', { ...packet, clipStartMs })).rejects.toThrow()
  expect(broadcast.current.position).toBe(32.25)
  await broadcast.stage.receive('/stage/lyrics', { lyricsText: '[00:01]A', paused: true })
  expect(broadcast.current.position).toBe(0)
})

it('keeps independent OBS colors separate from playback and uses only safe current cover samples',()=>{
  const state = empty()
  state.prefs.style='sonnet'
  const song = { title:'Sample',artist:'',album:'',duration:2,lines:[{time:0,text:'A',words:[]}] }
  const options=optionsWith(connectionDefaults,{layout:'folia',obsPalette:'cover',obsAccent:'#123456',obsBackground:'#fedcba'})!
  const effect=(value?:string)=>stageConfig(song,options,state,undefined,undefined,value).effect
  expect(effect('#194874')?.theme).toMatchObject({accentColor:'#194874',backgroundColor:'#fedcba'})
  expect(effect()?.theme.accentColor).toBe('#123456')
  expect(effect('light://art/example')?.theme.accentColor).toBe('#123456')
  state.privateSession=true
  expect(effect('#194874')?.theme.accentColor).toBe('#123456')
  state.privateSession=false
  options.obsPalette='custom'
  expect(effect('#194874')?.theme.accentColor).toBe('#123456')
  expect(optionsWith(options,{obsBackground:'url(a)'})).toBeUndefined()
  expect(optionsWith(options,{obsPalette:'unknown'})).toBeUndefined()
})

it('stacks OBS subtitles and uses the chosen font without publishing imported file IDs', () => {
  const options = optionsWith(connectionDefaults, { secondary: 'both' })!
  const state = empty()
  const song = { title: 'Sample', artist: '', album: '', duration: 3,
    lines: [{ time: 1, text: 'A', words: [], sub: '甲', providedRoman: 'a' }] }
  expect(stageConfig(song, options, state).lines[0].sub).toBe('a\n甲')
  Object.assign(state.prefs, { style: 'sonnet', lyricFont: 'local:Example Font' })
  expect(stageConfig(song, { ...options, layout: 'folia' }, state).effect).toMatchObject({
    lines: [{ translation: '甲', romanization: 'a' }],
    subtitleContentMode: 'both',
    subtitleOverlayLayout: 'romanization+translation|only',
    theme: { fontFamily: 'Example Font', fontWeight: state.prefs.regularLook.weight }
  })
  state.prefs.lyricFont = 'file:' + 'a'.repeat(64)
  const result = stageConfig(song, { ...options, layout: 'folia' }, state)
  expect(result.fontFamilyStack[0]).toBe('Microsoft YaHei')
  expect(JSON.stringify(result)).not.toContain('a'.repeat(64))
})

it('follows all 39 supported Folia subtitle layouts, preserves the provided reading and applies separate faces', () => {
  const state = empty()
  state.prefs.style = 'classic'
  const options = optionsWith(connectionDefaults,{secondary:'stage',layout:'folia'})!
  const song = { title:'demo',artist:'',album:'',duration:5,lines:[
    { text:'First',words:[],time:0,providedRoman:'reading',sub:'translation' },
    { text:'Second',words:[],time:1 },{ text:'Third',words:[],time:2 }
  ] }
  const tails = ['next','translation','romanization']
  const layouts = ['current','translation','romanization'].flatMap(first=>
    [first, ...tails.flatMap(second=>[first+'+'+second,...tails.map(third=>[first,second,third].join('+'))])])
  expect(layouts).toHaveLength(39)
  for(const rows of layouts) for(const upcoming of [true,false]) {
    state.prefs.foliaDisplay={...state.prefs.foliaDisplay,rows,upcoming,fonts:{
      lyricsCustomFontFamily:'Face A',lyricsFontWeight:650,subtitleFontFamily:'Face B',
      subtitleFontInheritsLyrics:false,subtitleFontWeight:430,subtitleFontStyle:'mono'
    }}
    expect(stageConfig(song,options,state).effect).toMatchObject({
      subtitleOverlayLayout:rows+(upcoming?'':'|only'),
      theme:{fontFamily:'Face A',fontWeight:650},subtitleTheme:{fontFamily:'Face B',fontWeight:430,fontStyle:'mono'}
    })
  }
  state.prefs.foliaDisplay.rows='current+next+next'
  const plain = {...options,layout:'pair' as const}
  expect(stageConfig(song,plain,state).lines[0].sub).toBe('First\nSecond\nThird')
  state.prefs.foliaDisplay.rows='romanization+translation'
  expect(stageConfig(song,plain,state).lines[0].sub).toBe('reading\ntranslation')
  expect(stageConfig(song,plain,state).lines[1].sub).toBeUndefined()
  state.prefs.foliaDisplay.upcoming=true
  expect(stageConfig(song,plain,state).lines[1].sub).toBe('Third')
  state.prefs.foliaDisplay.subtitles=false
  expect(stageConfig(song,plain,state).lines[0].sub).toBeUndefined()
})

it('validates editor command scope, sizes and session identity', () => {
  const cmd = { type: 'foliaEdit', action: 'read' }
  expect(commandSchema.safeParse(cmd).success).toBe(true)
  expect(commandSchema.safeParse({ ...cmd, path: 'unexpected.fia' }).success).toBe(false)
  expect(commandSchema.safeParse({ ...cmd, action: 'preview', document: '{}' }).success).toBe(false)
  expect(commandSchema.safeParse({ ...cmd, action: 'write', document: 'x'.repeat(2097153) }).success).toBe(false)
})

it('previews grapheme-safe handles without exporting invented word times or mutating adjacent lines', () => {
  const lines: Line[] = [{ time: 1, endTime: 2, words: [], text: '甲👩‍💻' }, { time: 3, endTime: 4, words: [], text: 'B' }]
  expect(calibrationWords(lines[0], 2).map(w => w.text)).toEqual(['甲', '👩‍💻'])
  const state = { lines, target: { index: 0, word: 1 } }
  const value = calibrationDraft(state, 5)
  expect(() => calibrate(state, { ...value, start: 2100 }, 5)).toThrow()
  const changed = calibrate(state, { ...value, start: 1650 }, 5)
  const result = JSON.parse(serializeFia(changed.lines, 5))
  expect(result.lyrics.lines[0].words[1].startTime).toBe(1.65)
  expect(result.lyrics.lines[1].words).toEqual([])
  expect(changed.lines[1]).toBe(lines[1])
  expect(lines[0].words).toEqual([])
  expect(projectParts(serializeFia(lines, 5), lyricSegmentEntries(lines)).map(p => p.join(''))).toEqual(['甲👩‍💻', 'B'])
})

it('retimes nested clocks, clears only obsolete words and supports undo, redo and a new branch', async () => {
  const lines = (await read(file)).voices!
  const current = { lines, target: { index: 0 } }
  const initial: CalibrationHistory = { past: [], current, future: [] }
  const draft = { ...calibrationDraft(current, 5), start: 2000, end: 3000 }
  const changed = calibrate(current, draft, 5)
  expect(changed.lines[0].words[0].syllables?.[0].ruby?.[0].startTime).toBe(2.1)
  expect(changed.lines[0].subWords?.[0].startTime).toBe(2.1)
  expect(changed.lines[0].backing?.[0].time).toBe(1.5)
  const edit = revise(initial, changed)
  const undone = revise(edit, 'undo')
  expect(undone.current.lines).toEqual(lines)
  expect(revise(undone, 'redo').current).toEqual(changed)
  const next = revise(undone, calibrate(current, { ...draft, text: 'AB', translation: '甲乙' }, 5))
  expect(next.current.lines[0].words).toEqual([])
  expect(next.current.lines[0].subWords).toBeUndefined()
  expect(next.current.lines[0].wordSegments).toBeUndefined()
  expect(next.future).toEqual([])
})

describe('Folia lyric documents', () => {
  it('accepts a first local lyric and preserves the envelope and nested clocks without applying the offset twice', async () => {
    expect(songExtensions).toContain('fia')
    expect(isLyricFormat('fia')).toBe(false)
    const data = await read(file)
    const lines = parseLyric(data.lyric, data.translation, data.roman, data.voices)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({
      time: 1, agent: 'v1', text: 'A', words: row.words, sub: '甲', subWords: track.syllables,
      backing: [{ time: 0.5, endTime: 2.5, text: 'B', agent: 'v2' }]
    })
    const entries = lyricSegmentEntries(lines)
    const project = foliaProject(entries, [['A']], 5)
    expect(JSON.parse(project)).toMatchObject(file)
    expect(projectParts(project, entries)).toEqual([['A']])
    expect((await read(JSON.parse(project), 'json')).voices).toEqual(data.voices)
  })

  it('retains usable lines despite invalid optional fields and legacy single backing voices', async () => {
    const bad = {
      ...row, startTime: 3, endTime: 4, wordSegments: ['wrong'], backgroundVocals: [null],
      backgroundVocal: voice, translation: {}, alternateTexts: [false], renderHints: { wrong: true }
    }
    const data = await read({ ...file, lyrics: { lines: [bad, row] } })
    expect(data.voices?.map(x => x.time)).toEqual([1, 3])
    expect(data.voices?.[1].backing?.[0].text).toBe('B')
    expect(data.voices?.[1].wordSegments).toBeUndefined()
    expect(data.voices?.[1].sub).toBeUndefined()
    expect(data.voices?.[1]).not.toHaveProperty('renderHints')
    await expect(read({ ...file, version: 2 })).rejects.toThrow()
    await expect(read({ ...file, lyrics: { lines: [{ ...row, startTime: 'bad' }] } })).rejects.toThrow()
    await expect(read({ ...file, lyrics: { lines: [{ ...row, words: [null] }] } })).rejects.toThrow()
  })

  it('keeps independent companion timing and backing voices on the stage, OBS and read-only API', () => {
    const line: Line = { text: 'A', time: 1, words: [note], sub: '甲', subWords: track.syllables,
      roman: 'a', romanWords: [{ ...note, text: 'a' }], backing: [
        { time: 0.5, words: [], endTime: 2.5, text: 'B', agent: 'v2', sub: '乙', roman: 'b' }
      ] }
    const song = { title: 'Sample', artist: '', album: '', duration: 5, lines: [line] }
    expect(timeline(song.lines, 5, true, true).lines[0]).toMatchObject({
      backgroundVocals: [{ ...voice, translation: '乙', romanization: 'b' }],
      alternateTexts: [{ role: 'translation', syllables: track.syllables }, { role: 'romanization', syllables: line.romanWords }]
    })
    const state = empty()
    state.prefs.style = 'sonnet'
    const options = { layout: 'folia', secondary: 'translation', translations: true, words: true } as ConnectionOptions
    const effect = stageConfig(song, options, state).effect
    expect(effect?.lines?.[0]).toMatchObject({ backgroundVocals: [{ ...voice, translation: '乙' }], translation: '甲' })
    expect(JSON.stringify(effect?.lines)).not.toContain('romanization')
    const snap = lyricSnapshot(song, 0, options)
    expect(snap?.lines[0]).toMatchObject({ alternateTexts: [{ role: 'translation' }, { role: 'romanization' }] })
    const restricted = JSON.stringify(lyricSnapshot(song, 0, { ...options, translations: false, words: false }))
    expect(restricted).not.toMatch(/甲|乙|syllables|alternateTexts/)
  })
})

it('unpacks four LX tracks and prefers the word clock over repeated outer text', async () => {
  const lrc = encoded('[00:01]AB')
  const timed = encoded('[00:01]<0,250>A<250,300>B')
  const tag = '[awlrc:lrc:' + lrc + ',tlrc:' + encoded('[00:01]<20,400>甲乙') + ',rlrc:' +
    encoded('[00:01]ab') + ',awlrc:' + timed + ']'
  for (const raw of [tag, '[00:01]fallback\n\n[00:01]translation\n' + tag]) {
    const result = await decodeLyrics(Buffer.from(raw), 'lrc')
    const lines = parseLyric(result.lyric, result.translation, result.roman, result.voices)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ text: 'AB', sub: '甲乙', roman: 'ab' })
    expect(lines[0].words[1].startTime).toBeCloseTo(1.25)
    expect(lines[0].subWords?.[0].startTime).toBeCloseTo(1.02)
  }
  const damaged = await decodeLyrics(Buffer.from('[00:01]fallback\n[awlrc:lrc:' + lrc + ',awlrc:%%%]'), 'lrc')
  expect(damaged.lyric).toBe('[00:01]AB')
  const fallback = await decodeLyrics(Buffer.from('[00:01]fallback\n[awlrc:lrc:%%%]'), 'lrc')
  expect(fallback.lyric).toBe('[00:01]fallback')
})

it('follows the player subtitle track, preview switch and manual layout in both OBS renderers', () => {
  const state = empty()
  const options = optionsWith(connectionDefaults, {secondary:'stage',layout:'folia'})!
  const song = {title:'Test',artist:'',album:'',duration:5,lines:[
    {time:0,text:'A',words:[],roman:'read',sub:'meaning'},
    {time:1,text:'B',words:[]}, {time:2,text:'C',words:[]}
  ]}
  Object.assign(state.prefs,{style:'sonnet',translation:true,romaji:true})
  const plain = {...options,layout:'pair' as const}
  const effect = () => stageConfig(song,options,state).effect!
  const lines = () => stageConfig(song,plain,state).lines
  expect(effect().subtitleOverlayLayout).toBe('translation|only')
  expect(effect().lines?.[0].translation).toBe('read\nmeaning')
  expect(lines()[0].sub).toBe('read\nmeaning')
  expect(lines()[1].sub).toBeUndefined()
  state.prefs.foliaDisplay={...state.prefs.foliaDisplay,upcoming:true,content:'romanization'}
  expect(effect().subtitleOverlayLayout).toBe('romanization')
  expect(lines()[1].sub).toBe('C')
  state.prefs.foliaDisplay.rows='translation+next'
  expect(effect().subtitleContentMode).toBe('translation')
  expect(lines()[0].sub).toBe('meaning\nB')
  state.prefs.foliaDisplay.rows='translation+translation'
  expect(lines()[0].sub).toBe('meaning')
})
