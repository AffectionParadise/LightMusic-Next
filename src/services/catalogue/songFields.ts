import { AsyncLocalStorage } from 'node:async_hooks'
import { sectionFields } from './songSections'
import { providerPlays } from '../../shared/playCount'
import type { Local } from '../../shared/model'
import { clean, obj } from '../media/remote'

// 搜索、推荐和歌单对录音的封装不同，仅取曲目自身计数，忽略外层专辑、MV 和歌单。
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

// 交互搜索先展示首批结果，导出、测试及推荐等其他调用方仍等整页补全。
export const pageRepairs = new AsyncLocalStorage<Promise<unknown>[]>()

// 主结果立即显示，仅完整页面可进入浏览缓存，已取消的页面不可再发布最后一批。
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

// 补查失败不得影响整页或改变顺序。去重后最多取一页 ID，四个任务共享时间预算。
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
