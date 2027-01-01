import { requireVault } from '../vault'
import { dialog, safeStorage, type BrowserWindow } from 'electron'
import { readFile, writeFile, unlink, lstat, rename } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { HomeCommand, HomeView, HomeAudio, HomeProtocol } from '../../shared/home'
import { previewPageSize, supportsRemote } from '../../shared/home'
import type { Local } from '../../shared/model'
import { HomeServer } from '../../services/library/homeServer'
import { exportNotes, exportFoliaNotes, compareNotes, notesSizeLimit } from '../../services/library/notesExchange'

async function readBounded(file: string, limit: number) {
  const info = await lstat(file)
  if (!info.isFile() || !info.size || info.size > limit) throw Error('Invalid file')
  return readFile(file)
}
export class HomeLibrary {
  private file: string
  private server?: HomeServer
  private controller?: AbortController
  private poll?: { id: string; controller: AbortController }
  private pending?: ReturnType<typeof compareNotes>
  view: HomeView
  constructor(private profile: string, private persist?: () => void) {
    this.file = join(profile, 'home-account.bin')
    this.view = {
      saved: existsSync(this.file),
      busy: false,
      items: [],
      page: 0,
      query: '',
      more: false,
      sessions: []
    }
  }
  cancel() {
    this.stopPoll()
    this.controller?.abort()
  }
  private stopPoll() {
    const poll = this.poll
    this.poll = undefined
    poll?.controller.abort()
  }
  // 定时探测只更新设备列表。任何显式操作均可抢先取消探测，不占用下载或遥控的任务槽。
  private async pollDevices(id: string, refresh: () => void) {
    const server = this.server
    if (!id || !server || this.view.busy || this.poll || !this.view.protocol || !supportsRemote(this.view.protocol)) return ''
    const poll = { id, controller: new AbortController() }
    this.poll = poll
    const signal = AbortSignal.any([poll.controller.signal, AbortSignal.timeout(12000)])
    try {
      const sessions = await server.devices(signal)
      if (this.poll === poll && this.server === server && !signal.aborted) {
        this.view.sessions = sessions
        refresh()
      }
    } catch {
      // 单次探测失败保留上一次设备列表，主动刷新仍提供完整错误反馈。
    } finally {
      if (this.poll === poll) this.poll = undefined
    }
    return ''
  }
  private previewPage(page = 0) {
    if (!this.pending) return
    const size = this.pending.size
    const current = Math.max(0, Math.min(page, Math.ceil(size / previewPageSize) - 1))
    this.view.previewTotal = size
    this.view.previewPage = current
    const rows: NonNullable<HomeView['preview']> = []
    let index = 0
    for (const [key, { item, marks, position }] of this.pending) {
      if (index++ < current * previewPageSize) continue
      const existing = item.playbackNotes?.marks ?? []
      const tags = marks.filter(m => m.moment?.kind === 'tag').length - existing.filter(m => m.moment?.kind === 'tag').length
      rows.push({
        key, title: item.title, marks: marks.length, position, localMarks: existing.length,
        current: item.playbackNotes?.position, tags, comments: marks.length - existing.length - tags
      })
      if (rows.length === previewPageSize) break
    }
    this.view.preview = rows
  }
  private dismissPreview() {
    this.pending = undefined
    this.view.preview = undefined
    this.view.previewPage = undefined
    this.view.previewTotal = undefined
    this.view.importReport = undefined
  }
  private disconnect() {
    this.server = undefined
    Object.assign(this.view, { host: undefined, protocol: undefined, folders: undefined, folder: undefined, items: [], sessions: [], page: 0, query: '', more: false })
  }
  private async store(address: string, token: string, protocol: HomeProtocol, username: string) {
    await requireVault()
    const blob = await safeStorage.encryptStringAsync(JSON.stringify({ address, token, protocol, username }))
    const tmp = this.file + '.' + randomUUID()
    await writeFile(tmp, blob, { mode: 0o600, flag: 'wx' })
    try {
      await rename(tmp, this.file)
    } finally {
      await unlink(tmp).catch(() => {})
    }
    this.view.saved = true
  }
  async run(
    c: HomeCommand,
    win: BrowserWindow,
    data: Record<string, Local>,
    refresh: () => void,
    add: (path: string, entry: HomeAudio) => Promise<void>,
    en: boolean,
    applyPosition: (id: string, time: number) => void
  ) {
    const { action, value = '' } = c
    const cn = (a: string, b: string) => (en ? b : a)
    if (action === 'pollSessions') return this.pollDevices(value, refresh)
    if (action === 'stopSessionPoll') {
      if (this.poll?.id === value) this.stopPoll()
      return ''
    }
    this.stopPoll()
    if (action === 'cancel') {
      this.cancel()
      return ''
    }
    if (this.view.busy) return ''
    const job = (this.controller = new AbortController())
    const signal = AbortSignal.any([job.signal, AbortSignal.timeout(300000)])
    this.view.busy = true
    refresh()
    try {
      if (action === 'disconnect' || action === 'forget') {
        this.disconnect()
        if (action === 'forget' && this.view.saved) {
          await unlink(this.file)
          this.view.saved = false
        }
      } else if (action === 'connect' || action === 'reconnect') {
        let address = c.address || '',
          token = c.token || '',
          protocol = c.protocol ?? 'jellyfin',
          username = c.username ?? ''
        if (action === 'reconnect') {
          await requireVault()
          const stored = JSON.parse(
            (await safeStorage.decryptStringAsync(await readBounded(this.file, 16384))).result
          )
          address = stored.address
          token = stored.token
          protocol = stored.protocol ?? 'jellyfin'
          username = stored.username ?? ''
        }
        const next = new HomeServer(address, token, protocol, username)
        await next.login(signal)
        const page = await next.browse('', 0, signal)
        signal.throwIfAborted()
        if (c.save && action === 'connect') await this.store(address, token, protocol, username)
        this.disconnect()
        this.server = next
        this.view.host = next.host
        this.view.protocol = protocol
        Object.assign(this.view, page)
      } else if (action === 'export' || action === 'exportFolia') {
        this.view.exportedNotes = undefined
        const folia = action === 'exportFolia'
        const { filePath } = await dialog.showSaveDialog(win, {
          defaultPath: folia ? 'LightMusic.folia-notes.json' : 'LightMusic-progress.json',
          filters: [{ name: folia ? 'Folia' : 'Progress', extensions: ['json'] }]
        })
        if (!filePath || signal.aborted) return ''
        const library = Object.values(data)
        const result = folia ? exportFoliaNotes(library) : undefined
        if (result && !result.count)
          return cn('没有可导出的 Folia 笔记，跳过 ', 'No compatible Folia notes. Skipped ') + result.skipped
        await writeFile(filePath, result?.data ?? exportNotes(library), { flag: 'wx', mode: 0o600 })
        if (result) this.view.exportedNotes = { count: result.count, skipped: result.skipped }
      } else if (action === 'preview') {
        const file = (
          await dialog.showOpenDialog(win, {
            properties: ['openFile'],
            filters: [{ name: 'Progress', extensions: ['json'] }]
          })
        ).filePaths[0]
        if (!file || signal.aborted) return ''
        this.dismissPreview()
        this.view.exportedNotes = undefined
        const report = { folia: false, names: [], unmatched: 0, skipped: 0 }
        const content = await readBounded(file, notesSizeLimit)
        signal.throwIfAborted()
        this.pending = compareNotes(content.toString('utf8'), Object.values(data), report)
        this.view.importReport = report
        this.previewPage()
      } else if (action === 'previewPage') {
        this.previewPage(c.page)
      } else if (action === 'dismiss') {
        this.dismissPreview()
      } else if (action === 'merge' || action === 'mergeNotes') {
        const pending = this.pending
        if (!pending || (action === 'mergeNotes' && !this.view.importReport?.folia)) return ''
        const keys = action === 'mergeNotes' ? [...pending.keys()] : [value]
        if (!keys.length) return ''
        const folia = this.view.importReport?.folia
        const selection = []
        // 修改首个书签前先校验全部选中项。
        for (const key of keys) {
          const p = pending.get(key)
          if (!p) return ''
          const n = p.item.playbackNotes
          if (data[p.item.id] !== p.item || p.before !== JSON.stringify([folia ? undefined : n?.position, n?.marks]))
            return cn('本地进度已变，请重新预览', 'Progress changed. Preview again.')
          selection.push({ key, p, notes: n, marks: n?.marks, position: n?.position })
        }
        for (const { p } of selection) {
          const notes = (p.item.playbackNotes ??= { marks: [] })
          notes.marks = p.marks
          if (!folia && p.position != null) notes.position = p.position
        }
        try {
          this.persist?.()
        } catch {
          for (const { p, notes, marks, position } of selection) {
            if (notes) {
              notes.marks = marks!
              if (position == null) delete notes.position
              else notes.position = position
            } else delete p.item.playbackNotes
          }
          return cn('笔记保存失败，本次合并已撤销。', 'Notes could not be saved. Merge rolled back.')
        }
        for (const { key, p, position } of selection) {
          pending.delete(key)
          if (!folia && p.position != null && p.position !== position) applyPosition(p.item.id, p.position)
        }
        this.previewPage(this.view.previewPage)
      } else {
        const server = this.server
        if (!server) throw Error()
        if (action === 'browse') {
          const page = c.page ?? 0
          if (page && (!this.view.more || value !== this.view.query || page !== this.view.page + 1))
            return ''
          Object.assign(this.view, await server.browse(value, page, signal))
        }
        if (action === 'folder') Object.assign(this.view, await server.folder(value, signal))
        if (action === 'sessions') this.view.sessions = await server.devices(signal)
        if (action === 'remote' && c.key) await server.control(value, c.key, signal)
        if (action === 'download') {
          const result = await server.download(value, this.profile, signal)
          await add(result.path, result.entry)
          return cn('已保存到本地音乐', 'Added to Local Music')
        }
      }
      return ''
    } catch (err) {
      if (job.signal.aborted)
        return action === 'browse' && c.page ? cn('已取消加载', 'Loading cancelled') : ''
      if (action === 'remote' && this.server && !this.server.latestSessions.some(s => s.id === value))
        return cn('该设备已离线或不再允许遥控，请刷新设备', 'This device is offline or no longer controllable. Refresh devices.')
      if (err instanceof Error && err.message === 'vault')
        return cn('系统密钥库不可用，请取消记住连接', 'Secure storage unavailable. Turn off Remember.')
      if (err instanceof Error && err.message === 'Too many bookmarks')
        return cn('文件超出 4 MiB 或 20,000 首上限，未写入。', 'Over 4 MiB or 20,000 songs. Nothing was written.')
      if (['preview', 'export', 'exportFolia'].includes(action))
        return cn(
          '请检查 JSON 格式、4 MiB 和 20,000 首上限。另存时请选择新文件名。',
          'Check the JSON format and limits of 4 MiB and 20,000 songs. Export to a new filename.'
        )
      return cn(
        '请检查媒体库类型、地址、证书、凭证和操作权限',
        'Check the library type, URL, certificate, credentials and permissions.'
      )
    } finally {
      // 命令执行前的检查可能已移除设备，即使命令被拒绝。
      if (action === 'remote' && this.server) this.view.sessions = this.server.latestSessions
      this.controller = undefined
      this.view.busy = false
      refresh()
    }
  }
}
