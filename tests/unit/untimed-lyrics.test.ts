import { afterEach, expect, it, vi } from 'vitest'
import { parseLyric, currentLine, timeline } from '../../src/core/lyrics'
import { decodeLyrics, lyricQuality } from '../../src/services/lyrics/localLyrics'
import { sourceLyrics } from '../../src/services/lyrics/sourceLyrics'
import { lyrics } from '../../src/services/online'
import { remoteTrack } from '../../src/services/media/remote'
import { mediaLyrics } from '../../src/services/lyrics/songLyrics'
import { transcript } from '../../src/services/sources/nc/voice'

afterEach(() => vi.unstubAllGlobals())
const decode = (ext: string, text: string) => decodeLyrics(Buffer.from(text), ext)
const plain = '山间有风\n河边有光'
const rows = plain.split('\n')
const b64 = (s: string) => Buffer.from(s).toString('base64')
const song = (src: string) => remoteTrack(src, '123', '歌名', '作者', '专辑', 123)[0]
const signal = new AbortController().signal

it('keeps human-readable lines, removes only metadata and timing notation, and never creates a clock', () => {
  const input = '[ti:歌名]\n[ar:作者]\n[offset:100]\n[Verse]\n[--:--]山间有风\n[00:99.00]河边有光'
  const lines = parseLyric(input)
  expect(lines.map((l) => l.text)).toEqual(['[Verse]', ...rows])
  expect(lines.every((l) => l.time === -1 && !l.words.length)).toBe(true)
  expect(currentLine(lines, 40)).toBe(-1)
  expect(timeline(lines, 123).lines).toEqual([])
  expect(lyricQuality({ lyric: input })).toBe(1)
  expect(parseLyric('尾声[00:99]')[0]).toMatchObject({ time: -1, text: '尾声' })
  expect(lyricQuality({ lyric: '[00:01]\n' + plain })).toBe(1)
  expect(lyricQuality({ lyric: '[ti:歌名]\n[00:00.00]' })).toBe(0)
})
it('recovers explicit LRC clocks without normalising the sung text or colon fractions', async () => {
  const raw = '[version:2]\n[la:zh]\n[ti ：样本]\n[offset ：+100]\n【００：０１，２０】ＡＢ\n［ 00 : 02 . 100 ］星\n[00:03:55]光\n[0:00:04,200]风'
  for (const lyric of [raw, (await decode('lrc', raw)).lyric]) {
    const lines = parseLyric(lyric)
    expect(lines.map((l) => l.text)).toEqual(['ＡＢ', '星', '光', '风'])
    expect(lines.map((l) => Math.round(l.time * 1000))).toEqual([1100, 2000, 3450, 4100])
    expect(lines[0].before).toBeUndefined()
  }
})

it('uses a leading absolute word clock but never invents a time for relative, invalid or section tags', async () => {
  const raw = '<00:01,20>风<00:01.650>铃<00:02.000>'
  for (const lyric of [raw, (await decode('lrc', raw)).lyric]) {
    const [line] = parseLyric(lyric)
    expect(line).toMatchObject({ time: 1.2, text: '风铃' })
    expect(line.words.map(w => [w.text, Math.round(w.startTime * 1000), Math.round(w.endTime * 1000)]))
      .toEqual([['风', 1200, 1650], ['铃', 1650, 2000]])
    expect(lyricQuality({ lyric })).toBe(3)
  }
  for (const text of ['<0,200>风', '[00:90]风', '<00:04>风<00:02>铃', '[Verse]', '[副歌]', '[custom:风]']) {
    expect(parseLyric(text)[0].time).toBe(-1)
  }
})

