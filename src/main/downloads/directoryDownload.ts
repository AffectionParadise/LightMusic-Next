import { lstat, mkdir, realpath } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileStem } from '../../core/naming'
import { canMatchDownload, canRequestDownload, downloadName } from '../../shared/download'
import { deniesTrackDownload, restrictionHint } from '../../shared/access'
import { inQueue } from '../../shared/downloadCenter'
import { checkCatalogue, NotAvailable } from '../../services/media/mediaPolicy'
import { pageable, type BrowseKind } from '../../shared/catalogue'
import type { Job, Local } from '../../shared/model'
import type { Results } from '../../services/catalogue/catalogue'

export const directoryLimit = 10000

// Use the same catalogue exclusions as the transfer. Prices and legacy
// download hints alone cannot predict the provider's current decision.
function originalCandidate(track: Local, ncSignedIn: boolean) {
  const candidate = ncSignedIn && track.source === 'NC' && !track.video && !track.remote?.programId &&
    restrictionHint(track) === 'login' ? { ...track, restricted: false } : track
  if (deniesTrackDownload(candidate)) return false
  try {
    checkCatalogue(candidate, 'download')
    return true
  } catch (error) {
    if (error instanceof NotAvailable) return false
    throw error
  }
}

export function directoryCandidates(
  songs: (Local | undefined)[], jobs: Job[], downloadSwitch: boolean, source?: string, ncSignedIn = false
) {
  const queued = new Set(jobs.filter(j => j.kind !== 'lyrics' && inQueue(j)).map(j => j.trackId || j.id))
  const alternatives = new Set<string>()
  const available: Local[] = []
  let pending = 0
  for (const t of songs) {
    if (!t?.remote || !t.source || t.path || t.missing || (source && source !== t.source) || !canRequestDownload(t))
      continue
    if (queued.has(t.id)) {
      pending++
      continue
    }
    if (!originalCandidate(t, ncSignedIn)) {
      if (!downloadSwitch || !canMatchDownload(t, 'automatic')) continue
      alternatives.add(t.id)
    }
    available.push(t)
  }
  return { available, pending, alternatives, skipped: songs.length - available.length - pending }
}

export function folderName(name: string) {
  const clean = fileStem('{title}', { title: Array.from(name).slice(0, 64).join(''), artist: '', id: '' })
  return downloadName(clean) || '_' + clean
}

export function folderPath(root: string, child?: string) {
  return child && downloadName(child) ? join(root, child) : root
}

// Validate persisted jobs as well as new requests. A pre-existing junction must
// not redirect either the preview or the transfer outside the configured root.
export async function checkFolder(root: string, child: string | undefined, create: boolean) {
  if (!child) {
    if (create) await mkdir(root, { recursive: true })
    return
  }
  if (!downloadName(child)) throw Error('Invalid folder')
  const dir = join(root, child)
  if (create) await mkdir(dir, { recursive: true })
  const stat = await lstat(dir).catch((err: NodeJS.ErrnoException) => {
    if (!create && err.code === 'ENOENT') return
    throw err
  })
  if (
    stat &&
    (!stat.isDirectory() ||
      stat.isSymbolicLink() ||
      dirname(await realpath(dir)) !== (await realpath(root)))
  )
    throw Error('Invalid folder')
}

