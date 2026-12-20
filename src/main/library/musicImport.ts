import { dialog, type BrowserWindow } from 'electron'
import { realpath } from 'node:fs/promises'
import { appendUnique } from '../../core/lists'
import type { ImportState, LocalCommand } from '../../shared/localLibrary'
import { emptyFolder } from '../../shared/localLibrary'
import { catalogs, managingFolders, scanOptions, setCatalogs } from './catalogs'
import type { Library } from './library'
import { scan } from '../playback/media'

const initial = (): ImportState => ({ state: 'idle', scanned: 0, added: 0, skipped: 0, failed: 0 })
// Stage a full import until the worker completes. Cancellation never commits a partial list.
export class MusicImport {
  private status = initial()
  private active?: AbortController
  private readonly pause = new Int32Array(new SharedArrayBuffer(4))
  stop() {
    this.active?.abort()
    Atomics.store(this.pause, 0, 0)
    Atomics.notify(this.pause, 0)
  }
  async command(
    c: Extract<LocalCommand, { type: 'musicImport' }>,
    main: BrowserWindow,
    lib: Library,
    cache: string,
    commit: () => void
  ) {
    const state = this.status
    const en = lib.s.prefs.language === 'en'
    if (c.action === 'status') return JSON.stringify(state)
    if (c.action === 'dismiss' && !this.active) this.status = initial()
    if (c.action === 'cancel') this.stop()
    if (c.action === 'pause' && state.state === 'running') {
      Atomics.store(this.pause, 0, 1)
      state.state = 'paused'
    }
    if (c.action === 'resume' && state.state === 'paused') {
      Atomics.store(this.pause, 0, 0)
      Atomics.notify(this.pause, 0)
      state.state = 'running'
    }
    if (c.action !== 'start') return ''
    if (this.active || managingFolders(lib))
      return en ? 'An import is already running' : '已有目录任务正在进行'
    const list = lib.s.lists.find((l) => l.id === 'local')
    if (!list) return ''
    const task = (this.active = new AbortController())
    const roots = lib.catalogs
    const job = (this.status = { ...initial(), state: 'picking' } as ImportState)
    try {
      const { filePaths, canceled } = await dialog.showOpenDialog(main, {
        properties: ['openDirectory', 'multiSelections']
      })
      if (canceled || !filePaths.length || task.signal.aborted) {
        job.state = 'idle'
        return ''
      }
      const paths = [
        ...new Set(await Promise.all(filePaths.map((path) => realpath(path).catch(() => path))))
      ]
      const { recursive, minimum, audioOnly, register, watch } = c.options
      const selected = catalogs(paths)
      if (
        register &&
        (selected.size !== paths.length || new Set([...roots.keys(), ...selected.keys()]).size > 256)
      ) {
        job.state = 'error'
        return en ? 'Select up to 256 local subfolders' : '请选取本机子目录，登记总数不能超过 256 个'
      }
      job.state = 'running'
      const rows = (
        await scan(paths, { ...lib.s.prefs, recursive, minimum }, cache, {
          ...scanOptions(lib),
          signal: task.signal,
          pause: this.pause.buffer as SharedArrayBuffer,
          audioOnly,
          progress: (p) => Object.assign(job, p)
        })
      ).filter((t) => !lib.excludedMusic.has(t.id))
      task.signal.throwIfAborted()
      if (roots !== lib.catalogs || !lib.s.lists.includes(list) || managingFolders(lib))
        throw Error('Changed')
      const next = appendUnique(
        list.ids,
        rows.map((t) => t.id)
      )
      job.added = next.length - list.ids.length
      job.skipped = Math.max(0, job.scanned - job.added)
      lib.add(rows)
      list.ids = next
      if (register) {
        setCatalogs(lib, [...roots.values(), ...paths])
        for (const id of selected.keys()) {
          const existing = lib.folderSettings[id] ?? emptyFolder()
          lib.folderSettings[id] = {
            ...existing,
            watch: watch || existing.watch,
            scan: { recursive, minimum, audioOnly }
          }
        }
      }
      job.state = 'done'
      commit()
      return en ? 'Imported · ' + job.added : '导入完成 · 新增 ' + job.added + ' 首'
    } catch {
      job.state = task.signal.aborted ? 'cancelled' : 'error'
      return task.signal.aborted
        ? ''
        : en
          ? 'Could not complete import. Retry.'
          : '导入未完成，请检查目录后重试'
    } finally {
      this.active = undefined
      Atomics.store(this.pause, 0, 0)
    }
  }
}
