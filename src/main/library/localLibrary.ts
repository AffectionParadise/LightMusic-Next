import { watch, type FSWatcher } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { dialog, type BrowserWindow } from 'electron'
import { appendUnique } from '../../core/lists'
import { compileRules, subfolder } from '../../services/library/folderRules'
import {
  emptyFolder,
  type LocalCommand,
  type LocalReport,
  type WatchState
} from '../../shared/localLibrary'
import { ask } from '../decision'
import { scan } from '../playback/media'
import { catalogs, managingFolders, scanOptions } from './catalogs'
import { editIgnore } from './editIgnore'
import { MetadataFill } from './metadataFill'
import type { Library } from './library'

type ScanBatch = { timer?: NodeJS.Timeout; started?: number }
type Monitor = ScanBatch & { dirty?:Set<string>; state: WatchState; watcher?: FSWatcher }

// Debounce small copies, but never let a stream of watcher events postpone
// the first scan forever. Each root owns its own monotonic deadline.
export function scheduleFolderScan(batch: ScanBatch, enqueue: () => void) {
  const now = performance.now()
  batch.started ??= now
  clearTimeout(batch.timer)
  batch.timer = setTimeout(() => {
    batch.started = undefined
    batch.timer = undefined
    enqueue()
  }, Math.max(0, Math.min(1000, 20000 - (now - batch.started))))
}
export class LocalLibrary {
  readonly fill: MetadataFill
  private monitors = new Map<string, Monitor>()
  private queued = new Set<string>()
  private active?: AbortController
  private changing = false
  private selectedRule?: {id:string;file:string}
  private closed = false
  constructor(
    private lib: Library,
    private cache: string,
    private refresh: () => void,
    search: ConstructorParameters<typeof MetadataFill>[1]
  ) {
    this.fill = new MetadataFill(lib, search, refresh)
  }
  private detach() {
    this.active?.abort()
    this.queued.clear()
    for (const monitor of this.monitors.values()) {
      clearTimeout(monitor.timer)
      monitor.watcher?.close()
    }
    this.monitors.clear()
  }
  close() {
    this.closed = true
    this.selectedRule = undefined
    this.detach()
    this.fill.stop()
  }
  sync() {
    this.detach()
    if (this.closed) return
    for (const [id, path] of this.lib.catalogs) {
      if (!this.lib.folderSettings[id]?.watch) continue
      const monitor: Monitor = { state: 'starting' }
      this.monitors.set(id, monitor)
      void this.attach(id, path, monitor)
    }
  }
  private async available(id: string, path: string) {
    const dir = await realpath(path).catch(() => undefined)
    return (
      !!dir &&
      catalogs([dir]).has(id) &&
      (await stat(dir).then(
        (s) => s.isDirectory(),
        () => false
      ))
    )
  }
  private async attach(id: string, path: string, monitor: Monitor) {
    const ok = await this.available(id, path)
    if (this.monitors.get(id) !== monitor) return
    if (!ok) {
      monitor.state = 'offline'
      return
    }
    try {
      const watcher = watch(
        path,
        { recursive: this.lib.folderSettings[id]?.scan?.recursive ?? this.lib.s.prefs.recursive, persistent: false },
        (_event, file) => {
          if (
            file &&
            /\.[a-z\d]{1,12}$/i.test(file) &&
            !/\.(aiff?|m4[av]|mp[34]|wav|flac|ogg|opus|aac|webm|mkv|mov|flv|m3u8|foliaignore|cue|jpe?g|webp|png|lrc|srt|vtt|ttml|ass)$/i.test(file)
          )
            return
          if(file&&/\.(cue|jpe?g|webp|png|lrc|srt|vtt|ttml|ass)$/i.test(file))
            (monitor.dirty??=new Set()).add(dirname(join(path,file)).toLowerCase())
          this.schedule(id, monitor)
        }
      )
      monitor.watcher = watcher
      monitor.state = 'watching'
      watcher.on('error', () => {
        watcher.close()
        clearTimeout(monitor.timer)
        monitor.state = 'error'
        this.queued.delete(id)
      })
      this.schedule(id, monitor)
    } catch {
      monitor.state = 'error'
    }
  }
  private schedule(id: string, monitor: Monitor) {
    scheduleFolderScan(monitor, () => {
      if (this.monitors.get(id) !== monitor) return
      this.queued.add(id)
      void this.drain()
    })
  }
  private async drain() {
    if (this.active || this.closed) return
    const id = this.queued.values().next().value
    if (!id) return
    this.queued.delete(id)
    const monitor = this.monitors.get(id)
    const { lib } = this
    const dir = lib.catalogs.get(id)
    if (!dir || !monitor) return
    if (managingFolders(lib)) {
      this.schedule(id, monitor)
      void this.drain()
      return
    }
    const task = (this.active = new AbortController())
    const current = () =>
      !task.signal.aborted && this.monitors.get(id) === monitor && lib.catalogs.get(id) === dir
    monitor.state = 'scanning'
    try {
      if (!(await this.available(id, dir))) {
        monitor.state = 'offline'
        monitor.watcher?.close()
        return
      }
      if (!current()) return
      const list = lib.s.lists.find((l) => l.id === 'local')
      if (!list) return
      const dirty=monitor.dirty
      monitor.dirty=undefined
      const known: Record<string, [number, number]> = {}
      for (const key of list.ids) {
        const t = lib.data[key]
        if (t?.path && !t.missing && t.bytes != null && t.modified != null && !dirty?.has(dirname(t.path).toLowerCase()) && subfolder(dir, t.path))
          known[key] = [t.bytes, t.modified]
      }
      const tracks = (await scan([dir], lib.s.prefs, this.cache, {
        ...scanOptions(lib),
        known,
        signal: task.signal
      })).filter(t=>!lib.excludedMusic.has(t.id))
      if (!current() || !lib.s.lists.includes(list)) return
      if (managingFolders(lib)) {
        this.schedule(id, monitor)
        return
      }
      if (tracks.length) {
        lib.add(tracks)
        list.ids = appendUnique(
          list.ids,
          tracks.map((t) => t.id)
        )
        this.refresh()
      }
    } catch {
      if (current()) monitor.state = 'error'
    } finally {
      if (monitor.state === 'scanning') monitor.state = 'watching'
      this.active = undefined
      void this.drain()
    }
  }
  private report(): LocalReport {
    const { lib } = this
    const folders: LocalReport['folders'] = {}
    for (const id of lib.catalogs.keys())
      folders[id] = {
        ...(lib.folderSettings[id] ?? emptyFolder()),
        state: this.monitors.get(id)?.state ?? 'off',
        last: lib.scans[id]
      }
    return { ...this.fill.overview(), folders }
  }
  async command(c: Exclude<LocalCommand, {type:'musicImport'}>, main: BrowserWindow) {
    const { lib } = this
    const en = lib.s.prefs.language === 'en'
    const tr = (a: string, b: string) => (en ? b : a)
    if (c.type === 'librarySettings') {
      if (c.action === 'review') return this.fill.review()
      if (c.action === 'status') return JSON.stringify(this.report())
      if (c.action === 'retry') this.sync()
      else if (c.action === 'stop') {
        this.fill.stop()
        this.refresh()
      } else return this.fill.request(c.action === 'restore')
      return ''
    }
    const roots = lib.catalogs
    if (this.changing || managingFolders(lib))
      return tr('正在管理目录，请稍后重试。', 'A folder operation is pending.')
    this.changing = true
    try {
      if (c.type === 'catalogFile') {
        const dir = roots.get(c.id)
        if (!dir || !(await this.available(c.id, dir))) return ''
        const valid = () => roots === lib.catalogs && !this.closed && !managingFolders(lib)
        if (c.action === 'choose') {
          const pick = await dialog.showOpenDialog(main, { defaultPath: dir, properties: ['openDirectory'] })
          if (pick.canceled || !pick.filePaths[0] || !valid()) return '{}'
          const target = await realpath(pick.filePaths[0]).catch(() => undefined)
          const name = target && subfolder(dir, target)
          if (!name || name.length > 2035 || name.includes('\\'))
            return JSON.stringify({error: tr('请选择此音乐目录内的子目录。', 'Choose a subfolder of this music folder.')})
          const file = name + '/.foliaignore'
          this.selectedRule = { id: c.id, file }
          const result = await editIgnore(lib, dir, {...c,action:'read',file}, valid, this.selectedRule)
          return JSON.stringify({...result,file})
        }
        const result = await editIgnore(lib, dir, c, valid, this.selectedRule)
        if (result.saved) {
          this.sync()
          this.refresh()
        }
        return JSON.stringify(result)
      }
      if (c.type === 'catalogWatch') {
        const entries = [...roots].filter(
          ([id]) => (!c.id || id === c.id) && !!lib.folderSettings[id]?.watch !== c.enabled
        )
        if (!entries.length) return ''
        if (c.enabled) {
          const answer = await ask({
            kind: 'settings',
            title: tr('启用目录监听？', 'Watch these folders?'),
            description: tr(
              '启动和文件变化时自动收录新曲目并更新标签。不会删除原文件或移除离线曲目。',
              'Scan at startup and after changes. Adds songs and refreshes tags. Keeps files and offline tracks.'
            ),
            items: entries.map(([, dir]) => ({ title: basename(dir), detail: dir })),
            confirm: tr('启用监听', 'Watch')
          })
          if (answer !== 'confirm' || lib.catalogs !== roots || this.closed) return ''
        }
        for (const [id] of entries)
          lib.folderSettings[id] = { ...(lib.folderSettings[id] ?? emptyFolder()), watch: c.enabled }
      } else {
        const dir = roots.get(c.id)
        if (!dir) return ''
        const options = lib.folderSettings[c.id] ?? emptyFolder()
        if (c.type === 'catalogDefaults') delete options.scan
        else if (c.type === 'catalogRules') {
          try {
            compileRules(c.rules)
          } catch {
            return tr('规则无效，请检查格式和长度。', 'Invalid rules. Check syntax and length.')
          }
          options.rules = c.rules
        } else if (c.restore !== undefined) {
          options.ignored = options.ignored.filter((folder) => folder !== c.restore)
        } else {
          if (options.ignored.length >= 128)
            return tr('已达 128 个子目录上限。', 'Limit of 128 subfolders reached.')
          if (!(await this.available(c.id, dir))) return tr('目录不可用。', 'Folder unavailable.')
          const pick = await dialog.showOpenDialog(main, {
            defaultPath: dir,
            properties: ['openDirectory']
          })
          if (pick.canceled || !pick.filePaths[0]) return ''
          const target = await realpath(pick.filePaths[0]).catch(() => undefined)
          const name = target && subfolder(dir, target)
          if (!name || name.length > 2048 || name.includes('\\'))
            return tr('请选择此音乐目录内的子目录。', 'Choose a subfolder of this music folder.')
          if (roots !== lib.catalogs || this.closed) return ''
          options.ignored = [...new Set([...options.ignored, name])]
        }
        lib.folderSettings[c.id] = options
        delete lib.scans[c.id]
      }
      this.sync()
      this.refresh()
      if(c.type==='catalogDefaults')return tr('已恢复全局扫描条件','Using global scan settings')
      return c.type === 'catalogWatch'
        ? ''
        : tr('忽略规则已保存，已收录曲目不变。', 'Rules saved. Existing tracks are kept.')
    } finally {
      this.changing = false
    }
  }
}
