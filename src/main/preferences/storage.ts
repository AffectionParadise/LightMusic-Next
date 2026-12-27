import { lstat, opendir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import type { Local, State } from '../../shared/model'
import type {
  CacheScope,
  CacheStat,
  CleanupResult,
  MediaKind,
  MediaReport,
  StorageReport
} from '../../shared/storage'
import type { AudioCache } from '../playback/mediaBuffer'

const artwork = /^[a-f0-9]{64}\.(jpeg|webp|png|gif|bmp|avif)$/
const stream = /^stream-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.tmp$/
const pcm = /^[a-f0-9]{64}\.wav$/
const empty = (): CacheStat => ({ bytes: 0, count: 0, available: 0, removable: 0 })

export function cacheType(name: string): MediaKind {
  if (pcm.test(name)) return 'pcm'
  if (stream.test(name)) return 'streams'
  if (artwork.test(name)) return 'images'
  return 'other'
}

type Protection = {
  current: () => string | undefined
  covers: Set<string>
  audio: Pick<AudioCache, 'busy' | 'forget'>
}
type Removal = { scope: CacheScope; result: CleanupResult }

// Both the preview and the confirmed operation take their own fresh inventory.
// A scan or tag write can create artwork before the library references it.
export async function inspectMedia(
  dir: string,
  protect?: Protection,
  cleanup?: Removal
): Promise<MediaReport> {
  const report: MediaReport = {
    pcm: empty(),
    streams: empty(),
    images: empty(),
    other: empty(),
    skipped: 0
  }
  const root = await lstat(dir)
  if (!root.isDirectory()) throw Error('Invalid media cache')
  const cutoff = Date.now() - 86400000
  for await (const entry of await opendir(dir)) {
    if (entry.isSymbolicLink()) report.skipped++
    if (!entry.isFile()) continue
    const name = entry.name
    const kind = cacheType(name)
    if (cleanup && cleanup.scope !== 'all' && cleanup.scope !== kind) continue
    const path = join(dir, name)
    const file = await lstat(path).catch(() => undefined)
    if (!file?.isFile() || file.nlink !== 1) {
      report.skipped++
      continue
    }
    const stat = report[kind]
    stat.bytes += file.size
    stat.count++
    if (!protect || kind === 'other') continue
    const eligible = () => {
      if (kind === 'streams') return !protect.audio.busy(path)
      if (kind === 'pcm') return name !== protect.current() + '.wav'
      return file.mtimeMs < cutoff && !protect.covers.has(name)
    }
    if (!eligible()) continue
    stat.removable++
    stat.available += file.size
    if (!cleanup) continue
    try {
      const now = await lstat(path)
      if (
        !now.isFile() ||
        now.nlink !== 1 ||
        file.ino !== now.ino ||
        file.dev !== now.dev ||
        now.mtimeMs !== file.mtimeMs ||
        now.size !== file.size ||
        !eligible()
      )
        continue
      if (kind === 'streams') protect.audio.forget(path)
      await unlink(path)
      cleanup.result.bytes += file.size
      cleanup.result.files++
    } catch {
      cleanup.result.failed++
    }
  }
  return report
}

export function coverFiles(data: Record<string, Local>) {
  const files = new Set<string>()
  for (const item of Object.values(data)) {
    const manual=item.displayFields?.cover
    if (manual?.startsWith('light://cover/')) files.add(manual.slice('light://cover/'.length))
    if (item.cover?.startsWith('light://cover/')) files.add(item.cover.slice('light://cover/'.length))
  }
  return files
}

// An album measurement is shared. Keep all members if any member is playing
// or has an applied loudness target. Never remove authored notes or tag values.
export function analysisRecords(
  data: Record<string, Local>,
  state: State,
  current?: string,
  clear = false
) {
  const groups = new Map<string, boolean>()
  const tracks = Object.values(data)
  for (const t of tracks) {
    const a = t.playbackNotes?.albumAnalysis
    if (a) groups.set(a.group, !!groups.get(a.group) || t.id === current || a.target != null)
  }
  const info = { tracks: 0, albums: groups.size, removable: [...groups.values()].filter((v) => !v).length }
  for (const t of tracks) {
    const notes = t.playbackNotes
    if (!notes) continue
    if (clear && notes.albumAnalysis && !groups.get(notes.albumAnalysis.group)) delete notes.albumAnalysis
    if (!notes.measurement) continue
    info.tracks++
    if (t.id === current || notes.target != null) continue
    info.removable++
    if (!clear) continue
    delete notes.measurement
    const shown = state.tracks[t.id]
    if (shown) {
      shown.bpm = t.bpm
      shown.musicalKey = t.musicalKey
      delete shown.energy
    }
  }
  return info
}

export async function libraryCopies(profile: string): Promise<StorageReport['copies']> {
  async function read(suffix: string) {
    const file = await lstat(join(profile, 'library.json' + suffix)).catch(() => undefined)
    return file?.isFile() && file.nlink === 1 ? { bytes: file.size, modified: file.mtimeMs } : null
  }
  const [library, previous, latest, earlier] = await Promise.all(
    ['', '.bak', '.before-import', '.before-import.previous'].map(read)
  )
  return { library, previous, latest, earlier }
}
