import { afterEach, expect, it, vi } from 'vitest'
import { empty } from '../../src/shared/model'
import { islandSnapshot } from '../../src/shared/island'
import { mediaLyrics } from '../../src/services/lyrics/songLyrics'
import {
  islandMedia,
  position,
  provider,
  timeline,
  type LyricsLookup
} from '../../src/main/windows/islandMedia'
import type { MediaReport, MediaTrack } from '../../src/main/integrations/windowsMedia'

const song: MediaTrack = {
  id: 1,
  revision: 1,
  title: '晚风来信',
  artist: '林屿',
  album: '山海之间',
  position: 12,
  duration: 60,
  rate: 1,
  updated: 1000,
  playing: false,
  toggle: true,
  seek: true,
  previous: false,
  next: true
}
const players = [
  { id: 1, name: 'cloudmusic.exe' },
  { id: 2, name: 'QQMusic.exe' }
]
const base = islandSnapshot(empty())
const lyric = '[00:01]第一句\n[00:12]第二句'
afterEach(() => {
  vi.useRealTimers()
})

function fixture(lookup: LyricsLookup = async () => undefined) {
  vi.useFakeTimers()
  const changed = vi.fn(),
    tick = vi.fn(),
    request = vi.fn(),
    close = vi.fn()
  let publish!: (report?: MediaReport) => void
  const channel = islandMedia(lookup, changed, tick, (receive) => {
    publish = receive
    return { request, close }
  })
  return { channel, publish, changed, tick, request, close, view: () => channel.snapshot(base) }
}

it('uses the provider clock, respects playback speed, pauses, seeks and the last frame', () => {
  const first = timeline({ ...song, playing: true, rate: 1.5 }, 2000)
  expect(position(first, 3000)).toBe(15)
  const paused = timeline(song, 3000, first)
  expect(position(paused, 6000)).toBe(15)
  const resumed = timeline({ ...song, playing: true }, 6000, paused)
  expect(position(resumed, 6500)).toBe(15.5)
  const seek = timeline({ ...song, position: 1, updated: 7000, playing: true }, 7000, resumed)
  expect(position(seek, 8000)).toBe(2)
  expect(position(seek, 90000)).toBe(60)
})

it('never inherits the local FM status when displaying an external player', () => {
  const { channel, publish } = fixture()
  const local = { ...base, liveFm: true }
  expect(channel.snapshot(local).liveFm).toBe(false)
  publish({ players, track: song })
  expect(channel.snapshot(local)).toMatchObject({ liveFm: false, duration: 60, media: { seek: true } })
  expect(local.liveFm).toBe(true)
  channel.close()
})

it('separates Windows player bylines once, preserving band names and the order of search targets', () => {
  const { channel, publish, view, request } = fixture()
  const visit = vi.fn()
  const raw = { ...song, title: '<b>夜航</b> &amp; 归途', album: 'A&#x26;B',
    artist: '林屿\\\\u0026苏禾；AC/DC / Simon &amp; Garfunkel、R&B' }
  publish({ players, track: raw })
  expect(view().track).toMatchObject({
    title: '夜航 & 归途', album: 'A&B', artist: '林屿 / 苏禾 / AC/DC / Simon & Garfunkel / R&B'
  })
  expect(view().track?.by.map(p => p.name)).toEqual(['林屿', '苏禾', 'AC/DC', 'Simon & Garfunkel', 'R&B'])
  channel.visitArtist(-1, visit)
  channel.visitArtist(5, visit)
  expect(request).not.toHaveBeenCalled()
  channel.visitArtist(1, visit)
  expect(visit).not.toHaveBeenCalled()
  const confirm = request.mock.lastCall![0].verified
  confirm()
  confirm()
  expect(visit).toHaveBeenCalledExactlyOnceWith({ name: '苏禾', term: '苏禾', kind: 'artist', source: 'NC' })
  publish({ players, track: { ...raw, artist: '陈一；周二', id: 2, revision: 2 } })
  channel.visitArtist(1, visit)
  request.mock.lastCall![0].verified()
  expect(visit).toHaveBeenLastCalledWith({ name: '周二', term: '周二', kind: 'artist', source: 'QQ' })
  publish({ players: [{ id: 2, name: 'PotPlayerMini64.exe' }], track: { ...raw, id: 2 } })
  channel.visitArtist(2, visit)
  request.mock.lastCall![0].verified()
  expect(visit).toHaveBeenLastCalledWith({ name: 'AC/DC', term: 'AC/DC', kind: 'artist', source: 'ALL' })
  channel.close()
})

