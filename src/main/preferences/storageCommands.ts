import { ask } from '../decision'
import { type BrowserWindow, shell } from 'electron'
import { active, type Command } from '../../shared/model'
import { analysisRecords, coverFiles, inspectMedia, libraryCopies } from './storage'
import { storageLabels, type CleanupResult, type StorageReport } from '../../shared/storage'
import { trimCache, cacheUsage } from '../system'
import type { Library } from '../library/library'
import type { AudioCache } from '../playback/mediaBuffer'
import { installedSources } from '../../shared/sources'
import { sourceName as memorySourceName } from '../../shared/catalogue'
import { sourceAdapter } from '../../services/sources/registry'
import type { AutoMix } from '../playback/autoMix'
import type { CatalogueQueries } from '../library/catalogueQueries'

// 确认框也占用清理任务，避免不同入口在同一份曲库上重复确认和删除。
const cleaning = new WeakSet<Library>()

async function cleanOnce(lib: Library, run: () => Promise<string>) {
  if (cleaning.has(lib)) return 'busy'
  cleaning.add(lib)
  try {
    return await run()
  } finally {
    cleaning.delete(lib)
  }
}

export async function storageCommand(
  c: Command,
  lib: Library,
  main: BrowserWindow,
  context: {
    profile: string
    cache: string
    audioCache: AudioCache
    autoMix: Pick<AutoMix, 'scanRecords'>
    queries: CatalogueQueries
    refresh: () => void
  }
): Promise<string> {
  const s = lib.s
  const { profile, cache, audioCache, autoMix, queries, refresh } = context
  const { memoryRecords, invalidateRequests, queryCounts, clearQueries } = queries
  function cacheProtection() {
    let key = s.current
    let id = active(s)?.id
    const current = () => {
      if (key !== s.current) {
        key = s.current
        id = active(s)?.id
      }
      return id
    }
    return { current, covers: coverFiles(lib.data), audio: audioCache }
  }
  switch (c.type) {
    case 'openCacheFolder':
      return (await shell.openPath(cache)) ? 'error' : ''
    case 'clearMemoryRecords': {
      const provider = c.kind === 'source' ? installedSources.find((id) => id === c.source) : undefined
      if (c.kind === 'source' && !provider) return 'invalid'
      const en = s.prefs.language === 'en'
      const label = provider
        ? memorySourceName(provider)
        : c.kind === 'mix'
          ? 'AutoMix'
          : c.kind === 'lyrics'
            ? en
              ? 'Lyrics'
              : '在线歌词'
            : en
              ? 'Playlists'
              : '在线歌单'
      return cleanOnce(lib, async () => {
        if (
          (await ask({
            kind: 'settings',
            title: en ? 'Clear ' + label + ' cache?' : '清理' + label + '缓存？',
            description: en
              ? 'Only temporary records in memory will be cleared. Playback, sign-ins, playlists and downloaded files stay intact.'
              : '仅清理内存中的临时记录。保留播放状态、登录信息、个人歌单和已下载的文件。',
            confirm: en ? 'Clear' : '清理'
          })) !== 'confirm'
        )
          return ''
        if (c.kind === 'playlists' || c.kind === 'source') invalidateRequests()
        const records = c.kind === 'mix' ? autoMix.scanRecords(true) : memoryRecords.clear(c.kind, provider)
        return JSON.stringify({ records })
      })
    }
    case 'storageReport': {
      const [media, web, copies] = await Promise.all([
        inspectMedia(cache, cacheProtection()).catch(() => null),
        main.webContents.session.getCacheSize().catch(() => null),
        libraryCopies(profile)
      ])
      return JSON.stringify({
        media,
        web,
        copies,
        replayBytes: audioCache.memoryBytes(),
        checked: Date.now(),
        queries: queryCounts(),
        memory: memoryRecords.report(
          installedSources.map((source) => ({ source, active: !!sourceAdapter(source) })),
          autoMix.scanRecords()
        ),
        analysis: analysisRecords(lib.data, s, active(s)?.id)
      } satisfies StorageReport)
    }
    case 'clearStorage': {
      return cleanOnce(lib, async () => {
        const { scope } = c
        const en = s.prefs.language === 'en'
        const label = storageLabels[scope][en ? 1 : 0]
        const answer = await ask({
          kind: 'settings',
          title: en ? 'Clear ' + label.toLowerCase() + '?' : '清理' + label + '？',
          description:
            scope === 'analysis'
              ? en
                ? 'Remove unused track and album measurements. Keep playing tracks, applied loudness targets, markers and tags.'
                : '删除未使用的单曲与专辑分析。保留当前曲目、已应用响度目标的分析、标记和原始标签。'
              : scope === 'all'
                ? en
                  ? 'Clear eligible audio, unused artwork, web resources and cached queries. Keep music, downloads, analysis, history and backups.'
                  : '清理可释放的转码和在线音频、闲置封面、网络资源和查询结果。保留原曲、下载、音频分析、历史及备份。'
                : en
                  ? 'Only this category will be cleared. Music, downloads, history and backups are kept.'
                  : '仅清理这一类缓存。保留原曲、下载文件、历史和备份。',
          confirm: en ? 'Clear' : '清理'
        })
        if (answer !== 'confirm') return ''
        const result: CleanupResult = { bytes: 0, files: 0, records: 0, failed: 0, web: false }
        if (scope === 'analysis') {
          result.records = analysisRecords(lib.data, s, active(s)?.id, true).removable
          if (result.records) refresh()
        }
        if (scope === 'queries' || scope === 'all') result.records = clearQueries()
        if (scope === 'all') result.records += memoryRecords.clear('lyrics')
        if (scope === 'all' || scope === 'pcm' || scope === 'images' || scope === 'streams') {
          try {
            if (scope === 'all' || scope === 'streams') result.bytes += audioCache.clearMemory()
            await inspectMedia(cache, cacheProtection(), { scope, result })
          } catch {
            result.failed++
          }
        }
        if (scope === 'web' || scope === 'all') {
          try {
            await main.webContents.session.clearCache()
            result.web = true
          } catch {
            result.failed++
          }
        }
        return JSON.stringify(result)
      })
    }
    case 'cacheUsage':
      return JSON.stringify(await cacheUsage(cache))
    case 'clearCache':
      return cleanOnce(lib, async () => {
        const en = s.prefs.language === 'en'
        const answer = await ask({
          kind: 'settings',
          title: en ? 'Clear cache?' : '清理缓存？',
          description: en
            ? 'Remove cached transcodes, online audio and search results. Downloads and original files are kept.'
            : '将清理转码、在线音频和查询缓存，保留下载文件和本地原文件。',
          confirm: en ? 'Clear cache' : '清理缓存'
        })
        if (answer !== 'confirm') return ''
        clearQueries()
        const freed = audioCache.clear() + trimCache(cache, 0, active(s)?.id)
        return (s.prefs.language === 'en' ? 'Cleared ' : '已清理 ') + (freed / 1048576).toFixed(1) + ' MiB'
      })
    default:
      throw Error('不支持的命令')
  }
}
