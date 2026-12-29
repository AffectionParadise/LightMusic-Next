import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { defaults, empty, type Local } from '../../src/shared/model'
import { streamLimit, type CleanupResult } from '../../src/shared/storage'
import { commandSchema } from '../../src/main/commands'
import { displayChanges, exportDisplay, readDisplay } from '../../src/main/preferences/displayTransfer'
import { update } from '../../src/main/preferences/preferences'
import {
  inspectMedia,
  coverFiles,
  analysisRecords,
  libraryCopies
} from '../../src/main/preferences/storage'
import { AudioCache, MiB } from '../../src/main/playback/mediaBuffer'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lightmusic-storage-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})
const result = (): CleanupResult => ({ files: 0, bytes: 0, records: 0, failed: 0, web: false })

it('previews portable display changes and excludes device, path, destructive and unsupported fields', async () => {
  const json = exportDisplay({
    ...defaults,
    theme: 'custom',
    cardMaterial: 'aurora',
    cardTint: 0,
    barStyle: 'liquid',
    barGlass: 2,
    proxy: 'http://localhost:3210',
    fontSize: 36,
    device: 'device',
    spectrum: false
  })
  const file = join(dir, 'display.json')
  writeFileSync(file, json)
  expect(await readDisplay(file)).toBe(json)
  const packet = JSON.parse(json)
  for (const field of [
    'theme',
    'proxy',
    'device',
    'historyLimit',
    'diskCache',
    'output',
    'volume',
    'language'
  ])
    expect(packet.settings).not.toHaveProperty(field)
  Object.assign(packet.settings, { historyLimit: 0, diskCache: true, volume: 1 })
  expect(displayChanges(JSON.stringify(packet), defaults)).toEqual({
    counts: { appearance: 4, lyrics: 1, spectrum: 1 },
    patch: { cardMaterial: 'aurora', cardTint: 0, barStyle: 'liquid', barGlass: 2, fontSize: 36, spectrum: false }
  })
  expect(displayChanges(exportDisplay(defaults), defaults).patch).toEqual({})
  const glass = { ...defaults, cardMaterial: 'frosted' as const }
  expect(displayChanges(exportDisplay(defaults), glass).patch).toEqual({ cardMaterial: 'classic' })
  expect(displayChanges(exportDisplay(glass), defaults).patch).toEqual({ cardMaterial: 'frosted' })
  const legacy = (cardMaterial: unknown) =>
    displayChanges(JSON.stringify({ ...packet, settings: { cardMaterial } }), defaults)
  expect(legacy('glass').patch).toEqual({ cardMaterial: 'liquid' })
  expect(() => legacy('constructor')).toThrow()
  expect(() => legacy(['plain'])).toThrow()
  packet.settings.fontSize = 9001
  expect(() => displayChanges(JSON.stringify(packet), defaults)).toThrow()
  expect(() => displayChanges('{"version":1,"settings":{}}', defaults)).toThrow()
  writeFileSync(file, Buffer.alloc(4 * MiB + 1))
  await expect(readDisplay(file)).rejects.toThrow()
})
function track(id: string): Local {
  return { id, title: id, artist: '', album: '', duration: 12, format: 'MP3' }
}
function put(name: string, old = false) {
  const path = join(dir, name)
  writeFileSync(path, 'data')
  if (old) utimesSync(path, 10, 10)
  return path
}

it('limits cleanup to known categories and rejects caller-supplied paths', () => {
  expect(commandSchema.safeParse({ type: 'clearStorage', scope: 'images' }).success).toBe(true)
  for (const cmd of [
    { type: 'clearStorage', scope: 'other' },
    { type: 'clearStorage', scope: 'pcm', path: dir },
    { type: 'storageReport', folder: dir },
    { type: 'openCacheFolder', path: dir }
  ])
    expect(commandSchema.safeParse(cmd).success).toBe(false)
})
it('keeps the previous budget until an explicit online override is set', () => {
  const p = { ...defaults, cacheLimit: 127 }
  expect(streamLimit({ cacheLimit: 127 })).toBe(127)
  expect(streamLimit(p)).toBe(127)
  update(p, { streamCacheLimit: 0 })
  expect(streamLimit(p)).toBe(0)
  for (const bad of [-2, 1024.5, 4097, NaN]) update(p, { streamCacheLimit: bad })
  expect(streamLimit(p)).toBe(0)
  update(p, { streamCacheLimit: 4096, cacheLimit: 32 })
  expect(streamLimit(p)).toBe(4096)
  update(p, { streamCacheLimit: -1 })
  expect(streamLimit(p)).toBe(32)
})

