import { present, testWindowOptions } from '../windows/testWindow'
import { clearWindowBackdrop } from '../windows/windowBorder'
import { BrowserWindow, clipboard } from 'electron'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { currentLine } from '../../core/lyrics'
import {
  connectionDefaults,
  optionsWith,
  validConnectionAction,
  type ConnectionView,
  type ConnectionOptions,
  type Endpoint,
  type ImportedSong
} from '../../shared/connections'
import type { Prefs, State } from '../../shared/model'
import { Accounts } from './accounts'
import { Broadcast } from './stream'
import { Presence } from './presence'

const makeKey = () => randomBytes(32).toString('hex')
const endpoints: Endpoint[] = ['lyrics', 'stage', 'obs']
const errorCodes = new Set([
  'address',
  'vault',
  'badData',
  'uncertain',
  'style',
  'auth',
  'invalid',
  'busy',
  'save',
  'server',
  'inactive',
  'AbortError'
])
export class Connections {
  private file: string
  private options = { ...connectionDefaults }
  private tokens = { obs: makeKey(), stage: makeKey() }
  private preview?: BrowserWindow
  private accounts: Accounts
  private presence: Presence
  private stream: Broadcast
  constructor(
    profile: string,
    private state: () => State,
    apply: (patch: Partial<Prefs>) => void,
    add: (path: string, item: ImportedSong) => Promise<void>,
    private syncThrottling: () => void,
    listen?: (song: import('../../shared/model').Local) => Promise<void>,
    cover?: (id: string) => string | undefined
  ) {
    this.file = join(profile, 'connections.json')
    this.stream = new Broadcast(
      state,
      () => this.options,
      (key) => this.tokens[key],
      syncThrottling
    )
    this.accounts = new Accounts(profile, () => state().prefs, apply, add, listen)
    this.presence = new Presence(state, () => this.options, cover)
  }
  start() {
    void this.accounts.start()
    try {
      const saved = JSON.parse(readFileSync(this.file, 'utf8'))
      const options = optionsWith(connectionDefaults, saved.config)
      if (!options) return
      for (const id of ['obs', 'stage'] as const)
        if (typeof saved.keys?.[id] === 'string' && /^[a-f0-9]{64}$/.test(saved.keys[id]))
          this.tokens[id] = saved.keys[id]
      this.apply(options)
    } catch {
      /* 新建或损坏的资料不启动监听、账号服务或在线状态同步。 */
    }
  }
  private closePreview() {
    if (this.preview && !this.preview.isDestroyed()) this.preview.destroy()
    this.preview = undefined
  }
  stop() {
    this.closePreview()
    for (const id of endpoints) this.stream.stop(id)
    this.accounts.stop()
    this.presence.stop()
  }
  get keepMotion() {
    return this.options.keepMotion && this.stream.count > 0
  }
  accent(session:number,color:string) {
    this.stream.accent(session,color)
  }
  sample(bins: number[]) {
    this.accounts.tick(this.state())
    this.stream.sample(bins)
  }
  private apply(next: ConnectionOptions, rotate?: 'obs' | 'stage') {
    const old = this.options
    this.options = next
    this.state().obsCoverRequested = (next.obs && next.layout==='folia' && next.obsPalette==='cover') || undefined
    for (const id of endpoints) {
      const port = (id + 'Port') as 'stagePort' | 'obsPort' | 'lyricsPort'
      const inputChanged =
        id === 'stage' &&
        (['source', 'capPort', 'nowPort', 'player', 'basis', 'sticky'] as const).some(
          (k) => next[k] !== old[k]
        )
      if (next[id] !== old[id] || old[port] !== next[port] || inputChanged || id === rotate) {
        if (id === 'obs') this.closePreview()
        this.stream.start(id)
      }
    }
    this.stream.refresh()
    this.syncThrottling()
    if (
      (['discord', 'appId', 'shareArtist', 'shareAlbum', 'sharePaused', 'shareCover', 'showTime'] as const).some(
        (k) => next[k] !== old[k]
      )
    )
      this.presence.start()
  }
  private save(next: ConnectionOptions, rotate?: 'obs' | 'stage') {
    const keys = rotate ? { ...this.tokens, [rotate]: makeKey() } : this.tokens
    const tmp = this.file + '.' + randomUUID()
    try {
      writeFileSync(tmp, JSON.stringify({ version: 1, config: next, keys }), { flag: 'wx', mode: 0o600 })
      renameSync(tmp, this.file)
    } catch {
      try {
        unlinkSync(tmp)
      } catch {
        /* 尚未创建临时文件。 */
      }
      throw Error('save')
    }
    this.tokens = keys
    this.apply(next, rotate)
  }
  private view(error?: string, notice?: string): ConnectionView {
    const { song, position, offset } = this.stream.current
    const stage = this.stream.stage
    return {
      config: this.options,
      services: {
        ...this.stream.status,
        stage: this.options.source === 'api' ? this.stream.status.stage : stage.status,
        discord: this.presence.status
      },
      clients: this.stream.count,
      players: stage.players,
      title: song.title,
      line: song.lines[currentLine(song.lines, position + offset - this.options.delay / 1000)]?.text ?? '',
      external: !!stage.song,
      accounts: this.accounts.view,
      error,
      notice
    }
  }
  private url(id: Endpoint) {
    if (this.stream.status[id] !== 'active') throw Error('inactive')
    return id === 'obs'
      ? 'http://127.0.0.1:' + this.options.obsPort + '/obs#' + this.tokens.obs
      : id === 'stage'
        ? this.tokens.stage
        : 'http://127.0.0.1:' + this.options.lyricsPort + '/v1/lyric'
  }
  private async openPreview() {
    const url = this.url('obs')
    if (this.preview && !this.preview.isDestroyed()) {
      present(this.preview, 'focus')
      return
    }
    const win = (this.preview = new BrowserWindow({
      ...testWindowOptions,
      width: 900,
      height: 500,
      minWidth: 380,
      minHeight: 220,
      show: false,
      autoHideMenuBar: true,
      backgroundColor: '#101724',
      webPreferences: {
        sandbox: true,
        nodeIntegration: false,
        contextIsolation: true,
        partition: 'obs-preview',
        backgroundThrottling: false
      }
    }))
    clearWindowBackdrop(win)
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.webContents.session.setPermissionRequestHandler((_c, _p, respond) => respond(false))
    win.on('closed', () => {
      if (this.preview === win) this.preview = undefined
    })
    try {
      await win.loadURL(url)
      if (!win.isDestroyed()) present(win, 'normal')
    } catch {
      if (!win.isDestroyed()) win.destroy()
      throw Error('inactive')
    }
  }
  streamSong(id: string, req: Request) { return this.accounts.stream(id, req) }
  themeSession(){return this.accounts.themeSession()}
  async run(action: unknown) {
    if (!validConnectionAction(action)) throw Error('Invalid integration request')
    let notice: string | undefined
    try {
      switch (action.type) {
        case 'status':
          break
        case 'configure': {
          const next = optionsWith(this.options, action.patch)
          if (!next) throw Error('invalid')
          this.save(next)
          break
        }
        case 'preview':
          await this.openPreview()
          break
        case 'rotate':
          this.save(this.options, action.target)
          notice = 'renewed'
          break
        case 'copy':
          clipboard.writeText(this.url(action.target))
          notice = 'copied'
          break
        case 'retry':
          if (action.target === 'obs') this.closePreview()
          this.stream.start(action.target)
          break
        case 'retryDiscord':
          this.presence.start()
          break
        case 'clear':
          this.stream.stage.clear()
          break
        case 'copyStageAddress':
          if (this.stream.status.stage !== 'active') throw Error('inactive')
          clipboard.writeText('http://127.0.0.1:' + this.options.stagePort)
          notice = 'copied'
          break
        default:
          notice = await this.accounts.run(action)
      }
      return this.view(undefined, notice)
    } catch (e) {
      const code = e instanceof Error ? e.message : ''
      return this.view(
        errorCodes.has(code)
          ? code
          : e instanceof Error && e.name === 'AbortError'
            ? 'cancelled'
            : 'network'
      )
    }
  }
}
