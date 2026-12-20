import { describe, expect, it } from 'vitest'
import { deflateSync } from 'node:zlib'
import { entries, Order } from '../../src/core/queue'
import { currentLine, parseLyric, timeline } from '../../src/core/lyrics'
import { decode, backup } from '../../src/core/legacy'
import { update } from '../../src/main/preferences/preferences'
import { empty } from '../../src/shared/model'
import { decodeSongs } from '../../src/services/online'
import catalog from '../../src/shared/catalog.json'
describe('queue', () => {
  const q = entries(['a', 'b', 'b', 'c']),
    a = q[0].key,
    z = q[3].key
  it('respects automatic vs manual boundaries', () => {
    const o = new Order()
    expect(o.peek(q, z, 102, 1, true)).toBeUndefined()
    expect(o.peek(q, z, 102)).toBe(a)
    expect(o.peek(q, a, 100, 1, true)).toBeUndefined()
    expect(o.peek(q, a, 101, 1, true)).toBe(a)
    expect(o.peek(q, z, 103, 1, true)).toBe(a)
  })
  it('reserves shuffle candidates and follows history after reordering', () => {
    let key = a
    const o = new Order(() => 0.34),
      seen = [a]
    for (let i = 1; i < 40; i++) {
      const to = o.peek(q, key, 104)!
      expect(o.peek([...q].reverse(), key, 104)).toBe(to)
      expect(key).not.toBe(to)
      o.accept(to, 1, q.length)
      expect(o.peek(q, to, 104, -1)).toBe(key)
      seen.push((key = to))
    }
    for (let i = 0; i < 40; i += 4) expect(new Set(seen.slice(i, i + 4)).size).toBe(4)
  })
  it('prioritizes explicit insertion', () => {
    const o = new Order()
    o.reset(a, [z])
    expect(o.peek(q, a, 104)).toBe(z)
  })
})
it('matches duplicate timestamps and converts relative milliseconds', () => {
  const l = parseLyric('[offset:100]\n[00:01][00:02]one\n[00:02]<100,230>你<330,20>好')
  expect(currentLine(l, 1.9)).toBe(2)
  expect(l[2].text).toBe('你好')
  expect(timeline(l, 4).lines[2].words[0]).toMatchObject({ startTime: 2, endTime: 2.23, text: '你' })
  expect(currentLine(l, 0.1)).toBe(-1)
  expect(currentLine(parseLyric('hello'), 10)).toBe(-1)
})
it('aligns translations', () => expect(parseLyric('[00:01]hi', '[00:01]你好')[0].sub).toBe('你好'))
it('keeps old resource identifiers and duplicate tracks on round trip', () => {
  const path = process.platform === 'win32' ? 'E:\\测试 a.wav' : '/tmp/测试 a.wav'
  const track = { id: '123456789123456789', source: 0, name: 'hello' }
  const raw = JSON.stringify({
    localPlaylists: [
      {
        localPlaylistName: '曲库',
        localPlaylistIsDefault: true,
        localPlaylistMusicList: [path, track, JSON.stringify(track), null]
      }
    ],
    playQueue: [path],
    currSong: 0,
    volume: 42
  }).replace('"123456789123456789"', '123456789123456789')
  const data = decode(deflateSync(raw), true)
  expect(data.lists[0].ids).toHaveLength(3)
  expect(data.skipped).toBe(1)
  expect(data.prefs.volume).toBe(0.42)
  expect(data.current).toBe(data.queue[0].key)
  expect(decode(Buffer.from(backup(data.lists, data.tracks)), false).lists).toEqual(data.lists)
  expect(Object.values(data.tracks).find((x) => x.remote)?.remote?.id).toBe(track.id)
})
it('rejects broken imports', () => {
  expect(() => decode(Buffer.from('{}'), false)).toThrow()
  expect(() => decode(Buffer.from('bad'), true)).toThrow()
})
it('checks preferences at the boundary', () => {
  const p = empty().prefs
  update(p, { mode: 0, volume: 3, style: 'missing', speed: 1.25 })
  expect(p).toMatchObject({ mode: 103, volume: 0.55, style: 'normal', speed: 1.25 })
})
it('retains names and unique IDs for packaged themes and animations', () => {
  expect(new Set(catalog.styles.map((x) => x.id)).size).toBe(59)
  expect(catalog.styles).toContainEqual({ id: 'lyricify', zh: 'Lyricify 律动', en: 'Lyricify Motion' })
  expect(catalog.styles).toContainEqual({ id: 'tune', zh: '调谐', en: 'Tune' })
  expect(catalog.styles.every((x) => x.zh && x.en)).toBe(true)
  expect(catalog.themes).toHaveLength(19)
})
it('decodes provider-specific response formats', () => {
  expect(
    decodeSongs('NC', {
      result: { songs: [{ id: 2, name: 'a', artists: [{ name: 'b' }], duration: 123000 }] }
    })[0]
  ).toMatchObject({ title: 'a', artist: 'b', duration: 123 })
  expect(
    decodeSongs('KG', {
      data: { lists: [{ ID: 2, FileHash: 'xyz', SongName: 'b', SingerName: 'c', Duration: 31 }] }
    })[0].duration
  ).toBe(31)
  expect(() => decodeSongs('KG', { data: {} })).toThrow()
})
