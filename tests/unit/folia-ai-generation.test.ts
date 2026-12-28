import { readableSongTheme } from '../../src/shared/foliaColors'
import { expect, it, vi } from 'vitest'
import { empty } from '../../src/shared/model'
import { autoSegmentable, instrumentalThemeTitle, segmentBatches } from '../../src/core/foliaAiInput'
import { lyricSegmentEntries, segmentationRows } from '../../src/core/lyricSegmentation'
import { generateFoliaTheme } from '../../src/core/foliaTheme'
import { configureFoliaAi } from '../../src/main/integrations/foliaAi'
import { generateFoliaDraft, saveSegments } from '../../src/main/integrations/foliaAiGeneration'
import catalog from '../../src/shared/catalog.json'

const command = { type: 'foliaAiGenerate', task: 'segmentation', track: 'a', session: 8 } as const
function fixture(count = 3) {
  const s = empty()
  const endpoint = 'https://example.com'
  const model = 'demo'
  s.queue = [{ key: 'playing', id: 'a' }]
  s.current = 'playing'
  s.tracks.a = { id: 'a', title: '测试', artist: '', album: '', duration: 300, format: 'wav' }
  s.playing = true
  s.session = command.session
  s.lines = Array.from({ length: count }, (_, time) => ({ time, text: '示例 ' + time, words: [] }))
  Object.assign(s.prefs, {
    style: 'sonnet',
    foliaAiEnabled: true,
    foliaAiModel: model,
    foliaAiEndpoint: endpoint,
    foliaAiAutoTheme: true,
    foliaAiAutoSegmentation: true,
    lyricSegments: {},
    songThemes: {}
  })
  configureFoliaAi(
    { endpoint, model, enabled: true, dailyLimit: 8, autoTheme: true, autoSegmentation: true },
    'sample'
  )
  return s
}

it('validates all batches including the last row and refuses oversized input before sending', async () => {
  const s = fixture(202)
  const request = vi.fn(async (_task: string, input: { lines?: string[] }) =>
    JSON.stringify({ lines: input.lines!.map((text) => [text]) })
  )
  const reply = await generateFoliaDraft(s, command, request)
  expect(request.mock.calls.map((args) => args[1].lines!.length)).toEqual([100, 100, 2])
  expect(reply.lines?.at(-1)).toEqual(['示例 201'])
  expect(s.prefs.lyricSegments).toEqual({})
  s.lines[201].text = '长'.repeat(6000)
  expect(segmentBatches(lyricSegmentEntries(s.lines))).toEqual([])
  await expect(generateFoliaDraft(s, command, request)).rejects.toMatchObject({ code: 'tooLarge' })
  expect(request).toHaveBeenCalledTimes(3)
})

it('filters the same lyrics as the editor and never commits partial output', async () => {
  const s = fixture(102)
  s.prefs.hideLyricCredits = true
  s.lines[0].text = '作词：样本'
  const request = vi.fn(async (_task: string, input: { lines?: string[] }) =>
    JSON.stringify({ lines: input.lines!.length === 1 ? [] : input.lines!.map((text) => [text]) })
  )
  await expect(generateFoliaDraft(s, command, request)).rejects.toMatchObject({ code: 'invalidShape' })
  expect(request.mock.calls[0][1].lines?.[0]).toBe('示例 1')
  expect(s.prefs.lyricSegments).toEqual({})
})

it('discards responses after replay, lyric changes and private mode and stops later batches', async () => {
  for (const mode of ['session', 'lyrics', 'private']) {
    const s = fixture(101)
    const request = vi.fn(async () => {
      if (mode === 'session') s.session++
      if (mode === 'lyrics') s.lines[1].text = '替换'
      if (mode === 'private') s.privateSession = true
      return '{}'
    })
    await expect(generateFoliaDraft(s, command, request)).rejects.toMatchObject({
      code: expect.stringMatching(/stale|unavailable/)
    })
    expect(request).toHaveBeenCalledTimes(1)
  }
})

it('honors playback, word-based layouts, existing edits and once per session automatic tasks', async () => {
  const s = fixture()
  const auto = { ...command, auto: true }
  const request = vi.fn(async () => JSON.stringify({ lines: s.lines.map((line) => [line.text]) }))
  s.playing = false
  await expect(generateFoliaDraft(s, auto, request)).rejects.toMatchObject({ code: 'unavailable' })
  s.playing = true
  s.prefs.style = 'tune'
  await expect(generateFoliaDraft(s, auto, request)).rejects.toMatchObject({ code: 'unavailable' })
  s.prefs.style = 'sonnet'
  const rows = segmentationRows(
    lyricSegmentEntries(s.lines),
    s.lines.map((line) => ['示例', line.text.slice(2)]),
    'manual'
  )!
  saveSegments(s, 'a', s.session, rows)
  await expect(generateFoliaDraft(s, auto, request)).rejects.toMatchObject({ code: 'unavailable' })
  saveSegments(s, 'a', s.session, [])
  await generateFoliaDraft(s, auto, request)
  expect(s.prefs.lyricSegments.a[1].source).toBe('accepted-ai')
  saveSegments(s, 'a', s.session, [])
  await expect(generateFoliaDraft(s, auto, request)).rejects.toMatchObject({ code: 'busy' })
  expect(request).toHaveBeenCalledTimes(1)
  expect(autoSegmentable('sonnet', ['作词：甲', '作曲：乙', 'Hello'])).toBe(false)
  expect(autoSegmentable('tempera', ['ひとつ', 'ふたつ'])).toBe(true)
})

