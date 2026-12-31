import { it, expect } from 'vitest'
import { deflateSync } from 'node:zlib'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { realpathSync, mkdtempSync, writeFileSync } from 'node:fs'
import { cancelledSegment, manifest, segment, releaseStreams } from '../../src/services/media/hls'
import { backup, decode } from '../../src/core/legacy'
import { validCurve } from '../../src/shared/effects'
import { defaults } from '../../src/shared/model'
import { update } from '../../src/main/preferences/preferences'
import { chord, validProxy } from '../../src/shared/keys'
it('maps Java scenes, inherited global style, custom presets and check-for-update preference', () => {
  const { backgrounds, prefs } = decode(
    deflateSync(
      JSON.stringify({
        history: [],
        autoUpdate: false,
        backgroundProfiles: {
          GLOBAL: { style: 'SOFT_LIGHT', motion: 'BREATHE', brightness: -15, overlay: 29, grain: 3 },
          MAIN: { source: 'COLOR', color: 0x0099cc, motion: 'OFF', overlay: 40, blur: 25 },
          FOLIA: { style: 'AURORA', motion: 'FLOW', fps: 360 },
          DIALOG: { source: 'IMAGE', image: 'file:///old/path.png' },
          presets: { ' 秋 ': { style: 'MESH', temperature: 12, adaptive: false }, ' ': {} }
        }
      })
    ),
    true
  )
  expect(prefs).toMatchObject({ blur: 25, shade: 40, autoCheckUpdates: false })
  expect(backgrounds.scenes.home).toMatchObject({ source: 'solid', color: '#0099cc', motion: 'still' })
  expect(backgrounds.scenes.player).toMatchObject({
    texture: 'soft',
    motion: 'tide',
    brightness: 85,
    shade: 29,
    grain: 3
  })
  expect(backgrounds.scenes.visual).toMatchObject({ texture: 'aurora', motion: 'flow', fps: 60 })
  expect(backgrounds.scenes.mini).toEqual(backgrounds.scenes.player)
  expect(backgrounds.scenes.dialog).not.toHaveProperty('image')
  expect(backgrounds.designs).toMatchObject([
    { name: '秋', value: { texture: 'mesh', temperature: 12, adaptive: false } }
  ])
})
it('converts earlier Java background switches only when saved', () => {
  const load = (data: object) =>
    decode(deflateSync(JSON.stringify({ history: [], ...data })), true).backgrounds.scenes
  expect(load({})).toEqual({})
  expect(
    load({ backgroundEffect: 3, fluidOn: false, gsFactorIndex: 4, grooveOn: true, darkerOn: false }).home
  ).toMatchObject({ texture: 'linear', motion: 'rotate', blur: 80, shade: 0, zoom: 100, grain: 0 })
})
it('validates old and new cache preferences without silently enabling cleanup', () => {
  const prefs = { ...defaults }
  update(prefs, { clearOnExit: true })
  expect(prefs.cachePolicy).toBe('exit')
  update(prefs, { clearOnExit: false, cachePolicy: 'manual' })
  update(prefs, { cachePolicy: 'unexpected' })
  expect(prefs.cachePolicy).toBe('manual')
})
it('round-trips rank, album and video favorites while preserving foreign entity data', () => {
  const raw = {
    rankCollection: [{ id: '1', name: '榜', source: 0 }],
    albumCollection: [{ id: '2', source: 1, name: '专辑' }],
    mvCollection: [{ id: '3', name: 'MV', source: 0, duration: 123 }]
  }
  const v = decode(Buffer.from(JSON.stringify(raw)), false)
  expect(v.favorites[0].kind).toBe('rank')
  expect(v.tracks[v.lists[0].ids[0]].video).toBe(true)
  const saved = JSON.parse(backup(v.lists, v.tracks, v.other, v.favorites))
  expect(saved).toMatchObject(raw)
  expect(saved.collectionPlaylists[0].collectionPlaylistMusicList).toHaveLength(0)
})
it('restores offline tasks, video, effects, bounds and old preferences without using download paths', () => {
  const json = {
    history: [join(tmpdir(), 'film.MP4')],
    tasks: [0, 1, 2, 3, 4, 5].map((status) => ({
      type: status === 1 ? 1 : 0,
      status,
      [status === 1 ? 'mvInfo' : 'musicInfo']: { id: String(100 + status), source: 0, name: 'sample' },
      dest: status === 1 ? 'C:\\old private dir\\demo.MP4' : '/old private dir/audio',
      format: status === 1 ? 'MP4' : '.flac',
      lyricFormat: '.LML',
      path: 'not imported'
    })),
    miniX: -30,
    miniY: 55,
    miniWidth: 400,
    desktopLyricOpacity: 0.65,
    audioPlayQuality: 1,
    videoDownQuality: 2,
    audioEffects: { parameters: { PITCH: 2, MONO: 1 }, fir: [0, 1, 0] },
    historySearch: ['sea', null]
  }
  const data = decode(deflateSync(JSON.stringify(json)), true)
  expect(data.tracks[data.history[0]].video).toBe(true)
  expect(data.jobs.map((j) => j.state)).toEqual(['中断', '已完成', '中断', '失败', '中断', '已跳过'])
  expect(data.jobs[1]).toMatchObject({ kind: 'video', previousName: 'demo.MP4', format: 'mp4' })
  expect(data.jobs[0]).toMatchObject({ previousName: 'audio.flac', format: 'flac', lyricFormat: 'lml' })
  expect(JSON.stringify(data.jobs)).not.toContain('old private dir')
  expect(data.jobs[1].fileName).toBeUndefined()
  expect(JSON.stringify(data.jobs)).not.toContain('not imported')
  expect(data.prefs).toMatchObject({
    pitch: 2,
    mono: true,
    taps: [0, 1, 0],
    opacity: 65,
    playQuality: 192000,
    mvDownloadQuality: 720
  })
  expect(data.bounds.mini).toMatchObject({ x: -30, y: 55, width: 400 })
  expect(data.searches).toEqual(['sea'])
})
it('validates audio curves, shortcut collisions, cache limits and proxy addresses', () => {
  expect(validCurve('taps', Array(257).fill(0))).toBe(true)
  expect(validCurve('taps', Array(258).fill(0))).toBe(false)
  expect(validCurve('peaks', [0, 0, 0, 0, NaN])).toBe(false)
  expect(chord({ key: 'F5', ctrlKey: true, altKey: false, shiftKey: false, metaKey: false })).toBe(
    'Ctrl+F5'
  )
  expect(validProxy('http://u:test@localhost')).toBe(false)
  expect(validProxy('http://localhost:1080')).toBe(true)
  const p = structuredClone(defaults)
  update(p, {
    keyMute: p.keyPrev,
    proxy: 'file:///test',
    cacheLimit: 4097,
    material: 'invalid',
    deskMode: 'other'
  })
  expect(p).toEqual(defaults)
})
it('issues session-scoped local segment tokens, rejects external streams, keys and traversal', async () => {
  const base = mkdtempSync(join(tmpdir(), '分片-')),
    file = join(base, 'index.m3u8'),
    id = 'f'.repeat(64)
  writeFileSync(join(base, 's.ts'), 'test')
  writeFileSync(file, '#EXTM3U\ns.ts')
  const path = (await manifest(id, file)).split('/').at(-1)!
  expect(segment(id, path)).toBe(realpathSync.native(join(base, 's.ts')))
  expect(segment('other', path)).toBeUndefined()
  const pending = manifest(id, file)
  releaseStreams(new Set([id]))
  const kept = (await pending).split('/').at(-1)!
  expect(segment(id, kept)).toBeTruthy()
  expect(cancelledSegment(id, path)).toBe(false)
  const stale = manifest(id, file)
  releaseStreams()
  await expect(stale).rejects.toMatchObject({ name: 'AbortError' })
  expect(segment(id, path)).toBeUndefined()
  expect(cancelledSegment(id, path)).toBe(true)
  expect(cancelledSegment('other', path)).toBe(false)
  expect(cancelledSegment(id, 'missing')).toBe(false)
  for (const line of [
    'https://example.org/movie.ts',
    '#EXT-X-KEY:METHOD=AES-128',
    '../other.ts',
    'file:///etc/test.ts',
    's.txt'
  ]) {
    writeFileSync(file, '#EXTM3U\n' + line)
    await expect(manifest(id, file)).rejects.toThrow()
  }
})