it('rejects stale artist clicks during a track change, repeated player selection and shutdown', () => {
  const { channel, publish, request, view } = fixture()
  const open = vi.fn()
  const click = () => {
    channel.visitArtist(1, open)
    return request.mock.lastCall![0].verified
  }
  const duet = { ...song, artist: '甲&乙' }
  publish({ players, track: duet })
  const previous = click()
  const session = channel.session
  publish({ players, track: { ...duet, artist: '甲、丙' } })
  expect(channel.session).not.toBe(session)
  expect(view()).toMatchObject({ time: 0, duration: 0, track: { artist: '甲 / 丙' } })
  previous()
  const beforeSkip = click()
  channel.act('next')
  beforeSkip()
  const beforePin = click()
  channel.select(2)
  channel.select(1)
  publish({ players, track: { ...duet, id: 2 } })
  expect(view().track).toBeUndefined()
  publish({ players, track: duet })
  beforePin()
  const older = click()
  const latest = click()
  older()
  vi.advanceTimersByTime(2001)
  latest()
  const beforeClose = click()
  channel.close()
  beforeClose()
  expect(open).not.toHaveBeenCalled()
})

it('accepts only picker actions from the connecting frame when a player becomes ready', () => {
  const { channel, publish } = fixture()
  publish({ players, track: song })
  const previous = channel.session
  channel.select(2)
  const connecting = channel.session
  publish({ players, track: { ...song, id: 2, revision: 2 } })
  expect(channel.accepts('source', previous)).toBe(false)
  expect(channel.accepts('source', undefined)).toBe(false)
  expect(channel.accepts('source', connecting)).toBe(true)
  expect(channel.accepts('credit', connecting)).toBe(false)
  expect(channel.accepts('next', connecting)).toBe(false)
  expect(channel.accepts('next', channel.session)).toBe(true)
  publish({ players: [] })
  expect(channel.accepts('source', connecting)).toBe(false)
  channel.close()
})

it('pins a player, guards transport capabilities and clears state on disconnect', () => {
  const { channel, publish, view, request, close, tick } = fixture()
  expect(provider('NetEase.CloudMusic_123!App')).toBe('NC')
  expect(provider('Tencent.QQMusic')).toBe('QQ')
  expect(provider('other.exe')).toBe('auto')
  publish({ players, track: song, cover: 'iVBORw0KGgo=' })
  expect(view()).toMatchObject({
    media: { online: false, player: { name: '网易云音乐' } },
    track: { cover: 'data:image/png;base64,iVBORw0KGgo=' }
  })
  const first = channel.session
  expect(first).toBeLessThan(0)
  for (const x of [NaN, -1, Infinity, 61, undefined]) channel.act('seek', x)
  channel.act('previous')
  channel.act('like')
  channel.act('mute')
  channel.select(99)
  expect(request).not.toHaveBeenCalled()
  channel.act('seek', 38)
  expect(request).toHaveBeenCalledWith({ action: 'seek', revision: 1, pin: 0, time: 38 })
  channel.select(2)
  expect(channel.session).not.toBe(first)
  expect(view().track).toBeUndefined()
  publish({ players, track: song })
  expect(view().available).toBe(false)
  publish({
    players,
    track: { ...song, id: 2, playing: true, revision: 2 },
    cover: Buffer.from('<svg/>').toString('base64')
  })
  expect(view().track?.cover).toBeUndefined()
  expect(view().media?.player?.name).toBe('QQ 音乐')
  vi.advanceTimersByTime(220)
  expect(tick).toHaveBeenCalledTimes(2)
  channel.act('next')
  expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'next', revision: 2, pin: 2 }))
  publish({ players: [] })
  expect(view()).toMatchObject({
    track: undefined,
    playing: false,
    available: false,
    media: { pin: 2, status: 'waiting' }
  })
  publish()
  expect(view().media?.status).toBe('unavailable')
  channel.close()
  expect(close).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it('shows a rejected command briefly and cancels its notice when the session changes', () => {
  const { channel, publish, view } = fixture()
  publish({ players, track: song })
  publish({ players, track: song, accepted: false })
  expect(view().media?.status).toBe('rejected')
  publish({ players, track: song })
  expect(view().media?.status).toBe('rejected')
  vi.advanceTimersByTime(2500)
  expect(view().media?.status).toBe('connected')
  publish({ players, track: song, accepted: false })
  publish({ players: [] })
  vi.advanceTimersByTime(2500)
  expect(view().media?.status).toBe('waiting')
  channel.close()
})

