import { mkdtempDisposableSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { needsContainerCheck, restoreContainer } from '../../src/main/library/audioRepair'
import { audioOverride } from '../../src/services/media/localAudio'
import { fingerprint } from '../../src/services/library/fileMatch'
import { identicalFiles } from '../../src/services/library/identicalFiles'
import { defaultRule, readRules, smartRows } from '../../src/core/musicRules'
import { relatedVersions } from '../../src/core/musicCare'
import { musicGroups, groupOrder } from '../../src/core/musicGroups'
import { describe, it, expect } from 'vitest'
import type { Track } from '../../src/shared/model'
import {
  cleanMusicText,
  matchesMusic,
  matchesWords,
  musicTerms,
  rowKeys,
  searchFields,
  visibleRows
} from '../../src/core/localMusic'
import { commandSchema } from '../../src/main/commands'
const song: Track = {
  title: '晴天',
  artist: '周杰伦',
  album: '叶惠美',
  id: 'a',
  format: 'FLAC',
  duration: 253,
  lossless: true,
  bitDepth: 24,
  sampleRate: 96000
}
describe('local music', () => {
  it('recognizes a misnamed Ogg audio stream without trusting ambiguous signatures', () => {
    const head = Buffer.alloc(36)
    head.write('OggS')
    head[5] = 2
    head[26] = 1
    head.write('\x01vorbis', 28)
    expect(audioOverride('track.MP3', head)).toEqual({ ext: 'ogg', mime: 'audio/ogg' })
    expect(audioOverride('track.ogg', head)).toBeUndefined()
    expect(audioOverride('movie.mp4', head)).toBeUndefined()
    expect(audioOverride('track.mp3', head.subarray(0, 28))).toBeUndefined()
    head.write('OpusHead', 28)
    expect(audioOverride('track.mp3', head)?.ext).toBe('opus')
    head.write('\x80theora', 28, 'latin1')
    expect(audioOverride('track.mp3', head)).toBeUndefined()
    expect(audioOverride('track.aac', Buffer.from('ID3'))).toBeUndefined()
    expect(audioOverride('track.mp3', Buffer.from('fLaC'))?.ext).toBe('flac')
    expect(audioOverride('track.mp3', Buffer.from('RIFF....WAVE'))?.ext).toBe('wav')
  })
  it('repairs false sub-second MPEG results without replacing custom labels or rescanning short clips', () => {
    const old = { ...song, path: 'track.mp3', duration: 0.093, format: 'MP3', qualityChecked: true }
    const found = { ...old, title: '标签名', tagTitle: '标签名', artist: '标签歌手', duration: 240, format: 'OGG' }
    expect(needsContainerCheck(old)).toBe(true)
    const clip = { ...old }
    restoreContainer(clip, old)
    expect(needsContainerCheck(clip)).toBe(false)
    restoreContainer(old, found)
    expect(old).toMatchObject({ title: song.title, artist: song.artist, duration: 240, format: 'OGG' })
    expect(needsContainerCheck(old)).toBe(false)
  })
  it('remaps selected occurrences after a background reorder', () => {
    const rows = (ids: string[]) => ids.map((id, i) => ({ i, t: { ...song, id } }))
    const original = rowKeys(rows(['b', 'c', 'c']))
    const next = rowKeys(rows(['a', 'b', 'c', 'c']))
    expect(visibleRows(next, [original[2], original[0]])).toEqual([3, 1])
    expect(visibleRows(next, ['unknown'])).toEqual([])
    expect(rowKeys(rows(['b', 'b']), [{ key: 'q1' }, { key: 'q2' }])).toEqual(['q1', 'q2'])
  })
  it('matches reordered terms, filename and quality without treating unchecked lyrics as missing', () => {
    const text = cleanMusicText(searchFields({ ...song, filename: '12. Song.flac' }))
    for (const q of ['周杰伦 晴天', '叶惠美 晴天', 'song 12', '晴 天'])
      expect(matchesWords(text, musicTerms(q))).toBe(true)
    expect(matchesMusic(song, { quality: 'hires', min: '230' }, new Set(), new Set())).toBe(true)
    expect(matchesMusic(song, { lyrics: 'none' }, new Set(), new Set())).toBe(false)
    expect(matchesMusic(song, { yearFrom: '2002' }, new Set(), new Set())).toBe(false)
  })
  it('separates homonymous releases, shares duets, sorts discs numerically and leaves unknown import times last', () => {
    const rows = [
      { i: 0, t: { ...song, artist: 'A / B', albumArtist: 'A', discNo: 2, trackNo: 1 } },
      { i: 1, t: { ...song, artist: 'A', albumArtist: 'A', discNo: 1, trackNo: 12, addedAt: 20 } },
      { i: 2, t: { ...song, artist: 'B', albumArtist: 'B', year: 2008, addedAt: 50 } }
    ]
    const albums = musicGroups(rows, 'albums')
    expect(albums.length).toBe(2)
    expect(groupOrder(albums[0].rows, 'albums').map((x) => x.i)).toEqual([1, 0])
    expect(musicGroups(rows, 'artists').map((x) => x.rows.length)).toEqual([2, 2])
    expect(groupOrder(rows, 'recent').map((x) => x.i)).toEqual([2, 1, 0])
  })
  it('separates actual copies from sample collisions and handles cancellation', async () => {
    const dir = mkdtempDisposableSync(join(tmpdir(), 'music-compare-'))
    try {
      const rows = await Promise.all(
        ['one', 'two', 'other'].map(async (id) => {
          const path = join(dir.path, id)
          const data = Buffer.alloc(128000)
          if (id === 'other') data[24000] = 12
          writeFileSync(path, data)
          return {
            ...song,
            path,
            id,
            bytes: data.length,
            modified: statSync(path).mtimeMs,
            fingerprint: await fingerprint(path)
          }
        })
      )
      expect(new Set(rows.map((t) => t.fingerprint!.sample)).size).toBe(1)
      expect((await identicalFiles(rows, new AbortController().signal)).groups).toEqual([['one', 'two']])
      await expect(identicalFiles(rows, AbortSignal.abort())).rejects.toThrow()
      expect(
        relatedVersions(rows.map((t, i) => ({ i, t: { ...t, title: i ? '晴天 (Live)' : t.title } })))
      ).toEqual([['one', 'two', 'other']])
    } finally {
      dir.remove()
    }
  })
  it('evaluates live rules, limits after sorting and rejects malformed stored criteria', () => {
    const songs = [
      { i: 0, t: { ...song, addedAt: 2 } },
      { i: 1, t: { ...song, id: 'b', addedAt: 5, lossless: false } },
      { i: 2, t: { ...song, id: 'c', title: 'Live', addedAt: 6 } },
      { i: 3, t: { ...song, id: 'd' } }
    ]
    const text = songs.map((r) => cleanMusicText(searchFields(r.t)))
    const rule = {
      ...defaultRule,
      name: 'selection',
      order: 'added' as const,
      conditions: { quality: 'lossless', played: 'liked' },
      days: 1,
      limit: 1,
      exclude: 'Live'
    }
    expect(smartRows(songs, text, rule, new Set(), new Set(['b']), undefined, 10)).toEqual([])
    expect(
      smartRows(songs, text, { ...rule, mode: 'any' }, new Set(), new Set(['b']), undefined, 10)
    ).toEqual([songs[1]])
    expect(smartRows(songs, text, { ...rule, mode: 'any' }, new Set(), new Set(), undefined, 10)).toEqual([
      songs[0]
    ])
    expect(readRules(JSON.stringify([rule, { ...rule, limit: -1 }, { ...rule, mode: 'bad' }]))).toEqual([
      rule
    ])
    expect(readRules('{')).toEqual([])
  })
  it('only accepts validated picker options and disallows arbitrary paths', () => {
    const options = { recursive: true, minimum: 0, audioOnly: true, register: false, watch: false }
    const command = { type: 'musicImport', action: 'start', options }
    expect(commandSchema.safeParse(command).success).toBe(true)
    for (const patch of [{ path: 'x' }, { watch: true }, { minimum: -1 }, { recursive: 2 }])
      expect(commandSchema.safeParse({ ...command, options: { ...options, ...patch } }).success).toBe(false)
  })
})