type Page = Pick<Results, 'songs' | 'more' | 'total' | 'ncGap' | 'kg' | 'failed'>
export async function collectDirectory(
  read: (page: number) => Promise<Page>, pageable: boolean, ordered = false, allowSnapshotRepeat = false
) {
  const tracks = new Map<string, Local>()
  const positions: Local[] = []
  const seen = new Set<string>()
  const repeats = new Map<string, number>()
  let count = 0,
    total = 0,
    gaps = 0,
    unlisted = 0,
    empty = false
  for (let page = 1; page <= 500; page++) {
    const row = await read(page)
    if (row.failed?.length) throw Error('Incomplete directory')
    const ids = row.songs.map((t) => t.id)
    const unavailable = row.ncGap?.positions ?? row.kg?.unavailablePositions ?? []
    const signature = ids.length ? JSON.stringify(ids) : 'gaps:' + JSON.stringify(unavailable)
    if (!ids.length && unavailable.length && seen.has(signature)) throw Error('Repeated directory page')
    // Only a fixed snapshot can distinguish repeated positions from a stuck cursor.
    const length = row.total ?? total
    const keepPositions = ordered && length > 0 && count + gaps + ids.length <= length
    if (!keepPositions && ids.length && seen.has(signature)) {
      const occurrence = (repeats.get(signature) || 0) + 1
      repeats.set(signature, occurrence)
      // Some fixed snapshots repeat the first full page before returning a
      // short tail. Accept one such page when the declared total proves that
      // the cursor still has room. A second repeat is a stuck cursor.
      const fixedSnapshotRepeat = allowSnapshotRepeat && occurrence === 1 && row.more && length > count + ids.length
      if (!fixedSnapshotRepeat) {
        if (row.more || total > count) throw Error('Repeated directory page')
        break
      }
    }
    seen.add(signature)
    for (const t of row.songs) {
      if (ordered && (keepPositions || !tracks.has(t.id))) positions.push(t)
      if (!tracks.has(t.id)) tracks.set(t.id, t)
    }
    if (tracks.size > directoryLimit || positions.length > directoryLimit) throw Error('Directory limit')
    count += ids.length
    total = Math.max(total, row.total || 0)
    gaps += unavailable.length
    unlisted = Math.max(unlisted, row.ncGap?.unlisted || 0)
    if (!pageable || row.more === false || (row.more == null && total > 0 && count + gaps >= total)) break
    // Some entire pages consist of known unavailable positions. These
    // pages made forward progress and must not hide later public tracks.
    const noProgress = !ids.length && !unavailable.length
    if (noProgress) {
      if (!row.more) break
      if (empty) throw Error('Empty directory pages')
    }
    empty = noProgress
    if (page === 500) throw Error('Directory limit')
  }
  return {
    songs: ordered ? positions : [...tracks.values()],
    missing: unlisted + Math.max(gaps, total - count, 0),
    duplicates: count - tracks.size
  }
}

type Load = (kind: BrowseKind, id: string, page: number) => Promise<Results>

// Only expand the documented children of these two directories. A chart may
// include creative remixes and unrelated videos. Only its explicit MV IDs count.
export async function readDirectory(
  source: string, kind: BrowseKind, id: string, fetchPage: Load, purpose: 'download' | 'play' = 'download'
) {
  let partial = false
  const load: Load = async (section, key, page) => {
    const row = await fetchPage(section, key, page)
    // A player window, search match or preview has no reliable last page.
    // Keep these available in details, but never replace a queue with them.
    const selection = row.bili?.partial
    if (selection === 'missing' || selection === 'unavailable') throw Error('Incomplete directory')
    if (
      row.kg?.partial || row.xm?.partial ||
      (source === 'XM' && row.songs.some(t => t.remote?.catalogueMatch)) ||
      (selection && ['seasonPreview', 'excerpt', 'ranking', 'recent'].includes(selection))
    ) {
      if (purpose === 'play') throw Error('Directory preview')
      partial = true
    }
    return row
  }
  const artist = source === 'ME' && kind === 'artistId'
  const chart = source === 'BI' && kind === 'rankId'
  if (!artist && !chart) {
    // This station is a continually refreshed mix with no last page.
    const rolling = source === 'MG' && kind === 'radioId'
    const ordered = purpose === 'play' && source === 'NC' &&
      (kind === 'playlistId' || kind === 'rankId' || kind === 'albumId')
    const result = await collectDirectory(
      (page) => load(kind, id, page), !rolling && pageable(source, kind), ordered, source === 'NC'
    )
    return { ...result, partial }
  }
  const children = new Set<string>()
  const tracks = new Map<string, Local>()
  let missing = 0,
    duplicates = 0
  for (let page = 1; page <= 500; page++) {
    const group = await load(kind, id, page)
    if (group.failed?.length) throw Error('Incomplete directory')
    const before = children.size
    for (const item of group.items) {
      if (item.kind !== (artist ? 'radio' : 'playlist') || item.source !== source || children.has(item.id))
        continue
      children.add(item.id)
      const sub = artist ? 'radioId' : 'playlistId'
      const child = await collectDirectory((n) => load(sub, item.id, n), pageable(source, sub))
      missing += child.missing
      duplicates += child.duplicates
      for (const track of child.songs) {
        if (track.source !== source) continue
        const key = chart ? String(track.remote?.id) : track.id
        if (tracks.has(key)) duplicates++
        else tracks.set(key, track)
        if (tracks.size > directoryLimit) throw Error('Directory limit')
      }
    }
    if (chart) {
      const entries = group.bili?.chart || []
      const ordered = new Map<string, Local>()
      for (const entry of entries) {
        const mv = entry.mv && tracks.get(entry.mv)
        if (mv && mv.video) ordered.set(mv.id, mv)
      }
      return { songs: [...ordered.values()], missing: entries.length - ordered.size, duplicates: 0, partial }
    }
    if (
      group.more === false ||
      (group.more == null && (!group.items.length || children.size >= (group.total ?? Infinity)))
    )
      break
    if (before === children.size || page === 500) throw Error('Incomplete directory')
  }
  return { songs: [...tracks.values()], missing, duplicates, partial }
}