it('drops late lyrics, keeps the current artwork across polls and never uses an absent timeline', async () => {
  let finish!: (data: { lyric: string }) => void
  const lookup = vi
    .fn<LyricsLookup>()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    .mockResolvedValue({ lyric, translation: '[00:12]Translation' })
  const { channel, publish, view, changed } = fixture(lookup)
  publish({ players, track: song, cover: 'iVBORw0KGgo=' })
  await vi.advanceTimersByTimeAsync(301)
  expect(lookup).toHaveBeenCalledWith(song, false, 'NC', expect.any(AbortSignal), expect.any(Function))
  changed.mockClear()
  publish({ players, track: song })
  expect(changed).not.toHaveBeenCalled()
  expect(view().track?.cover).toBeTruthy()
  const next = { ...song, title: '下一首', revision: 2, updated: 2000 }
  publish({ players, track: next })
  expect(lookup.mock.calls[0][3].aborted).toBe(true)
  expect(view().track?.cover).toBeUndefined()
  channel.act('online')
  await vi.advanceTimersByTimeAsync(301)
  expect(lookup).toHaveBeenLastCalledWith(next, true, 'NC', expect.any(AbortSignal), expect.any(Function))
  finish({ lyric: '[00:12]旧歌' })
  await vi.advanceTimersByTimeAsync(1)
  expect(view().lines[1]).toMatchObject({ text: '第二句', time: 12, sub: 'Translation' })
  publish({ players, track: { ...next, updated: 0 } })
  expect(view()).toMatchObject({ lines: [], duration: 0, media: { seek: false } })
  channel.close()
})

it('uses the visible credits for timed lyrics without turning paths into lookups', async () => {
  const lookup = vi.fn<LyricsLookup>().mockResolvedValue({ lyric })
  const { channel, publish, view } = fixture(lookup)
  const track = { ...song, title: '夜航 &amp; 归途', artist: '林屿\\u0026苏禾', album: 'A&amp;B' }
  publish({ players, track })
  await vi.advanceTimersByTimeAsync(301)
  expect(lookup).toHaveBeenCalledWith({
    ...track, title: '夜航 & 归途', artist: '林屿 / 苏禾', album: 'A&B'
  }, false, 'NC', expect.any(AbortSignal), expect.any(Function))
  expect(view().lines[1].time).toBe(12)
  channel.act('online')
  for (const artist of ['C:\\Private\\song', '/home/音乐', '..\\music', '林屿\n地址', '\\u002f音乐']) {
    publish({ players, track: { ...song, artist, updated: Date.now() } })
    await vi.advanceTimersByTimeAsync(301)
    expect(view().lines).toEqual([])
  }
  expect(lookup).toHaveBeenCalledOnce()
  channel.close()
})

it('renders PotPlayer and Windows Media Player bitmaps and rejects incomplete or oversized pixels', () => {
  const { channel, publish, view } = fixture()
  const bmp = (header: number) => {
    const offset = header + 14
    const bytes = Buffer.alloc(offset + 4)
    bytes.write('BM')
    bytes.writeUInt32LE(bytes.length - (header === 40 ? 40 : 0), 2)
    bytes.writeUInt32LE(offset, 10)
    bytes.writeUInt32LE(header, 14)
    bytes.writeUInt32LE(1, 18)
    bytes.writeInt32LE(-1, 22)
    bytes.writeUInt16LE(1, 26)
    bytes.writeUInt16LE(32, 28)
    if (header === 124) bytes.writeUInt32LE(3, 30)
    return bytes
  }
  const show = (bytes: Buffer) => {
    publish({ players, track: song, cover: bytes.toString('base64') })
    return view().track?.cover
  }
  for (const header of [40, 124]) {
    const image = bmp(header)
    const cover = show(image)
    image.writeUInt32LE(image.length, 2)
    expect(cover).toBe('data:image/bmp;base64,' + image.toString('base64'))
    expect(show(image.subarray(0, -1))).toBeUndefined()
    for (const [at, value] of [[18, 9000], [22, 0], [10, 14], [30, 4], [2, 1]]) {
      const broken = Buffer.from(image)
      broken.writeUInt32LE(value, at)
      expect(show(broken)).toBeUndefined()
    }
  }
  expect(show(Buffer.from('BM'))).toBeUndefined()
  channel.close()
})

