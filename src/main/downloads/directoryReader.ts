import { directoryKind } from '../../shared/directoryDownload'
import { readDirectory, directoryCandidates, directoryLimit } from './directoryDownload'
import type { DirectoryRequest } from '../../shared/downloadCenter'
import { entityKey, type Local } from '../../shared/model'
import { requireSource } from '../../services/sources/registry'
import { listener } from '../../services/integrations/sourceAccount'
import type { CatalogueView } from '../library/catalogueView'
import type { CatalogueQueries } from '../library/catalogueQueries'
import type { Library } from '../library/library'
import type { Downloads } from './downloads'

// 播放与下载共用目录分页协议。播放请求由当前会话取消，下载预览独占自己的准备任务。
export function createDirectoryReader(
  lib: Library,
  { entities }: Pick<CatalogueView, 'entities'>,
  browse: CatalogueQueries['browse'],
  downloads: Pick<Downloads, 'enqueue'>,
  putSongs: (tracks: Local[]) => void,
  refresh: () => void
) {
  const s = lib.s
  let directoryLoad: AbortController | undefined

  async function directoryTracks(key: string, task: AbortController, purpose: 'play' | 'download') {
    const item = entities.get(key) ?? s.favorites.find((e) => entityKey(e) === key)
    const kind = item && directoryKind(item)
    if (!item || !kind) return
    const source = item.source || 'NC'
    const deadline = AbortSignal.any([task.signal, AbortSignal.timeout(180000)])
    // 所有分页共用同一快照，保证歌单顺序一致。
    const pages = requireSource(source).downloadPages?.(kind, item.id)
    const result = await readDirectory(
      source,
      kind,
      item.id,
      (section, id, page) => {
        deadline.throwIfAborted()
        const signal = AbortSignal.any([deadline, AbortSignal.timeout(15000)])
        return pages ? pages(page, signal) : browse(section, id, page, signal, source)
      },
      purpose
    )
    deadline.throwIfAborted()
    return { ...result, name: item.name, source }
  }

  async function downloadDirectory(c: DirectoryRequest) {
    const en = s.prefs.language === 'en'
    if (directoryLoad) return en ? 'Another directory is being prepared' : '已有目录正在准备下载'
    const task = new AbortController()
    directoryLoad = task
    const tooMany = en ? 'Select up to 10,000 tracks per batch' : '一次最多下载 1 万首，请分批选择'
    try {
      let missing = 0,
        duplicates = 0,
        partial = false
      let source: string | undefined
      let name = c.name
      let songs: Local[]
      if (c.key) {
        const result = await directoryTracks(c.key, task, 'download')
        if (!result) return en ? 'Reopen this directory and try again' : '请重新打开此目录后重试'
        songs = result.songs
        source = result.source
        partial = result.partial
        missing = result.missing
        duplicates = result.duplicates
        name = result.name
      } else {
        songs = [...new Set(c.ids)].map((id) => lib.data[id])
        duplicates = (c.ids?.length || 0) - songs.length
      }
      const { available, skipped, pending, alternatives } = directoryCandidates(
        songs,
        s.jobs,
        s.prefs.downloadSwitch,
        source,
        !!listener('NC')
      )
      if (!available.length) {
        if (pending) return en ? 'All eligible tracks are already queued' : '可下载的曲目已在下载队列中'
        return en ? 'No downloadable tracks in this directory' : '此目录中没有可下载的曲目'
      }
      if (available.length > directoryLimit) return tooMany
      return await downloads.enqueue(
        {
          type: 'queueDownloads',
          ids: available.map((t) => t.id),
          name: name?.trim().slice(0, 160),
          preview: true
        },
        {
          separate: c.destination === 'subfolder',
          skipped,
          pending,
          missing,
          duplicates,
          partial,
          alternatives,
          tracks: new Map(available.map((t) => [t.id, t])),
          publish: (ids) => {
            task.signal.throwIfAborted()
            if (c.key) {
              const selected = new Set(ids)
              putSongs(available.filter((t) => selected.has(t.id)))
            }
          }
        }
      )
    } catch (error) {
      if (task.signal.aborted) return ''
      if (error instanceof Error && error.message === 'Directory limit') return tooMany
      return en ? 'Could not prepare the full directory. Try again.' : '未能完整读取目录，请稍后重试'
    } finally {
      directoryLoad = undefined
      refresh()
    }
  }

  return { directoryTracks, downloadDirectory, cancel: () => directoryLoad?.abort() }
}
