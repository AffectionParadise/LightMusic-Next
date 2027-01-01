import { app, shell } from 'electron'
import { join } from 'node:path'
import type { Command } from '../../shared/model'
import { streamLimit } from '../../shared/storage'
import { startPreferences } from '../../core/behavior'
import type { Podcasts } from '../../services/catalogue/podcast'
import { expireEpisodes } from '../../services/library/episodeRetention'
import { registerSystemMedia } from '../integrations/systemMediaControls'
import { restoreLx } from '../integrations/lx'
import type { Library } from '../library/library'
import type { AudioCache } from '../playback/mediaBuffer'
import { proxy, trimCache } from '../system'

type Restore = {
  lib: Pick<Library, 's' | 'data' | 'later'>
  podcasts: Pick<Podcasts, 'view' | 'cleanup'>
  profile: string
  isExiting: () => boolean
  prepareDesktop: () => void
  repairTracks: () => Promise<void>
}

// 每个异步边界都可能与退出保存交错。清理过程本身在回收文件前也要确认仍然有效。
export async function restoreMedia({ lib, podcasts, profile, isExiting, prepareDesktop, repairTracks }: Restore) {
  const s = lib.s
  if (isExiting()) return
  s.podcasts = podcasts.view()
  if (podcasts.cleanup) {
    const days = s.podcasts?.retentionDays
    await expireEpisodes(profile, s, lib.data, (file) => shell.trashItem(file),
      () => !isExiting() && podcasts.cleanup && s.podcasts?.retentionDays === days, days)
    if (isExiting()) return
    lib.later()
  }
  prepareDesktop()
  await restoreLx(profile, s)
  if (!isExiting()) await repairTracks()
}

export function applyStartupPreferences(lib: Library, audioCache: Pick<AudioCache, 'setLimit'>, cache: string) {
  const s = lib.s
  startPreferences(s.prefs)
  audioCache.setLimit(streamLimit(s.prefs))
  if (s.prefs.startup !== 'restore') s.mini = s.prefs.startup === 'mini'
  lib.setDownloadFolders(lib.folder || join(app.getPath('downloads'), 'LightMusic'), lib.videoFolder)
  proxy(s.prefs.proxy)
  if (s.prefs.cachePolicy === 'trim') trimCache(cache, s.prefs.cacheLimit)
}

type Controls = {
  lib: Pick<Library, 's' | 'later'>
  isExiting: () => boolean
  command: (action: Command) => Promise<string>
  mediaStartup: { sync: (enabled: boolean) => boolean }
  notify: () => void
}

export function startSystemControls({ lib, isExiting, command, mediaStartup, notify }: Controls) {
  const s = lib.s
  if (s.mediaBackend !== 'starting') {
    s.smtcSaveFailed = !mediaStartup.sync(s.prefs.nativeSmtc)
    return
  }
  return registerSystemMedia(
    () => s,
    (action) => { if (!isExiting()) void command(action) },
    (status) => {
      if (isExiting()) return
      s.mediaBackend = status
      if (status === 'failed') {
        s.prefs.nativeSmtc = false
        s.smtcSaveFailed = !mediaStartup.sync(false)
        lib.later()
      }
      notify()
    }
  )
}
