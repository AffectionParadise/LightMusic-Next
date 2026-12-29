import { Notification, shell, type BrowserWindow } from 'electron'
import { active } from '../../shared/model'
import type { PlaybackSession } from '../playback/session'
import type { Library } from '../library/library'
import type { DownloadProgress } from './progress'
import { Downloads } from './downloads'

type Options = {
  lib: Library
  refresh: () => void
  playback: Pick<PlaybackSession, 'replacement'>
  mainWindow: () => BrowserWindow | undefined
  isExiting: () => boolean
  downloadProgress: Pick<DownloadProgress, 'update'>
}

// 只有当前录音可以提供播放线索，传输仍须独立取得下载许可。
export function createDownloadQueue({ lib, refresh, playback, mainWindow, isExiting, downloadProgress }: Options) {
  const s = lib.s
  return new Downloads(
    lib,
    refresh,
    (track) =>
      active(s)?.id === track.id
        ? {
            duration: track.duration || (!playback.replacement ? s.duration : 0),
            replacement: playback.replacement,
            quality: s.actualQuality
          }
        : undefined,
    () => mainWindow()?.webContents,
    () => {
      if (isExiting()) return
      if (s.prefs.downloadAfter === 'folder') void shell.openPath(lib.folder)
      if (s.prefs.downloadAfter === 'notify' && Notification.isSupported())
        new Notification({
          title: 'LightMusic',
          body: s.prefs.language === 'en' ? 'Download queue finished' : '下载队列已结束'
        }).show()
    },
    process.env.LIGHTMUSIC_LEGACY_PROGRESS === '1' ? undefined : (job) => downloadProgress.update(job)
  )
}
