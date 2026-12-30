import { type BrowserWindow, dialog, shell } from 'electron'
import fs from 'node:fs'
import { extname } from 'node:path'
import type { Command } from '../../shared/model'
import { canManage } from '../../shared/downloadCenter'
import { acceptsJob } from '../../shared/download'
import { isLyricFormat } from '../../shared/lyricFiles'
import type { DownloadAction } from '../commandGroups'
import type { PlaybackIntent } from '../playback/requestIdentity'
import { ask } from '../decision'
import type { Library } from '../library/library'
import { scan } from '../playback/localConversion'
import type { Downloads } from './downloads'

export function createDownloadActions({
  lib, cache, downloads, command, beginPlayback, refresh, finishCommand, isExiting, mainWindow
}: {
  lib: Pick<Library, 's' | 'published' | 'add' | 'folder' | 'videoFolder' | 'setDownloadFolders'>
  cache: string
  downloads: Pick<Downloads, 'completed' | 'operations' | 'enqueue' | 'remove' | 'batch' | 'hold' |
    'relink' | 'reveal' | 'add' | 'retry'>
  command: (c: Command, fromDownload?: boolean) => Promise<string>
  beginPlayback: () => PlaybackIntent
  refresh: () => void
  finishCommand: () => string
  isExiting: () => boolean
  mainWindow: () => BrowserWindow
}) {
  const s = lib.s
  const readFiles = (paths: string[]) => scan(paths, { ...s.prefs, recursive: false, minimum: 0 }, cache)

  async function playDownload(id: string) {
    const request = beginPlayback()
    const path = await downloads.completed(id)
    if (request.stale()) return ''
    const unavailable = s.prefs.language === 'en' ? 'Download moved or unavailable' : '下载文件已移走或不可用'
    if (!path || isLyricFormat(extname(path).slice(1).toLowerCase())) return unavailable
    const [local] = await readFiles([path])
    if (request.stale()) return ''
    if (!local?.path || lib.published[id] !== path || local.path.toLowerCase() !== path.toLowerCase()) return unavailable
    lib.add([local])
    return command({ type: 'play', ids: [local.id], session: request.session, doubleClick: true }, true)
  }

  return async function downloadAction(c: DownloadAction, main: BrowserWindow): Promise<string> {
    if (c.type === 'queueDownloads') {
      try {
        return await downloads.enqueue(c)
      } finally {
        if (!isExiting()) refresh()
      }
    }
    if (c.type === 'downloadCenter') {
      try {
        const op = c.operation
        if (op === 'offline' || op === 'append' || op === 'addTo') {
          const request = op === 'offline' ? beginPlayback() : undefined
          const stale = request?.stale ?? isExiting
          const keys = c.jobIds ? new Set(c.jobIds) : null
          const chosen = s.jobs.filter((j) => (!keys || keys.has(j.id)) && canManage(j, op))
          const paths = new Map<string, string>()
          for (const j of chosen) {
            const path = await downloads.completed(j.id)
            if (stale()) return ''
            if (path) paths.set(path, j.id)
          }
          if (!paths.size) return s.prefs.language === 'en' ? 'No linked media' : '没有可播放的关联文件'
          const rows = await readFiles([...paths.keys()])
          const valid = rows.filter(
            (t) => t.path && paths.has(t.path) && lib.published[paths.get(t.path)!] === t.path
          )
          if (!valid.length || stale()) return ''
          const audio = valid.filter((t) => !t.video)
          const media = op === 'offline' && audio.length ? audio : valid
          if (op === 'addTo' && !s.lists.some(l => l.id !== 'local' && l.id === c.target)) return ''
          lib.add(media)
          const ids = media.map((t) => t.id)
          if (op === 'addTo') return command({ type: 'addTo', ids, list: c.target }, true)
          if (op === 'append') return command({ type: 'append', ids }, true)
          return command({ type: 'play', ids, session: request?.session })
        }
        return await downloads.operations(c)
      } catch (error) {
        if (isExiting()) return ''
        return (error as NodeJS.ErrnoException)?.code === 'EEXIST'
          ? s.prefs.language === 'en'
            ? 'Choose a new file name'
            : '文件已存在，请选择新文件名'
          : s.prefs.language === 'en'
            ? 'Check file format and permissions'
            : '操作失败，请检查文件格式和读写权限'
      } finally {
        if (!isExiting()) refresh()
      }
    }
    if (c.type === 'manageJobs' || c.type === 'clearJobs' || c.type === 'retryJobs') {
      const action = c.type === 'manageJobs' ? c.action : c.type === 'clearJobs' ? 'remove' : 'retry'
      const ids = c.type === 'manageJobs' && c.jobIds ? new Set(c.jobIds) : undefined
      const selected = s.jobs.filter((j) => (!ids || ids.has(j.id)) && acceptsJob(j, action))
      if (!selected.length) return ''
      if (action === 'remove') {
        const message = await downloads.remove(selected)
        if (!isExiting()) refresh()
        return message
      }
      if (!ids || selected.length > 1) {
        const en = s.prefs.language === 'en'
        const cancel = action === 'cancel'
        const label = cancel ? (en ? 'Cancel downloads' : '取消下载') : en ? 'Retry' : '重试'
        const answer = await ask({
          kind: action,
          title: en
            ? (cancel ? 'Cancel ' : 'Retry ') + selected.length + ' downloads?'
            : (cancel ? '取消 ' : '重试 ') + selected.length + ' 个下载任务？',
          description: cancel
            ? en
              ? 'You can download these items again later.'
              : '停止所选任务，之后可以重新下载。'
            : en
              ? 'Restart interrupted and failed downloads.'
              : '重新下载已中断或失败的任务。',
          items: selected.map((j) => ({ title: j.title })),
          danger: cancel,
          cancel: cancel ? (en ? 'Keep downloading' : '继续下载') : undefined,
          confirm: label
        })
        if (answer !== 'confirm' || isExiting()) return ''
        // 同编号的下载可在确认期间被替换。仅操作用户看过、仍符合条件的原任务。
        const current = new Set(s.jobs)
        if (selected.some(job => !current.has(job) || !acceptsJob(job, action))) return ''
      }
      if (action === 'cancel') downloads.hold(selected, true)
      else downloads.batch(action, selected)
      refresh()
      return ''
    }
    switch (c.type) {
      case 'downloadLyric':
        await downloads.enqueue({ type: 'queueDownloads', ids: [c.id], lyrics: true })
        break
      case 'playDownload':
        return playDownload(c.id)
      case 'relinkFolder':
        return downloads.relink()
      case 'relinkDownload':
        return downloads.relink(c.id)
      case 'showDownload':
        return downloads.reveal(c.id)
      case 'downloadAlternative':
        downloads.add(c.id, 'music', true)
        break
      case 'download':
        await downloads.enqueue({ type: 'queueDownloads', ids: [c.id] })
        break
      case 'retry':
        downloads.retry(c.id)
        break
      case 'cancel':
        downloads.hold(
          s.jobs.filter((j) => j.id === c.id),
          true
        )
        break
      case 'defaultVideoFolder':
        lib.setDownloadFolders(lib.folder, '')
        break
      case 'chooseVideoFolder':
      case 'chooseFolder': {
        const result = await dialog.showOpenDialog(main, {
          properties: ['openDirectory', 'createDirectory']
        })
        if (isExiting() || mainWindow() !== main || main.isDestroyed()) return ''
        if (!result.canceled && result.filePaths[0]) {
          const path = result.filePaths[0]
          if (c.type === 'chooseFolder') lib.setDownloadFolders(path, lib.videoFolder)
          else lib.setDownloadFolders(lib.folder, path)
        }
        break
      }
      case 'videoFolder':
      case 'downloadFolder': {
        const folder = (c.type === 'videoFolder' && lib.videoFolder) || lib.folder
        await fs.promises.mkdir(folder, { recursive: true })
        return isExiting() ? '' : shell.openPath(folder)
      }
    }
    return isExiting() ? '' : finishCommand()
  }
}