it('keeps unplaced lyrics separate from real seek points and translation alignment', () => {
  const lines = parseLyric(
    '开头\n[00:01]山间有风\n无时钟\n[00:02]河边有光\n尾声',
    '[00:01]wind\n[00:02]light'
  )
  expect(lines.map((l) => [l.time, l.text, l.sub])).toEqual([
    [1, rows[0], 'wind'],
    [2, rows[1], 'light']
  ])
  expect(lines[0].before).toEqual(['开头'])
  expect(lines[0].after).toEqual(['无时钟'])
  expect(lines[1].after).toEqual(['尾声'])
  expect(currentLine(lines, 2)).toBe(1)
  expect(timeline(lines, 123).lines).toHaveLength(2)
})
it.each([
  ['lrc', plain],
  ['xml', '<song><title>题名</title><lyrics>[V1]\n.C\n 山间有风\n[G]\n 河边有光</lyrics></song>'],
  [
    'xml',
    '<song><lyrics><verse name="v1"><lines>山间<chord name="C"/>有风<br/>河边有光</lines></verse></lyrics></song>'
  ],
  ['xml', '<subtitles><subtitle>山间有风</subtitle><subtitle start="bad">河边有光</subtitle></subtitles>'],
  ['xml', '<transcript><text start="">山间有风</text><text>河边有光</text></transcript>'],
  ['krc', plain],
  ['yrc', plain],
  ['lrcx', plain],
  ['lrc', '[ti:歌名][ar:作者]\n' + plain],
  ['json', JSON.stringify({ yrc: '[1000,500](1000,500,0)', lrc: { lyric: plain } })],
  ['json', JSON.stringify({ lines: [], plain })],
  ['json', JSON.stringify({ plainLyrics: plain, syncedLyrics: '[00:00]' })],
  [
    'json',
    JSON.stringify({
      lyrics: { syncType: 'UNSYNCED', lines: rows.map((words) => ({ words, startTimeMs: '0' })) }
    })
  ],
  ['json', JSON.stringify({ lyrics_body: plain })],
  ['json', JSON.stringify({ message: { body: { lyrics: { lyrics_body: plain } } } })],
  ['json', JSON.stringify({ data: { lrc: { lyric: plain } } })],
  ['qrc', '<LyricInfo><Lyric_1 LyricContent="山间有风&#10;河边有光"/></LyricInfo>'],
  ['ttml', '<tt><body><div><p>山间有风</p><p begin="invalid">河边有光</p></div></body></tt>'],
  ['amll', JSON.stringify(rows.map((word) => ({ words: [{ word }] })))],
  ['json', JSON.stringify({ lines: rows.map((text, i) => ({ text, time: i ? null : 'broken' })) })],
  ['json', JSON.stringify({ lrclist: rows.map((lineLyric) => ({ lineLyric })) })],
  ['srt', '1\nbad --> bad\n山间有风\n\n2\nbad --> bad\n河边有光']
])('reads text in %s when its clock is unusable', async (ext, text) => {
  const result = await decode(ext, text)
  expect(lyricQuality(result)).toBe(1)
  const lines = parseLyric(result.lyric, result.translation, result.roman, result.voices)
  expect(lines.map((l) => [l.time, l.text])).toEqual(rows.map((text) => [-1, text]))
})
it('reads source arrays as text, honoring real timing when a JSON provider offers both tracks', async () => {
  expect((await sourceLyrics(JSON.stringify(rows))).lyric).toBe(plain)
  for (const data of [
    { plainLyrics: plain, syncedLyrics: '[00:01]山间有风' },
    { lyrics_body: plain, subtitle_body: '[00:01]山间有风' },
    { syncType: 'LINE_SYNCED', lines: [{ words: '山间有风', startTimeMs: '1000' }] }
  ])
    expect(parseLyric((await sourceLyrics(JSON.stringify(data))).lyric)[0]).toMatchObject({
      time: 1,
      text: rows[0]
    })
})
it('recognizes NetEase JSON lines with a missing or invalid start', async () => {
  const raw = rows.map((tx, i) => JSON.stringify({ t: i ? -1 : undefined, c: [{ tx }] })).join('\n')
  const result = await sourceLyrics(raw)
  expect(parseLyric(result.lyric).map((l) => [l.time, l.text])).toEqual(rows.map((text) => [-1, text]))
})
it('keeps TTML annotations with their text in reading mode', async () => {
  const r = await decode(
    'ttml',
    '<tt><body><p>风<span role="x-translation">Wind</span></p><p>光</p></body></tt>'
  )
  expect(parseLyric(r.lyric, r.translation, r.roman, r.voices)[0]).toMatchObject({
    time: -1,
    text: '风',
    sub: 'Wind'
  })
})
it('does not promote error bodies, web pages, missing lyrics or bare markers', async () => {
  for (const raw of [
    '[ar:none]',
    '[00:00.00]<0,50>',
    '暂无歌词',
    '<html>Access denied</html>',
    'https://example.org/no.lrc',
    '404 Not Found',
    '\u0000bad'
  ])
    await expect(sourceLyrics(raw)).rejects.toThrow()
})
it('keeps text from a matching programme when sentence timing is missing', async () => {
  expect((await transcript({ duration: 4000, sents: rows.map((name) => ({ name })) }, 4))?.lyric).toBe(
    plain
  )
})
it('allows static lyrics when Windows media has no timed match', async () => {
  const t = song('NC')
  const result = await mediaLyrics(t, {}, true, 'NC', signal, {
    search: async () => [t],
    lyrics: async () => ({ lyric: plain })
  })
  expect(result?.lyric).toBe(plain)
})
it.each(['BI', 'MG', 'QI', 'KW', 'LZ', 'NC', 'QS'])(
  'retains readable %s provider responses without a clock',
  async (src) => {
    const mocks: Record<string, Response[]> = {
      BI: [
        Response.json({ code: 0, data: '' }),
        Response.json({ code: 0, data: { id: 123, lyric: 'https://i0.hdslb.com/bfs/music/demo.lrc' } }),
        new Response(plain)
      ],
      MG: [
        Response.json({ resource: [{ lrcUrl: 'https://music.migu.cn/test.lrc' }] }),
        new Response(plain)
      ],
      QI: [
        Response.json({ errno: 22000, data: [{ songid: 123, tsid: 'T123' }] }),
        Response.json({
          errno: 22000,
          data: [{ TSID: 'T123', lyric: 'https://static-qianqian.taihe.com/song.lrc' }]
        }),
        new Response(plain)
      ],
      KW: [
        new Response('', { status: 404 }),
        Response.json({ data: { lrclist: rows.map((lineLyric) => ({ lineLyric, time: null })) } })
      ],
      LZ: [Response.json({ lines: rows.map((text) => ({ text })) })],
      NC: [Response.json({ lrc: { lyric: plain }, tlyric: { lyric: 'wind\nlight' } })],
      QS: [Response.json({ lyric: { content: plain } })]
    }
    const fetch = vi.fn(async () => mocks[src].shift()!)
    vi.stubGlobal('fetch', fetch)
    const result = await lyrics(song(src), signal)
    expect(result?.lyric).toBe(plain)
    expect(parseLyric(result!.lyric).every((l) => l.time === -1)).toBe(true)
  }
)
it('prefers valid line timing over a plain word format, and keeps plain lyrics when the fallback fails', async () => {
  for (const clock of [true, false]) {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(plain))
    if (clock)
      fetch.mockResolvedValueOnce(
        Response.json({ data: { lrclist: [{ time: '1', lineLyric: '山间有风' }] } })
      )
    else fetch.mockRejectedValueOnce(Error('timeout'))
    vi.stubGlobal('fetch', fetch)
    expect((await lyrics(song('KW'), signal))?.lyric).toBe(clock ? '[00:01.000]山间有风' : plain)
  }
})
it('uses QQ plain text and companion tracks without fabricating timestamps', async () => {
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(Error('no timed file'))
    .mockResolvedValueOnce(
      Response.json({
        code: 0,
        req: { code: 0, data: { lyric: b64(plain), trans: b64('wind\nlight'), roma: b64('feng\nguang') } }
      })
    )
  vi.stubGlobal('fetch', fetch)
  expect(await lyrics(song('QQ'))).toMatchObject({
    lyric: plain,
    translation: 'wind\nlight',
    roman: 'feng\nguang'
  })
})
it('keeps a valid first result when an optional second lyric request fails, preferring real times if available', async () => {
  const t = song('KG')
  t.remote!.hash = 'a'.repeat(32)
  for (const timed of [true, false]) {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ candidates: [{ id: 1, accesskey: 'key' }] }))
      .mockResolvedValueOnce(Response.json({ content: b64(plain) }))
    if (timed) fetch.mockResolvedValueOnce(Response.json({ content: b64('[00:01]山间有风') }))
    else fetch.mockRejectedValueOnce(Error('unavailable'))
    vi.stubGlobal('fetch', fetch)
    expect((await lyrics(t))?.lyric).toBe(timed ? '[00:01]山间有风' : plain)
  }
})