it('measures and clears only eligible files and preserves artwork references, links and active playback', async () => {
  const id = 'a'.repeat(64),
    other = 'b'.repeat(64)
  const active = put(id + '.wav'),
    cold = put(other + '.wav')
  const linked = put('d'.repeat(64) + '.wav')
  linkSync(linked, join(dir, 'linked-copy'))
  const folder = join(dir, 'nested')
  mkdirSync(folder)
  writeFileSync(join(folder, other + '.wav'), 'never scan')
  const kept = put(id + '.png', true),
    recent = put(other + '.webp'),
    orphan = put('e'.repeat(64) + '.jpeg', true)
  const unknown = put('registry.bin')
  const audio = { busy: vi.fn(() => false), forget: vi.fn() }
  const protect = {
    current: () => id,
    covers: coverFiles({ [id]: { ...track(id), cover: 'light://cover/' + id + '.png' } }),
    audio
  }
  const report = await inspectMedia(dir, protect)
  expect(report.pcm).toEqual({ count: 2, bytes: 8, removable: 1, available: 4 })
  expect(report.images).toEqual({ count: 3, bytes: 12, removable: 1, available: 4 })
  expect(report.other.removable).toBe(0)
  expect(report.skipped).toBe(2)
  const cleared = result()
  await inspectMedia(dir, protect, { scope: 'images', result: cleared })
  expect(cleared).toMatchObject({ files: 1, bytes: 4, failed: 0 })
  expect(existsSync(orphan)).toBe(false)
  expect(existsSync(cold)).toBe(true)
  await inspectMedia(dir, protect, { scope: 'all', result: cleared })
  expect(cleared.files).toBe(2)
  expect(existsSync(cold)).toBe(false)
  for (const path of [active, linked, kept, recent, unknown, join(folder, other + '.wav')])
    expect(existsSync(path)).toBe(true)
})
it('protects streaming audio while writing and reading and evicts completed files from the playback index', async () => {
  const audio = new AudioCache(dir)
  const protect = { current: () => undefined, covers: new Set<string>(), audio }
  const body = Buffer.alloc(2 * MiB)
  const writer = await audio.begin(
    'track',
    new Response(body, { headers: { 'content-length': String(body.length) } }),
    'audio'
  )
  expect(writer).toBeDefined()
  await writer!.write(body)
  const cleared = result()
  expect((await inspectMedia(dir, protect, { scope: 'streams', result: cleared })).streams.removable).toBe(
    0
  )
  await writer!.finish(true)
  const hit = await audio.hit('track', null)
  expect(hit).toBeDefined()
  expect((await inspectMedia(dir, protect, { scope: 'streams', result: cleared })).streams.removable).toBe(
    0
  )
  expect((await hit!.response.arrayBuffer()).byteLength).toBe(body.length)
  await vi.waitFor(async () => expect((await inspectMedia(dir, protect)).streams.removable).toBe(1))
  await inspectMedia(dir, protect, { scope: 'streams', result: cleared })
  expect(cleared).toMatchObject({ files: 1, bytes: body.length, failed: 0 })
  expect(await audio.hit('track', null)).toBeUndefined()
  expect(readdirSync(dir)).toEqual([])
})
it('counts album groups once and preserves applied measurements, markers, tags and current playback', () => {
  const s = empty()
  const data: Record<string, Local> = {}
  for (const id of ['current', 'sibling', 'applied', 'free']) {
    data[id] = {
      ...track(id),
      bpm: 104,
      musicalKey: 'F',
      playbackNotes: {
        marks: [{ time: 2, label: 'intro' }],
        measurement: { lufs: -12, peak: 1, wave: [1], bpm: 85 },
        albumAnalysis: { group: id === 'sibling' ? 'current' : id, count: 2, lufs: -13, peak: 1 }
      }
    }
    s.tracks[id] = { ...track(id), bpm: 85, musicalKey: 'E', energy: 1 }
  }
  data.applied.playbackNotes!.target = -14
  data.applied.playbackNotes!.albumAnalysis!.target = -14
  const counts = analysisRecords(data, s, 'current')
  expect(counts).toEqual({ tracks: 4, albums: 3, removable: 3 })
  expect(analysisRecords(data, s, 'current', true)).toEqual(counts)
  expect(data.free.playbackNotes).toEqual({ marks: [{ time: 2, label: 'intro' }] })
  expect(s.tracks.free).toMatchObject({ bpm: 104, musicalKey: 'F' })
  expect(s.tracks.free.energy).toBeUndefined()
  expect(data.sibling.playbackNotes?.albumAnalysis).toBeDefined()
  expect(data.applied.playbackNotes?.measurement).toBeDefined()
  expect(data.current.playbackNotes?.measurement).toBeDefined()
  expect(analysisRecords(data, s, 'current').removable).toBe(0)
})
it('distinguishes rolling library copies from optional import snapshots without opening their contents', async () => {
  put('library.json')
  put('library.json.bak')
  put('library.json.before-import', true)
  expect(await libraryCopies(dir)).toMatchObject({
    library: { bytes: 4 },
    previous: { bytes: 4 },
    latest: { modified: 10000 },
    earlier: null
  })
})