it('whitelists theme fields and rejects unreadable automatic colors', async () => {
  const s = fixture()
  const theme = {
    name: '样本',
    background: '#111111',
    textPrimary: '#111111',
    accent: '#661122',
    lyricHighlight: '#777777',
    spectrum: '#999999',
    mode: 'DARK'
  }
  const request = async () => JSON.stringify({ ...theme, image: 'unsafe', secret: 'test' })
  const cmd = { ...command, task: 'theme' } as const
  expect((await generateFoliaDraft(s, cmd, request)).theme).toEqual(theme)
  await expect(generateFoliaDraft(s, { ...cmd, auto: true }, request)).rejects.toMatchObject({
    code: 'contrast'
  })
  for (const accent of ['#ffffff', '#000000', '#eeeeee', '#171717', '#dd5522']) {
    const draft = generateFoliaTheme(catalog.themes[0], '样本', accent)
    expect(
      readableSongTheme({
        background: draft.background,
        textPrimary: draft.colors.textPrimary,
        lyricHighlight: draft.colors.lyricHighlight!
      })
    ).toBe(true)
  }
})

it('offers validated same-index lines for manual review and stops later requests', async () => {
  const s = fixture(105)
  const request = vi.fn(async (_task: string, input: { lines?: string[] }) =>
    JSON.stringify({ lines: input.lines!.map((text, i) => i === 0 ? ['wrong'] : [text]) }))
  const reply = await generateFoliaDraft(s, command, request)
  expect(reply.partial?.length).toBe(105)
  expect(reply.partial?.[0]).toBeNull()
  expect(reply.partial?.[1]).toEqual([s.lines[1].text])
  expect(reply.partial?.[101]).toBeNull()
  expect(request).toHaveBeenCalledTimes(1)
  expect(s.prefs.lyricSegments).toEqual({})
})

let instrumentalSession = 100
const themeCommand = (session: number) => ({ ...command, session, task: 'theme', auto: true } as const)
function instrumental() {
  const s = fixture(0)
  s.session = ++instrumentalSession
  s.loadingLyrics = false
  s.prefs.foliaAiDailyLimit = 8
  Object.assign(s.tracks.a, { genre: 'Instrumental', title: '测试曲', tagTitle: '测试曲',
    filename: 'private.wav', artist: 'private artist', album: 'private album' })
  return s
}
const colors = JSON.stringify({
  name: 'Test', background: '#111111', textPrimary: '#eeeeee', accent: '#dd5522',
  lyricHighlight: '#eeeeee', spectrum: '#999999', mode: 'DARK'
})

it('sends only the instrumental title once and never submits segmentation', async () => {
  const s = instrumental()
  const request = vi.fn(async (_task: string, _input: { title?: string }) => colors)
  await expect(generateFoliaDraft(s, { ...command, session: s.session, auto: true }, request)).rejects.toMatchObject({ code: 'unavailable' })
  expect(request).not.toHaveBeenCalled()
  expect((await generateFoliaDraft(s, themeCommand(s.session), request)).theme?.name).toBe('Test')
  expect(request.mock.calls[0].slice(0, 2)).toEqual(['theme', { title: '测试曲' }])
  await expect(generateFoliaDraft(s, themeCommand(s.session), request)).rejects.toMatchObject({ code: 'busy' })
  expect(request).toHaveBeenCalledTimes(1)
})

it('rejects missing lyrics, interval cues, file names and private or disabled automatic requests', async () => {
  const request = vi.fn(async () => colors)
  const changes: ((s: ReturnType<typeof instrumental>) => void)[] = [
    s => { s.tracks.a.genre = undefined; s.tracks.a.title = '纯音乐' },
    s => { s.tracks.a.genre = 'Instrumental break' },
    s => { s.tracks.a.tagTitle = '' },
    s => { s.tracks.a.title = 'File C:/sample' },
    s => { s.tracks.a.title = '   ' },
    s => { s.loadingLyrics = true },
    s => { s.loadingLyrics = undefined },
    s => { s.lyricGraphic = 1 },
    s => { s.lines = [{ time: 12, text: '···', words: [], kind: 'instrumental' }] },
    s => { s.lines = [{ time: -1, text: 'reading', words: [] }] },
    s => { s.privateTrack = true },
    s => { s.privateSession = true },
    s => { s.prefs.historyPrivate = true },
    s => { s.prefs.foliaAiEnabled = false },
    s => { s.prefs.foliaAiAutoTheme = false },
    s => { s.prefs.foliaAiDailyLimit = 0 },
    s => { s.prefs.songThemes.a = JSON.parse(colors) },
    s => { s.playing = false }
  ]
  for (const change of changes) {
    const s = instrumental()
    change(s)
    await expect(generateFoliaDraft(s, themeCommand(s.session), request)).rejects.toBeDefined()
  }
  expect(request).not.toHaveBeenCalled()
})

it('rechecks the whole-song marker and incoming lines after the request', async () => {
  for (const genre of ['纯音乐', '純音樂', 'instrumental']) {
    const s = instrumental()
    s.tracks.a.genre = genre
    expect(instrumentalThemeTitle(s.tracks.a, s)).toBe('测试曲')
    const request = vi.fn(async () => {
      if (genre === '纯音乐') s.tracks.a.genre = 'Other'
      else if (genre === '純音樂') s.lines = [{ time: -1, text: 'text', words: [] }]
      else s.privateSession = true
      return colors
    })
    await expect(generateFoliaDraft(s, themeCommand(s.session), request)).rejects.toMatchObject({ code: 'unavailable' })
    expect(request).toHaveBeenCalledTimes(1)
    expect(s.prefs.songThemes).toEqual({})
  }
})