it('keeps a stale paused timestamp out of a new track across reselecting the player', () => {
  const { channel, publish, view } = fixture()
  publish({ players, track: song })
  const next = { ...song, revision: 2, title: '新曲目' }
  publish({ players, track: next })
  channel.select(2)
  publish({ players, track: { ...song, id: 2, revision: 3 } })
  expect(view().time).toBe(12)
  channel.select(1)
  publish({ players, track: { ...next, revision: 4 } })
  expect(view()).toMatchObject({ time: 0, duration: 0, lines: [], media: { seek: false } })
  publish({ players, track: { ...next, revision: 4, updated: Date.now(), position: 0, playing: true } })
  vi.advanceTimersByTime(1100)
  expect(view().time).toBeCloseTo(1.1)
  expect(view().media?.seek).toBe(true)
  publish({ players: [] })
  publish({ players, track: { ...song, revision: 5 } })
  expect(view().time).toBe(12)
  channel.close()
})

it('does not count paused time when the same clock returns via another player', () => {
  const { channel, publish, view } = fixture()
  const first = { ...song, updated: Date.now() }
  const other = { ...first, id: 2, revision: 2, position: 9 }
  publish({ players, track: first })
  channel.act('seek', 34)
  publish({ players, track: first, accepted: true, acceptedSeek: 34 })
  vi.advanceTimersByTime(5000)
  channel.select(2)
  publish({ players, track: other })
  channel.select(1)
  // Some providers update transport state before sending a new timestamp.
  publish({ players, track: { ...first, playing: true, revision: 3 } })
  expect(view().time).toBe(34)
  channel.select(2)
  publish({ players, track: { ...other, revision: 4 } })
  vi.advanceTimersByTime(1500)
  expect(view().time).toBe(9)
  channel.select(1)
  publish({ players, track: { ...first, playing: true, revision: 5 } })
  expect(view().time).toBeCloseTo(35.5)
  publish({ players, track: { ...first, album: '现场版', revision: 6 } })
  expect(view()).toMatchObject({ time: 0, duration: 0, media: { seek: false } })
  channel.close()
})

it('retains an accepted paused seek until an actual position sample replaces it', () => {
  const { channel, publish, view } = fixture()
  publish({ players, track: song })
  channel.act('seek', 54)
  publish({ players, track: song, accepted: true, acceptedSeek: 54 })
  vi.advanceTimersByTime(5000)
  publish({ players, track: song })
  expect(view().time).toBe(54)
  channel.select(2)
  publish({ players, track: { ...song, id: 2, revision: 2 } })
  expect(view().time).toBe(song.position)
  channel.select(1)
  publish({ players, track: { ...song, revision: 3 } })
  expect(view().time).toBe(54)
  publish({ players, track: { ...song, revision: 3, position: 39 } })
  expect(view().time).toBe(39)
  publish({ players, track: { ...song, revision: 3, position: 40, playing: true, updated: Date.now() } })
  vi.advanceTimersByTime(1000)
  expect(view().time).toBe(41)
  channel.close()
})

it('uses only an unambiguous cached local cover and lets Windows artwork take precedence', async () => {
  const signal = new AbortController().signal
  const providers = { search: vi.fn(), lyrics: vi.fn() }
  const localCover = 'light://cover/' + 'a'.repeat(64) + '.png'
  const item = { ...song, id: 't', path: 'track.flac', format: 'flac', cover: localCover }
  const lookup = (library: Record<string, typeof item>) =>
    mediaLyrics({ ...song, album: '' }, library, false, 'auto', signal, providers)
  expect(await lookup({ item })).toMatchObject({ localCover })
  expect(await lookup({ item, other: { ...item, id: 'other', album: '另一版' } })).toBeUndefined()
  expect(await lookup({ item: { ...item, cover: 'https://example.org/cover.png' } })).toBeUndefined()
  expect(providers.search).not.toHaveBeenCalled()
  const { channel, publish, view } = fixture(async () => ({ lyric, localCover }))
  publish({ players, track: song })
  await vi.advanceTimersByTimeAsync(301)
  expect(view().track?.cover).toBe(localCover)
  publish({ players, track: song, cover: '/9j/' })
  expect(view().track?.cover).toBe('data:image/jpeg;base64,/9j/')
  publish({ players, track: { ...song, title: '下一首', revision: 2 } })
  expect(view().track?.cover).toBeUndefined()
  channel.close()
})

