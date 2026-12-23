import { responseBytes } from '../../services/media/remote'
import { safeStorage } from 'electron'
import { subsonicPath } from '../../services/library/homeCatalog'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { writeFile, readFile, lstat, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { saveHomeAudio } from '../../services/library/homeServer'
import { effectProfile } from '../../shared/effectProfiles'
import type { Account, AccountState, ConnectionAction, RemoteSong } from '../../shared/connections'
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
    method: payload ? (resource==='themes/get'||resource==='themes/put'?'POST':'PUT') : 'GET',
    body: payload ? JSON.stringify(payload) : undefined
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw Error(response.status === 401 || response.status === 403 ? 'auth' : 'server')
  }
  return response
}
async function json(response: Response) {
  if (response.status === 204) return null
  return JSON.parse((await responseBytes(response, 1048576)).toString('utf8')) as unknown
}
async function browse(auth: Auth, query: string, signal: AbortSignal) {
  const res = await request('navidrome', auth, 'search3', signal, {
    query: query.trim() || '',
    songCount: '24',
    albumCount: '0',
    artistCount: '0'
  })
  const info = dict(dict(await json(res))['subsonic-response'])
  if (info.status !== 'ok') throw Error('auth')
  const songs = dict(info.searchResult3 ?? {}).song ?? []
  if (!Array.isArray(songs)) throw Error('badData')
  return songs
    .slice(0, 24)
    .map((v) => {
      const item = dict(v)
      return {
        id: str(item.id),
        title: str(item.title),
        artist: str(item.artist),
        album: str(item.album),
        duration: Number.isFinite(item.duration) ? Number(item.duration) : 0
      }
    })
    .filter((item) => item.title && item.id && !item.id.includes('\n'))
}
async function syncVisual(
  auth: Auth,
  upload: boolean,
  prefs: Prefs,
  signal: AbortSignal,
  apply: (patch: Partial<Prefs>) => void
) {
  const raw = await json(await request('sync', auth, 'settings', signal))
  const data = raw === null ? {} : dict(dict(raw).data)
  if (raw !== null && dict(raw).schemaVersion !== 1) throw Error('badData')
  const en = prefs.language === 'en'
  if (upload && prefs.style === 'normal') throw Error('style')
  const mode = upload ? prefs.style : str(data.visualizerMode)
  const style = catalog.styles.find((s) => s.id === mode && s.id !== 'normal')
  if (!style) throw Error('style')
  const action = upload ? (en ? 'Upload' : '上传') : en ? 'Apply' : '应用'
  const confirm = await ask(
    {
      kind: 'settings',
      title: en ? action + ' visual settings?' : '确认' + action + '视觉设置？',
      description:
        (en ? 'Style, opacity, scale and translation · ' : '歌词效果、不透明度、缩放和翻译显示 · ') +
        mode +
        '\n' +
        new URL(auth.address).host,
      confirm: action
    },
    signal
  )
  if (confirm !== 'confirm') return false
  signal.throwIfAborted()
  if (upload) {
    const profile = prefs.foliaProfiles[mode]
    const result = await request(
      'sync',
      auth,
      'settings',
      signal,
      {},
      {
        schemaVersion: 1,
        updatedAt: new Date().toISOString(),
        data: {
          ...data,
          visualizerMode: mode,
          lyricsFontScale: profile?.scale ?? 1,
          visualizerOpacity: profile?.opacity ?? 1,
          showSubtitleTranslation: prefs.translation
        }
      }
    )
    await result.body?.cancel()
  } else {
    const next = effectProfile(mode, {
      ...prefs.foliaProfiles[mode],
      opacity: data.visualizerOpacity ?? prefs.foliaProfiles[mode]?.opacity ?? 1,
      scale: data.lyricsFontScale ?? prefs.foliaProfiles[mode]?.scale ?? 1
    })
    if (!next) throw Error('badData')
    apply({
      style: mode,
      translation:
        typeof data.showSubtitleTranslation === 'boolean'
          ? data.showSubtitleTranslation
          : prefs.translation,
      foliaProfiles: { ...prefs.foliaProfiles, [mode]: next }
    })
  }
  return true
}

