import { requireVault } from '../vault'
import { responseBytes } from '../../services/media/remote'
import { safeStorage } from 'electron'
import { subsonicPath } from '../../services/library/homeCatalog'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { writeFile, readFile, lstat, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { saveHomeAudio } from '../../services/library/homeServer'
import { foliaVisual, foliaVisualData, visualSettings } from './foliaArchive'
import { isDeepStrictEqual } from 'node:util'
import type { Account, AccountState, ConnectionAction, ImportedSong } from '../../shared/connections'
import { navidrome } from './navidrome'
import { NavidromeAudio } from './navidromeAudio'
import { ServerPlayback } from './serverPlayback'
import { FoliaMirror } from './foliaMirror'
import { FoliaStartup } from './foliaStartup'
import type { Prefs } from '../../shared/model'
import catalog from '../../shared/catalog.json'
import { ask } from '../decision'

type Auth = { address: string; secret: string; username: string }
type Dict = Record<string, unknown>
function dict(input: unknown): Dict {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('badData')
  return input as Dict
}
const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 255) : '')
export function serverAddress(raw: string) {
  const url = new URL(raw.trim())
  if (url.username || url.password || url.hash || url.search || !url.hostname) throw Error('address')
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  )
    throw Error('address')
  return url.href.replace(/\/+$/, '')
}
async function request(
  target: Account,
  auth: Auth,
  resource: string,
  signal: AbortSignal,
  params: Record<string, string> = {},
  payload?: unknown
) {
  const sync = target === 'sync'
  const base = serverAddress(auth.address)
  const headers: Record<string, string> = {}
  let path = '/' + resource
  if (sync) {
    headers.Authorization = 'Bearer ' + auth.secret
    if (payload) headers['Content-Type'] = 'application/json'
  } else {
    path = '/' + subsonicPath(resource, auth.username, auth.secret, params)
  }
  const response = await fetch(base + path, {
    redirect: 'error',
    signal,
    headers,
    method: payload ? (resource.startsWith('themes/') ? 'POST' : 'PUT') : 'GET',
    body: payload ? JSON.stringify(payload) : undefined
  })
  if (!response.ok) {
    await response.body?.cancel()
    if (sync && resource === 'themes/manifest' && [404, 405].includes(response.status))
      return new Response(null, { status: 204 })
    throw Error(response.status === 401 || response.status === 403 ? 'auth' : 'server')
  }
  return response
}
async function json(response: Response, limit = 1048576) {
  if (response.status === 204) return null
  return JSON.parse((await responseBytes(response, limit)).toString('utf8')) as unknown
}
function library(auth: Auth, signal: AbortSignal) {
  return navidrome((name, params, cancel) => request('navidrome', auth, name, cancel, params), signal)
}
async function syncVisual(
  auth: Auth,
  upload: boolean,
  readPrefs: () => Prefs,
  signal: AbortSignal,
  apply: (patch: Partial<Prefs>) => void
) {
  const prefs = readPrefs()
  const previous = structuredClone(foliaVisualData(prefs))
  const raw = await json(await request('sync', auth, 'settings', signal))
  const data = raw === null ? {} : dict(dict(raw).data)
  if (raw !== null && dict(raw).schemaVersion !== 1) throw Error('badData')
  const en = prefs.language === 'en'
  if (upload && prefs.style === 'normal') throw Error('style')
  const mode = upload ? prefs.style : str(data.visualizerMode)
  const style = catalog.styles.find((s) => s.id === mode && s.id !== 'normal')
  if (!style) throw Error('style')
  const action = upload ? (en ? 'Upload' : '上传') : en ? 'Apply' : '应用'
  const updated = raw && str(dict(raw).updatedAt)
  const when = typeof updated === 'string' && Number.isFinite(Date.parse(updated))
    ? '\n' + (en ? 'Server updated ' : '服务器更新时间 ') + new Date(updated).toLocaleString() : ''
  const confirm = await ask(
    {
      kind: 'settings',
      title: en ? action + ' visual settings?' : '确认' + action + '视觉设置？',
      description:
        (en ? 'Style, scale, opacity, subtitles, background, shuffle pool and beat effects · ' :
          '歌词效果、缩放、不透明度、字幕、背景、随机候选与动感强度 · ') +
        mode +
        '\n' +
        new URL(auth.address).host + when,
      confirm: action
    },
    signal
  )
  if (confirm !== 'confirm') return false
  signal.throwIfAborted()
  if (!isDeepStrictEqual(previous, foliaVisualData(readPrefs()))) throw Error('busy')
  if (upload) {
    const latest = await json(await request('sync', auth, 'settings', signal))
    if (!isDeepStrictEqual(latest, raw)) throw Error('busy')
    const result = await request(
      'sync',
      auth,
      'settings',
      signal,
      {},
      {
        schemaVersion: 1,
        updatedAt: new Date().toISOString(),
        data: foliaVisualData(prefs, data)
      }
    )
    await result.body?.cancel()
  } else {
    const patch = foliaVisual(readPrefs(), { schemaVersion: 1, data: visualSettings.parse(data) })
    if (!patch.style) throw Error('badData')
    apply(patch)
  }
  return true
}