it('recalls artwork only for the same recording on the same live player after the clock catches up', () => {
  const { channel, publish, view } = fixture()
  const original = { ...song, album: '' }
  publish({ players, track: original, cover: '/9j/' })
  const next = { ...original, revision: 2, title: '下一首', updated: 2000 }
  publish({ players, track: next })
  expect(view().track?.cover).toBeUndefined()
  const back = { ...original, revision: 3, updated: 2000 }
  publish({ players, track: back })
  expect(view().track?.cover).toBeUndefined()
  publish({ players, track: { ...back, updated: 3000 } })
  expect(view().track?.cover).toBe('data:image/jpeg;base64,/9j/')
  for (const different of [{ id: 2 }, { duration: 61 }, { artist: '其他歌手' }, { album: '现场' }]) {
    publish({ players, track: { ...original, ...different, revision: 4, updated: 4000 } })
    expect(view().track?.cover).toBeUndefined()
    publish({ players, track: { ...original, revision: 5, updated: 5000 } })
    expect(view().track?.cover).toBeTruthy()
  }
  const restored = { ...original, revision: 5, updated: 5000 }
  publish({ players, track: restored })
  expect(view().track?.cover).toBeTruthy()
  publish({ players, track: restored, cover: 'iVBORw0KGgo=' })
  expect(view().track?.cover).toBe('data:image/png;base64,iVBORw0KGgo=')
  publish({ players, track: restored, cover: null })
  publish({ players, track: next })
  publish({ players, track: restored })
  expect(view().track?.cover).toBeUndefined()
  publish({ players, track: restored, cover: '/9j/' })
  publish({ players: [players[1]] })
  publish({ players, track: restored })
  expect(view().track?.cover).toBeUndefined()
  channel.close()
})

it('uses a repeatedly published albumless thumbnail only as a fallback, never as proof of identity', async () => {
  const localCover = 'light://cover/' + 'a'.repeat(64) + '.png'
  const { channel, publish, view } = fixture(async () => ({ lyric, localCover }))
  const first = { ...song, album: '' }
  publish({ players, track: first, cover: '/9j/', fallbackCover: true })
  expect(view().track?.cover).toBe('data:image/jpeg;base64,/9j/')
  await vi.advanceTimersByTimeAsync(301)
  expect(view().track?.cover).toBe(localCover)
  const second = { ...first, title: '第二首', updated: 2000 }
  publish({ players, track: second })
  publish({ players, track: first })
  expect(view().track?.cover).toBeUndefined()
  publish({ players, track: first, cover: 'iVBORw0KGgo=' })
  publish({ players, track: second })
  publish({ players, track: first, cover: '/9j/', fallbackCover: true })
  expect(view().track?.cover).toBe('data:image/png;base64,iVBORw0KGgo=')
  channel.close()
})

it('evicts old Windows pictures and prefers a verified local file over a recalled thumbnail', async () => {
  const localCover = 'light://cover/' + 'b'.repeat(64) + '.jpeg'
  const { channel, publish, view } = fixture(async () => ({ lyric, localCover }))
  for (let i = 0; i < 5; i++) {
    publish({ players, track: { ...song, title: String(i), updated: i + 1 }, cover: '/9j/' })
  }
  publish({ players, track: { ...song, title: '0' } })
  expect(view().track?.cover).toBeUndefined()
  publish({ players, track: { ...song, title: '3', updated: 2000 } })
  expect(view().track?.cover).toBe('data:image/jpeg;base64,/9j/')
  await vi.advanceTimersByTimeAsync(301)
  expect(view().track?.cover).toBe(localCover)
  channel.close()
})

