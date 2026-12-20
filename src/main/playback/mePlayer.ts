import { WebContentsView, session } from 'electron'
import { join } from 'node:path'
import type { State } from '../../shared/model'
import { programLink } from '../../shared/radio'

type Listener = {
  clock: (time: number, duration: number, running: boolean) => void
  finish: (failed: boolean) => void
}

// A provider-owned media pipeline with no BrowserWindow and no visible view.
// Only an active, verified programme can create a session.
export class MePlayer {
  private readonly view: WebContentsView
  private readonly url: string
  private readonly timer: ReturnType<typeof setInterval>
  private closed = false
  private clicked = false
  private ready = false
  private pending = false
  private lastProgress = Date.now()
  private position = 0
  private seek?: number
  private controls?: [boolean, number, number]
  private revision = 0
  private settled = false
  private muted = true
  private limit = 25000
  private readonly denyDownload = (event: Electron.Event) => event.preventDefault()

  constructor(
    readonly token: number,
    id: string,
    dir: string,
    private listener: Listener,
    private source: 'ME' | 'XM' = 'ME',
    private expected = 0
  ) {
    if (!/^[1-9]\d{0,19}$/.test(id)) throw Error('Invalid sound ID')
    this.url = programLink({ source, id })
    const isolated = session.fromPartition(source === 'XM' ? 'xm-player' : 'me-player')
    if (source === 'XM') {
      isolated.webRequest.onBeforeRequest((details, done) => {
        const u = URL.parse(details.url)
        done({
          cancel:
            !u ||
            u.protocol !== 'https:' ||
            !!u.port ||
            !/(^|\.)(ximalaya\.com|xmcdn\.com)$/.test(u.hostname) ||
            !['HEAD', 'GET', 'OPTIONS'].includes(details.method) ||
            ['subFrame', 'image', 'font'].includes(details.resourceType)
        })
      })
    }
    isolated.setPermissionRequestHandler((_wc, _permission, done) => done(false))
    isolated.setPermissionCheckHandler(() => false)
    this.view = new WebContentsView({
      webPreferences: {
        session: isolated,
        preload: join(dir, '../preload/meTransport.cjs'),
        disableDialogs: true,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        backgroundThrottling: false
      }
    })
    const wc = this.view.webContents
    wc.setAudioMuted(true)
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    wc.on('will-navigate', (event) => event.preventDefault())
    wc.on('will-redirect', (event) => {
      if (event.isMainFrame && event.url !== this.url) event.preventDefault()
    })
    isolated.on('will-download', this.denyDownload)
    wc.once('preload-error', () => this.finish(true))
    wc.once('render-process-gone', () => this.finish(true))
    wc.once('destroyed', () => this.finish(true))
    wc.once('dom-ready', () => {
      this.ready = true
      void this.poll()
    })
    this.timer = setInterval(() => void this.poll(), 100)
    void wc.loadURL(this.url).catch(() => this.finish(true))
  }

  sync(s: State) {
    const volume = Math.min(1, Math.max(0, s.prefs.volume))
    const rate = s.tools?.notes.speed || s.prefs.speed
    const playing = s.playing && !s.stopping
    const muted = !playing || s.prefs.mute || !volume
    if (this.position !== s.time) this.seek = this.position = s.time
    else if (
      this.controls &&
      this.controls[0] === playing &&
      this.controls[1] === volume &&
      this.controls[2] === rate &&
      muted === this.muted
    )
      return
    this.controls = [playing, volume, rate]
    this.settled = false
    this.muted = muted
    this.revision++
    this.lastProgress = Date.now()
    this.limit = Math.max(15000, s.prefs.mediaTimeout * 1000)
    if (muted) this.view.webContents.setAudioMuted(true)
    void this.poll()
  }

  private async poll() {
    if (this.closed || this.settled) return
    if (Date.now() - this.lastProgress > this.limit) return this.finish(true)
    if (!this.ready || this.pending || !this.controls) return
    const wc = this.view.webContents
    if (wc.isDestroyed() || wc.getURL() !== this.url) return this.finish(true)
    const revision = this.revision
    this.pending = true
    try {
      // Never evaluate user or provider text. The arguments contain only
      // booleans, bounded numbers and null. Validate every returned field.
      const args = JSON.stringify([...this.controls, this.seek ?? null])
      if (this.source === 'XM' && this.controls[0] && !this.clicked) {
        this.clicked =
          (await wc.executeJavaScript(
            "(() => { const button = document.querySelector('.play-btn'); if (!button) return false; button.click(); return true })()",
            true
          )) === true
      }
      const result: unknown = await wc.executeJavaScript(
        "window[Symbol.for('lm.me.transport')]?.(..." + args + ')'
      )
      if (this.closed || revision !== this.revision) return
      if (result == null) {
        if (!wc.isAudioMuted()) wc.setAudioMuted(true)
        return
      }
      if (result === 'ended') return this.finish(false)
      if (!Array.isArray(result)) return this.finish(true)
      const [time, duration, running] = result
      if (
        !Number.isFinite(time) ||
        !Number.isFinite(duration) ||
        duration <= 0 ||
        duration > 86400 ||
        (this.expected > 0 && Math.abs(duration - this.expected) > Math.max(3, this.expected * 0.02)) ||
        time < 0 ||
        time > duration + 0.1 ||
        typeof running !== 'boolean'
      )
        return this.finish(true)
      const sought = this.seek != null
      this.seek = undefined
      this.settled = !this.controls[0] && !running
      if (wc.isAudioMuted() !== this.muted) wc.setAudioMuted(this.muted)
      if (!sought && time === this.position && !running) return
      if (time !== this.position) this.lastProgress = Date.now()
      this.position = time
      this.listener.clock(time, duration, running)
    } catch {
      this.finish(true)
    } finally {
      this.pending = false
    }
  }

  private finish(failed: boolean) {
    if (!this.closed) this.listener.finish(failed)
  }

  close() {
    if (this.closed) return
    this.closed = true
    clearInterval(this.timer)
    const wc = this.view.webContents
    session
      .fromPartition(this.source === 'XM' ? 'xm-player' : 'me-player')
      .off('will-download', this.denyDownload)
    if (!wc.isDestroyed()) {
      wc.setAudioMuted(true)
      wc.close({ waitForBeforeUnload: false })
    }
  }
}
