import { BrowserWindow, session } from 'electron'
import { setTimeout as delay } from 'node:timers/promises'
import { channelUrl, publicPlaylistId, websiteReadAllowed } from '../../shared/yinyuetai'

// Electron keeps only one onBeforeRequest listener per session. The visible
// account window and the read-only catalogue document must share this guard.
const readers = new Map<number, string>()
let configured: Electron.Session | undefined
export function yinyuetaiSession() {
  const ses = session.fromPartition('persist:source-website-YY', { cache: false })
  if (configured === ses) return ses
  ses.setPermissionRequestHandler((_w, _p, done) => done(false))
  ses.setPermissionCheckHandler(() => false)
  ses.on('will-download', (e) => e.preventDefault())
  ses.webRequest.onBeforeRequest((details, done) => {
    const target = readers.get(details.webContentsId ?? -1)
    if (target) return done({ cancel: !websiteReadAllowed(target, details) })
    const url = URL.parse(details.url)
    done({
      cancel:
        details.resourceType === 'mainFrame' &&
        (!url || url.origin !== 'https://www.yinyuetai.com' || !!url.username || !!url.password)
    })
  })
  configured = ses
  return ses
}

// Run only in an isolated world. The site's cards use window.open instead
// of anchors. The embedder denies every popup, retaining only public IDs.
const openCards = `(() => {
  const cards = Array.from(document.querySelectorAll('.list-container.playlist .playlist-card.card-item.clickable')).slice(0, 24)
  for (const card of cards) if (card instanceof HTMLDivElement) card.click()
  return cards.length
})()`
const channels = new Map<string, { ids: string[]; until: number }>()
export function clearWebsiteChannels() {
  channels.clear()
}

export async function websiteChannel(tag: string, signal: AbortSignal, refresh: boolean) {
  const url = channelUrl(tag)
  if (!url) throw Error('id')
  signal.throwIfAborted()
  const hit = channels.get(url)
  if (!refresh && hit && hit.until > Date.now()) return hit.ids
  const task = AbortSignal.any([signal, AbortSignal.timeout(9500)])
  const win = new BrowserWindow({
    show: false,
    width: 1360,
    height: 920,
    skipTaskbar: true,
    webPreferences: {
      session: yinyuetaiSession(),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: false,
      webSecurity: true,
      backgroundThrottling: false
    }
  })
  const page = win.webContents
  const key = page.id
  readers.set(key, url)
  const ids = new Set<string>()
  const close = () => {
    if (!win.isDestroyed()) win.destroy()
  }
  task.addEventListener('abort', close, { once: true })
  try {
    let collecting = false
    page.setAudioMuted(true)
    page.on('will-navigate', (ev) => ev.preventDefault())
    page.on('will-redirect', (ev) => ev.preventDefault())
    page.setWindowOpenHandler((details) => {
      if (collecting && page.getURL() === url && ids.size < 24) {
        const id = publicPlaylistId(details.url)
        if (id) ids.add(id)
      }
      return { action: 'deny' }
    })
    await page.loadURL(url)
    let expected = 0
    while (!expected) {
      task.throwIfAborted()
      if (page.getURL() !== url) throw Error('source')
      collecting = true
      expected = await page.executeJavaScriptInIsolatedWorld(1001, [{ code: openCards }])
      if (!Number.isInteger(expected) || expected < 0 || expected > 24) throw Error('schema')
      if (!expected) {
        collecting = false
        await delay(160, undefined, { signal: task })
      }
    }
    if (ids.size < expected) await delay(150, undefined, { signal: task })
    task.throwIfAborted()
    if (page.getURL() !== url || ids.size !== expected) throw Error('schema')
    const result = [...ids]
    channels.set(url, { ids: result, until: Date.now() + 120000 })
    return result
  } catch {
    signal.throwIfAborted()
    throw Error('YY website')
  } finally {
    task.removeEventListener('abort', close)
    close()
    readers.delete(key)
  }
}
