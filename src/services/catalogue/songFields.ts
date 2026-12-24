import { AsyncLocalStorage } from 'node:async_hooks'
import { sectionFields } from './songSections'
import { providerPlays } from '../../shared/playCount'
import type { Local } from '../../shared/model'
import { clean, obj } from '../media/remote'

// Search, recommendation and playlist APIs wrap the same recording differently.
// Only read counters on the track, never a containing album, MV or playlist.
export function songFields(songs: Local[], row: Record<string, unknown>) {
  if (!songs.length) return songs
  const entity = obj(row.entity)
  const detail = obj(
    row.songItem ||
      row.track ||
      entity.track ||
      obj(entity.track_wrapper).track ||
      obj(row.media_resource).track ||
      row.song ||
      row.musicData ||
      row.songInfo
  )
  for (const song of songs) {
    const remote = song.remote
    if (!remote) continue
    const plays = providerPlays(detail, song.video) ?? providerPlays(row, song.video)
    if (plays !== undefined) remote.playCount ??= plays
    if (song.video) continue
    if (song.album === '[object Object]') song.album = ''
    if (remote.albumName === '[object Object]') remote.albumName = ''
    for (const data of [detail, row]) {
      if (!remote.songSections) {
        const sections = sectionFields(song.source, data, song.duration)
        if (sections.length) remote.songSections = sections
      }
      const album = obj(data.album || data.albuminfo || data.albumInfo || data.al)
      const name = [
        data.albumName,
        data.album_name,
        data.albumname,
        data.AlbumName,
        data.albumTitle,
        data.album,
        album.name,
        album.title,
        album.albumName,
        album.album_name,
        album.albumname
      ].find((v) => typeof v === 'string' && v.trim())
      if (!song.album && name) song.album = clean(name)
      const id = clean(
        data.albumId ||
          data.album_id ||
          data.albumid ||
          data.AlbumID ||
          album.id ||
          album.albumId ||
          album.album_id
      )
      if (/^[\w-]{1,120}$/.test(id) && id !== '0' && (!remote.releaseId || remote.releaseId === '0'))
        remote.releaseId = id
    }
    if (String(remote.releaseId) === '0') delete remote.releaseId
    if (song.album) remote.albumName = song.album
  }
  return songs
}

// Interactive searches publish initial rows before these optional repairs finish.
// Other callers (exports, tests, recommendations) still wait for the complete page.
export const pageRepairs = new AsyncLocalStorage<Promise<unknown>[]>()

// Publish the primary rows immediately. Only the completed page may enter
// the browse cache, and a cancelled page must never publish its final batch.
export async function previewPage<T extends { songs: Local[] }>(
  signal: AbortSignal,
  read: () => Promise<T>,
  preview: (songs: Local[], page: T) => void
) {
  const pending: Promise<unknown>[] = []
  const result = await pageRepairs.run(pending, read)
  signal.throwIfAborted()
  if (pending.length && result.songs.length) {
    preview(result.songs, result)
    await Promise.allSettled(pending)
    signal.throwIfAborted()
  }
  return result
}

// Optional lookups must not fail the entire page or change ordering. Fetch
// at most one page of unique IDs with a shared time budget and four workers.
export async function supplement<T>(
  items: T[],
  signal: AbortSignal,
  read: (item: T, signal: AbortSignal) => Promise<void>
) {
  if (!items.length) return
  const budget = AbortSignal.any([signal, AbortSignal.timeout(2500)])
  let next = 0
  async function worker() {
    while (!budget.aborted && next < Math.min(items.length, 30)) {
      await read(items[next++], budget).catch(() => undefined)
    }
  }
  const task = Promise.all(Array.from({ length: Math.min(4, items.length) }, worker))
  const repairs = pageRepairs.getStore()
  if (repairs) {
    repairs.push(task)
    return
  }
  await task
  signal.throwIfAborted()
}
