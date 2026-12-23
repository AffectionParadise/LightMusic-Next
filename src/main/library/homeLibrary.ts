import { dialog, safeStorage, type BrowserWindow } from 'electron'
import { readFile, writeFile, unlink, lstat, rename } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { HomeCommand, HomeView, HomeAudio, HomeProtocol } from '../../shared/home'
import type { Local } from '../../shared/model'
import { HomeServer } from '../../services/library/homeServer'
import { exportNotes, compareNotes } from '../../services/library/notesExchange'

async function readBounded(file: string, limit: number) {
  const info = await lstat(file)
  if (!info.isFile() || !info.size || info.size > limit) throw Error('Invalid file')
  return readFile(file)
}
export class HomeLibrary {
  private file: string
  private server?: HomeServer
  private controller?: AbortController
  private pending?: ReturnType<typeof compareNotes>
  view: HomeView
  constructor(private profile: string) {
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
    this.controller?.abort()
  }
  private disconnect() {
    this.server = undefined
    Object.assign(this.view, { host: undefined, protocol: undefined, folders: undefined, folder: undefined, items: [], sessions: [], page: 0, query: '', more: false })
  }
  private async vault() {
    if (
      !(await safeStorage.isAsyncEncryptionAvailable()) ||
      (process.platform === 'linux' &&
        ['basic_text', 'unknown'].includes(safeStorage.getSelectedStorageBackend()))
    )
      throw Error('vault')
  }
  private async store(address: string, token: string, protocol: HomeProtocol, username: string) {
    await this.vault()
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
          await this.vault()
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
      } else if (action === 'export') {
        const { filePath } = await dialog.showSaveDialog(win, {
          defaultPath: 'LightMusic-progress.json',
          filters: [{ name: 'Progress', extensions: ['json'] }]
        })
        if (filePath)
          await writeFile(filePath, exportNotes(Object.values(data)), { flag: 'wx', mode: 0o600 })
      } else if (action === 'preview') {
        const file = (
          await dialog.showOpenDialog(win, {
            properties: ['openFile'],
            filters: [{ name: 'Progress', extensions: ['json'] }]
          })
        ).filePaths[0]
        if (!file) return ''
        const report = { folia: false, names: [], unmatched: 0, skipped: 0 }
        this.pending = compareNotes(
          (await readBounded(file, 4194304)).toString('utf8'),
          Object.values(data),
          report
        )
        this.view.importReport = report
        this.view.preview = Array.from(this.pending, ([key, { item, marks, position }]) => ({
          key,
          title: item.title,
          marks: marks.length,
          position,
          localMarks: item.playbackNotes?.marks.length || 0,
          current: item.playbackNotes?.position
        }))
      } else if (action === 'dismiss') {
        this.pending = undefined
        this.view.preview = undefined
        this.view.importReport = undefined
      } else if (action === 'merge') {
        const p = this.pending?.get(value)
        if (!p) return ''
        const n = p.item.playbackNotes
        if (data[p.item.id] !== p.item || p.before !== JSON.stringify([n?.position, n?.marks]))
          return cn('本地进度已变，请重新预览', 'Progress changed. Preview again.')
        const previous = n?.position
        Object.assign((p.item.playbackNotes ??= { marks: [] }), { position: p.position, marks: p.marks })
        this.pending!.delete(value)
        this.view.preview = this.view.preview?.filter((r) => r.key !== value)
        // Keep a paused track from writing its old playhead over the imported position on stop.
        if (p.position != null && p.position !== previous) applyPosition(p.item.id, p.position)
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
      if (['preview', 'export'].includes(action))
        return cn(
          '请检查进度文件，另存时请选择新文件名',
          'Check the progress file and choose a new name on export.'
        )
      return cn(
        '请检查媒体库类型、地址、证书、凭证和操作权限',
        'Check the library type, URL, certificate, credentials and permissions.'
      )
    } finally {
      // The pre-command check may have removed a device, including on a rejected command.
      if (action === 'remote' && this.server) this.view.sessions = this.server.latestSessions
      this.controller = undefined
      this.view.busy = false
      refresh()
    }
  }
}