export class Accounts {
  private tasks: Partial<Record<Account, AbortController>> = {}
  private auth: Partial<Record<Account, Auth>> = {}
  view: Record<Account, AccountState>
  constructor(
    private profile: string,
    private prefs: () => Prefs,
    private apply: (patch: Partial<Prefs>) => void,
    private add: (path: string, item: RemoteSong) => Promise<void>
  ) {
    this.view = { navidrome: this.empty('navidrome'), sync: this.empty('sync') }
  }
  private file(target: Account) {
    return join(this.profile, 'integration-' + target + '.bin')
  }
  private empty(k: Account) {
    return { saved: existsSync(this.file(k)), busy: false }
  }
  private async vault() {
    if (
      !(await safeStorage.isAsyncEncryptionAvailable()) ||
      (process.platform === 'linux' &&
        ['basic_text', 'unknown'].includes(safeStorage.getSelectedStorageBackend()))
    )
      throw Error('vault')
  }
  private async save(target: Account, a: Auth) {
    await this.vault()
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
  private async read(target: Account) {
    await this.vault()
    const file = this.file(target),
      info = await lstat(file)
    if (!info.isFile() || info.size > 32768) throw Error('vault')
    const a = dict(JSON.parse((await safeStorage.decryptStringAsync(await readFile(file))).result))
    if (typeof a.address !== 'string' || typeof a.secret !== 'string' || typeof a.username !== 'string')
      throw Error('vault')
    return { address: serverAddress(a.address), secret: a.secret, username: a.username }
  }
  stop() {
    for (const controller of Object.values(this.tasks)) controller?.abort()
    this.auth = {}
  }
  themeSession() {
    const auth=this.auth.sync
    if(!auth)throw Error('auth')
    const post=async(resource:'themes/get'|'themes/put',body:unknown)=>{
      if(this.auth.sync!==auth||this.tasks.sync)throw Error('busy')
      const task=this.tasks.sync=new AbortController()
      this.view.sync.busy=true
      try{
        const res=await request('sync',auth,resource,AbortSignal.any([task.signal,AbortSignal.timeout(30000)]),{},body)
        if(resource==='themes/put'){await res.body?.cancel();return []}
        const themes=dict(await json(res)).themes
        if(!Array.isArray(themes)||themes.length>1024)throw Error('badData')
        return themes as unknown[]
      }finally{
        this.view.sync.busy=false
        delete this.tasks.sync
      }
    }
    return {host:new URL(auth.address).host,post}
  }
  async run(c: ConnectionAction) {
    const k =
      c.type === 'browse' || c.type === 'import'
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
      if (c.type === 'disconnect' || c.type === 'forget') {
        if (c.type === 'forget' && this.view[k].saved) await unlink(this.file(k))
        delete this.auth[k]
        this.view[k] = this.empty(k)
        return 'disconnected'
      }
      if (c.type === 'connect' || c.type === 'reconnect') {
        const a =
          c.type === 'connect'
            ? { address: serverAddress(c.address), username: c.username?.trim() ?? '', secret: c.secret }
            : await this.read(k)
        let items: RemoteSong[] | undefined
        if (k === 'sync') {
          const check = dict(await json(await request(k, a, 'health', signal)))
          if (check.ok === false || check.error) throw Error('badData')
        } else {
          if (!a.username) throw Error('auth')
          items = await browse(a, '', signal)
        }
        signal.throwIfAborted()
        if (c.type === 'connect' && c.remember) await this.save(k, a)
        signal.throwIfAborted()
        this.auth[k] = a
        this.view[k] = { ...this.empty(k), host: new URL(a.address).host, items }
        return 'connected'
      }
      const a = this.auth[k]
      if (!a) throw Error('auth')
      if (c.type === 'browse') this.view[k].items = await browse(a, c.value, signal)
      if (c.type === 'import') {
        const entry = this.view[k].items?.find((t) => t.id === c.value)
        if (!entry) throw Error('badData')
        const res = await request(k, a, 'download', signal, { id: entry.id })
        const path = await saveHomeAudio(
          res,
          ['navidrome', a.address, a.username, entry.id].join('\n'),
          this.profile,
          signal
        )
        await this.add(path, entry)
        return 'imported'
      }
      if (c.type === 'push' || c.type === 'pull') {
        if (await syncVisual(a, c.type === 'push', this.prefs(), signal, this.apply)) {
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