export class Accounts {
  private readonly audio = new NavidromeAudio()
  stream(id: string, req: Request) {
    return this.audio.read(this.view.navidrome.server?.stream === false ? undefined : this.auth.navidrome, id, req)
  }
  private startup: FoliaStartup
  private started = false
  private mirror = new FoliaMirror()
  private reporter?: ServerPlayback
  tick(state: import('../../shared/model').State) { this.reporter?.tick(state) }
  stopReporting() {
    this.reporter?.clear()
    this.reporter = undefined
  }
  private trail: Pick<AccountState, 'items' | 'library'>[] = []
  private tasks: Partial<Record<Account, AbortController>> = {}
  private auth: Partial<Record<Account, Auth>> = {}
  view: Record<Account, AccountState>
  constructor(
    private profile: string,
    private prefs: () => Prefs,
    private apply: (patch: Partial<Prefs>) => void,
    private add: (path: string, item: ImportedSong) => Promise<void>,
    private listen?: (song: import('../../shared/model').Local) => Promise<void>
  ) {
    this.startup = new FoliaStartup(join(profile, 'integration-sync-startup.bin'))
    this.view = { navidrome: this.empty('navidrome'), sync: this.empty('sync') }
  }
  private file(target: Account) {
    return join(this.profile, 'integration-' + target + '.bin')
  }
  private empty(k: Account) {
    return { saved: existsSync(this.file(k)), busy: false, ...(k === 'sync' && { startupThemes: this.startup.enabled }) }
  }
  private async save(target: Account, a: Auth) {
    await requireVault()
    const file = this.file(target),
      tmp = file + '.' + randomUUID()
    const blob = await safeStorage.encryptStringAsync(JSON.stringify(a))
    try {
      await writeFile(tmp, blob, { mode: 0o600, flag: 'wx' })
      await rename(tmp, file)
    } finally {
      await unlink(tmp).catch(() => {})
    }
  }
  private async read(target: Account, startup = false) {
    await requireVault()
    const file = this.file(target),
      info = await lstat(file)
    if (!info.isFile() || info.size > 32768) throw Error('vault')
    const blob = await readFile(file)
    if (startup) await this.startup.check(blob)
    const a = dict(JSON.parse((await safeStorage.decryptStringAsync(blob)).result))
    if (typeof a.address !== 'string' || typeof a.secret !== 'string' || typeof a.username !== 'string')
      throw Error('vault')
    return { blob, auth: { address: serverAddress(a.address), secret: a.secret, username: a.username } }
  }
  async start() {
    if (this.started) return
    this.started = true
    const { saved, startupThemes, host } = this.view.sync
    if (!saved || !startupThemes || host || this.tasks.sync) return
    try {
      await this.run({ type: 'reconnect', target: 'sync' }, true)
      await this.themeSession().refresh()
    } catch {
      this.view.sync.startupFailed = true
    }
  }
  stop() {
    this.stopReporting()
    this.audio.reset()
    for (const controller of Object.values(this.tasks)) controller?.abort()
    this.auth = {}
    this.mirror = new FoliaMirror()
    this.trail = []
  }
  themeSession() {
    const auth = this.auth.sync
    if (!auth) throw Error('auth')
    const transaction = async <T>(run: (signal: AbortSignal) => Promise<T>) => {
      if (this.auth.sync !== auth || this.tasks.sync) throw Error('busy')
      const task = (this.tasks.sync = new AbortController())
      this.view.sync.busy = true
      try {
        const signal = AbortSignal.any([task.signal, AbortSignal.timeout(30000)])
        const result = await run(signal)
        signal.throwIfAborted()
        return result
      } finally {
        this.view.sync.busy = false
        delete this.tasks.sync
      }
    }
    const post = (resource: 'themes/get' | 'themes/put', body: unknown) => transaction(async signal => {
      const res = await request('sync', auth, resource, signal, {}, body)
      if (resource === 'themes/put') {
        const result = dict(await json(res))
        const sent = dict(body).themes
        if (result.ok !== true || !Array.isArray(sent) ||
            (result.savedCount !== undefined && result.savedCount !== sent.length)) throw Error('badData')
        return []
      }
      const themes = dict(await json(res)).themes
      if (!Array.isArray(themes) || themes.length > 1024) throw Error('badData')
      return themes as unknown[]
    })
    const refresh = async () => {
      const rows = await transaction(signal => this.mirror.refresh(async (resource, body) =>
        json(await request('sync', auth, resource, signal, {}, body), 4 * 1024 * 1024)))
      this.view.sync.cachedThemes = rows.length
      this.view.sync.startupFailed = false
      return rows
    }
    return { host: new URL(auth.address).host, post, refresh }
  }
  async run(c: ConnectionAction, startup = false) {
    const k =
      c.type === 'browse' || c.type === 'library' || c.type === 'libraryBack' || c.type === 'import' ||
        c.type === 'listen' || c.type.startsWith('server')
        ? 'navidrome'
        : c.type === 'push' || c.type === 'pull'
          ? 'sync'
          : 'target' in c
            ? c.target
            : null
    if (k !== 'navidrome' && k !== 'sync') throw Error('invalid')
    if (c.type === 'cancel') {
      this.tasks[k]?.abort()
      return
    }
    if (this.tasks[k]) throw Error('busy')
    const job = (this.tasks[k] = new AbortController())
    const signal = AbortSignal.any([job.signal, AbortSignal.timeout(c.type === 'import' ? 300000 : 30000)])
    this.view[k].busy = true
    try {
      if (c.type === 'startupThemes') {
        if (c.enabled) {
          if (!this.auth.sync || !this.view.sync.savedSession) throw Error('auth')
          const { blob, auth } = await this.read('sync')
          if (!isDeepStrictEqual(auth, this.auth.sync)) throw Error('auth')
          await this.startup.grant(blob, signal)
        } else await this.startup.revoke()
        this.view.sync.startupThemes = c.enabled
        this.view.sync.startupFailed = false
        return
      }
      if (c.type === 'disconnect' || c.type === 'forget') {
        if (k === 'sync') await this.startup.revoke()
        if (c.type === 'forget' && this.view[k].saved) await unlink(this.file(k))
        delete this.auth[k]
        if (k === 'navidrome') this.stopReporting()
        if (k === 'navidrome') this.audio.reset()
        if (k === 'navidrome') this.trail = []
        else this.mirror = new FoliaMirror()
        this.view[k] = this.empty(k)
        return 'disconnected'
      }
      if (c.type === 'connect' || c.type === 'reconnect') {
        const a =
          c.type === 'connect'
            ? { address: serverAddress(c.address), username: c.username?.trim() ?? '', secret: c.secret }
            : (await this.read(k, startup)).auth
        const state: Partial<AccountState> = {}
        if (k === 'sync') {
          signal.throwIfAborted()
          state.savedSession = c.type === 'connect' ? c.remember : true
          const check = dict(await json(await request(k, a, 'health', signal)))
          if (check.ok === false || check.error) throw Error('badData')
        } else {
          if (!a.username) throw Error('auth')
          const client = library(a, signal)
          const first = await client.browse({ view: 'songs', page: 0, value: '' })
          Object.assign(state, first)
          state.server = await library(a, AbortSignal.any([signal, AbortSignal.timeout(6000)]))
            .profile(a.username).catch(() => undefined)
        }
        signal.throwIfAborted()
        if (k === 'sync' && c.type === 'connect') await this.startup.revoke()
        if (c.type === 'connect' && c.remember) await this.save(k, a)
        signal.throwIfAborted()
        this.auth[k] = a
        if (k === 'navidrome') this.stopReporting()
        if (k === 'navidrome') this.audio.reset()
        if (k === 'navidrome') this.trail = []
        else this.mirror = new FoliaMirror()
        this.view[k] = { ...this.empty(k), host: new URL(a.address).host, ...state }
        return 'connected'
      }
      const a = this.auth[k]
      if (!a) throw Error('auth')
      if (c.type === 'serverReports') {
        this.stopReporting()
        this.view.navidrome.reporting = c.enabled
        this.view.navidrome.reportFailed = false
        if (c.enabled) this.reporter = new ServerPlayback(handle => this.audio.song(handle),
          (id, submission, cancel) => library(a, cancel).scrobble(id, submission),
          () => { this.view.navidrome.reportFailed = true })
        return
      }
      if (c.type === 'serverTargets' || c.type === 'serverStar' || c.type === 'serverCreate' ||
          c.type === 'serverAdd' || c.type === 'serverRemove' || c.type === 'serverDelete' || c.type === 'serverRename') {
        const client = library(a, signal)
        const edits = client.edits(a.username)
        const current = this.view.navidrome
        if (c.type === 'serverTargets') {
          current.owned = await edits.targets()
          return
        }
        if (!await edits.edit(c, current, this.prefs().language === 'en', signal)) return
        this.trail = []
        current.canGoBack = false
        if (c.type !== 'serverStar') {
          current.owned = undefined
          const old = current.library!
          const view = c.type === 'serverDelete' || c.type === 'serverCreate'
            ? { view: 'playlists' as const, value: '', page: 0 }
            : { view: old.view, value: old.value, page: old.page }
          if (c.type !== 'serverAdd' || old.view === 'playlist' && old.value === c.playlist)
            Object.assign(current, await client.browse(view, a.username).catch(() => { throw Error('uncertain') }))
        }
        return 'serverUpdated'
      }
      if (c.type === 'libraryBack') {
        const previous = this.trail.pop()
        if (!previous) throw Error('invalid')
        Object.assign(this.view[k], previous, { canGoBack: !!this.trail.length })
      }
      if (c.type === 'browse' || c.type === 'library') {
        const { value } = c
        const { page, view } = c.type === 'library' ? c : { view: 'songs' as const, page: 0 }
        if (view === 'artist' || view === 'album' || view === 'playlist') {
          const previous = this.view[k].library
          if (!previous || !(previous.view === view && previous.value === value) &&
              !previous.entries.some(row => row.view === view && row.id === value)) throw Error('invalid')
        }
        const result = await library(a, signal).browse({ value, view, page }, a.username)
        signal.throwIfAborted()
        const previous = this.view[k].library
        if (view !== 'artist' && view !== 'album' && view !== 'playlist') this.trail = []
        else if (previous?.view !== view || previous.value !== value)
          this.trail.push({ library: previous, items: this.view[k].items })
        Object.assign(this.view[k], result, { canGoBack: !!this.trail.length })
      }
      if (c.type === 'listen') {
        if (this.view[k].server?.stream === false || !this.listen) throw Error('auth')
        const entry = this.view[k].items?.find(t => t.id === c.value)
        if (!entry) throw Error('badData')
        const song = this.audio.select(a, entry)
        await this.listen(song)
      }
      if (c.type === 'import') {
        if (this.view[k].server?.download === false) throw Error('auth')
        const entry = this.view[k].items?.find((t) => t.id === c.value)
        if (!entry) throw Error('badData')
        const res = await request(k, a, 'download', signal, { id: entry.id })
        const path = await saveHomeAudio(
          res,
          ['navidrome', a.address, a.username, entry.id].join('\n'),
          this.profile,
          signal
        )
        const lyrics = await library(a, AbortSignal.any([signal, AbortSignal.timeout(8000)]))
          .lyrics(entry).catch(() => ({}))
        signal.throwIfAborted()
        await this.add(path, { ...entry, ...lyrics })
        return 'imported'
      }
      if (c.type === 'push' || c.type === 'pull') {
        if (await syncVisual(a, c.type === 'push', this.prefs, signal, this.apply)) {
          this.view[k].updated = new Date().toISOString()
          return 'synced'
        }
      }
    } finally {
      delete this.tasks[k]
      this.view[k].busy = false
    }
  }
}