it('shows a local picture before a slow online lookup and ignores obsolete callbacks', async () => {
  const localCover = 'light://cover/' + 'c'.repeat(64) + '.jpeg'
  const item = { ...song, id: 'local', path: 'sample.mp3', format: 'mp3', cover: localCover }
  const providers = { search: vi.fn(async () => []), lyrics: vi.fn() }
  const early = vi.fn()
  const pending = mediaLyrics(song, { item }, true, 'auto', new AbortController().signal, providers, early)
  expect(early).toHaveBeenCalledWith(localCover)
  expect(await pending).toMatchObject({ localCover })

  let notify!: (cover: string) => void
  const { channel, view, publish } = fixture((_song, _online, _preferred, _signal, onCover) => {
    notify = onCover
    return new Promise(() => {})
  })
  publish({ players, track: song })
  channel.act('online')
  await vi.advanceTimersByTimeAsync(301)
  notify(localCover)
  expect(view()).toMatchObject({ track: { cover: localCover }, loadingLyrics: true })
  publish({ players, track: { ...song, title: '第二首', updated: 2000 } })
  notify(localCover)
  expect(view().track?.cover).toBeUndefined()
  channel.close()
})

it('keeps an online timeline on rapid returns while respecting local changes, expiry and opt-out', async () => {
  const lookup = vi.fn<LyricsLookup>(async (_, online) => online ? { lyric, onlineMatch: true } : undefined)
  const { channel, view, publish } = fixture(lookup)
  const next = { ...song, revision: 2, updated: 2000, title: '第二首' }
  publish({ players, track: song })
  channel.act('online')
  await vi.advanceTimersByTimeAsync(301)
  expect(view().lines).toHaveLength(2)
  const back = () => {
    publish({ players, track: next })
    expect(view().lines).toHaveLength(0)
    publish({ players, track: song })
  }
  back()
  expect(view().lines).toHaveLength(2)
  await vi.advanceTimersByTimeAsync(301)
  expect(lookup.mock.lastCall?.[1]).toBe(false)
  expect(view().lines).toHaveLength(2)
  vi.advanceTimersByTime(90001)
  back()
  expect(view().lines).toHaveLength(0)
  await vi.advanceTimersByTimeAsync(301)
  expect(lookup.mock.lastCall?.[1]).toBe(true)
  expect(view().lines).toHaveLength(2)
  channel.act('online')
  expect(view().lines).toHaveLength(0)
  channel.act('online')
  expect(view().lines).toHaveLength(0)
  await vi.advanceTimersByTimeAsync(301)
  lookup.mockResolvedValueOnce({ lyric: '[00:04]本地匹配' })
  back()
  await vi.advanceTimersByTimeAsync(301)
  expect(view().lines.at(-1)).toMatchObject({ text: '本地匹配', time: 4 })
  back()
  expect(view().lines).toHaveLength(0)
  channel.close()
})

it('holds the old timeline across partial song changes and accepts artwork arriving later', () => {
  const { channel, publish, view } = fixture()
  publish({ players, track: song, cover: 'iVBORw0KGgo=' })
  const next = { ...song, revision: 2, title: 'New song' }
  publish({ players, track: next })
  publish({ players, track: next })
  expect(view()).toMatchObject({ time: 0, duration: 0, loadingLyrics: false, track: { cover: undefined } })
  const synced = { ...next, position: 3, updated: 3000 }
  publish({ players, track: synced })
  expect(view()).toMatchObject({ time: 3, duration: 60, loadingLyrics: true })
  const session = channel.session
  publish({ players, track: synced, cover: '/9j/' })
  expect(view().track?.cover).toBe('data:image/jpeg;base64,/9j/')
  publish({ players, track: synced, cover: null })
  expect(view().track?.cover).toBeUndefined()
  expect(channel.session).toBe(session)
  channel.close()
})

it('requires explicit online matching, excludes unsafe queries and checks recording identity', async () => {
  const signal = new AbortController().signal
  const valid = { ...song, id: 't', source: 'NC', format: '', remote: {} }
  const services = {
    search: vi.fn(async () => [{ ...valid, duration: 110 }, valid]),
    lyrics: vi.fn(async () => ({ lyric }))
  }
  const resolve = (title: string, online: boolean) =>
    mediaLyrics({ ...song, title }, {}, online, 'NC', signal, services)
  await resolve(song.title, false)
  await resolve('C:\\Private\\song.mp3', true)
  expect(services.search).not.toHaveBeenCalled()
  expect(await resolve(song.title, true)).toMatchObject({ lyric })
  expect(services.search).toHaveBeenCalledWith('晚风来信 林屿', 'NC', 1, expect.any(AbortSignal))
  expect(services.lyrics).toHaveBeenCalledWith(valid, expect.any(AbortSignal))
})
