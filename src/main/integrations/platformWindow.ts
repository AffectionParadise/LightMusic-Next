import { BrowserWindow, session } from 'electron'
import { randomUUID } from 'node:crypto'
import type { AccountSource } from '../../shared/sourceAccounts'
import type { AccountClient } from '../../services/integrations/sourceAccount'

const sites: Partial<Record<AccountSource, { start: string; navigation: string[]; api: string[] }>> = {
  NC: {
    start: 'https://music.163.com/#/login',
    navigation: ['music.163.com', 'reg.163.com', 'dl.reg.163.com'],
    api: ['music.163.com', 'interface.music.163.com', 'interfacepc.music.163.com']
  },
  QQ: {
    start: 'https://y.qq.com/',
    navigation: [
      'y.qq.com',
      'graph.qq.com',
      'xui.ptlogin2.qq.com',
      'ssl.ptlogin2.qq.com',
      'open.weixin.qq.com'
    ],
    api: ['u.y.qq.com', 'c6.y.qq.com', 'c.y.qq.com']
  },
  KG: {
    start: 'https://www.kugou.com/',
    navigation: ['www.kugou.com', 'login.kugou.com', 'login-user.kugou.com'],
    api: ['login-user.kugou.com', 'gateway.kugou.com']
  },
  KW: { start: 'https://www.kuwo.cn/', navigation: ['www.kuwo.cn', 'login.kuwo.cn'], api: [] },
  MG: {
    start: 'https://music.migu.cn/v5/',
    navigation: ['music.migu.cn', 'passport.migu.cn', 'passport.miguvideo.com'],
    api: []
  },
  QS: {
    start: 'https://www.qishui.com/',
    navigation: ['www.qishui.com', 'api.qishui.com', 'passport.douyin.com'],
    api: ['api.qishui.com']
  }
}
function allowed(raw: string, hosts: string[]) {
  const url = URL.parse(raw)
  return (
    !!url &&
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    !url.port &&
    hosts.includes(url.hostname)
  )
}
export type PlatformWindow = {
  client: AccountClient
  finish: () => void
  dispose: () => void
  focus?: () => void
}
export function platformWindow(
  source: AccountSource,
  parent: BrowserWindow,
  onCancel: () => void
): PlatformWindow {
  const config = sites[source]
  if (!config) throw Error('unsupported')
  const lifetime = new AbortController()
  const ses = session.fromPartition('source-account-' + randomUUID(), { cache: false })
  ses.setPermissionRequestHandler((_w, _p, callback) => callback(false))
  ses.setPermissionCheckHandler(() => false)
  ses.on('will-download', (event) => event.preventDefault())
  // Block renderer-initiated top level navigation, including redirects, before any request leaves the partition.
  ses.webRequest.onBeforeRequest((details, done) => {
    done({ cancel: details.resourceType === 'mainFrame' && !allowed(details.url, config.navigation) })
  })
  const win =
    source === 'QS' || source === 'KG'
      ? undefined
      : new BrowserWindow({
          width: 990,
          height: 750,
          parent,
          autoHideMenuBar: true,
          show: false,
          webPreferences: {
            session: ses,
            sandbox: true,
            nodeIntegration: false,
            contextIsolation: true,
            webSecurity: true,
            devTools: false
          }
        })
  win?.setMenu(null)
  let pending = true
  function finish() {
    pending = false
    if (win && !win.isDestroyed()) win.destroy()
  }
  function dispose() {
    lifetime.abort()
    finish()
    void ses.clearStorageData().catch(() => {})
    void ses.closeAllConnections().catch(() => {})
  }
  win?.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win?.webContents.on('will-navigate', (event, url) => {
    if (!allowed(url, config.navigation)) event.preventDefault()
  })
  win?.webContents.on('will-redirect', (event, url, _inPlace, mainFrame) => {
    if (mainFrame && !allowed(url, config.navigation)) event.preventDefault()
  })
  win?.once('closed', () => {
    if (pending) onCancel()
  })
  parent.once('closed', onCancel)
  lifetime.signal.addEventListener('abort', () => parent.removeListener('closed', onCancel), { once: true })
  // A login page can finish its DOM before the first compositor frame arrives.
  // Present it once, without stealing focus again when the second event fires.
  let presented = false
  function present() {
    if (presented || !pending || !win || win.isDestroyed()) return
    presented = true
    win.show()
    win.focus()
  }
  win?.once('ready-to-show', present)
  win?.webContents.once('dom-ready', present)
  void win?.loadURL(config.start).catch(() => {
    if (pending) onCancel()
  })
  return {
    finish,
    dispose,
    focus: () => win?.focus(),
    client: {
      signal: lifetime.signal,
      csrf: async () => {
        lifetime.signal.throwIfAborted()
        if (source !== 'NC') return ''
        const [field] = await ses.cookies.get({ url: 'https://music.163.com/', name: '__csrf' })
        return field?.value || ''
      },
      fetch: async (url, init) => {
        if (!allowed(url, config.api)) throw Error('unsupported')
        const signal = AbortSignal.any([
          lifetime.signal,
          AbortSignal.timeout(14000),
          ...(init.signal ? [init.signal] : [])
        ])
        signal.throwIfAborted()
        const requestHeaders = new Headers(init.headers)
        for (const key of ['cookie', 'authorization', 'host']) requestHeaders.delete(key)
        const result = await ses.fetch(url, {
          ...init,
          headers: requestHeaders,
          signal,
          cache: 'no-store',
          credentials: 'include',
          redirect: 'error'
        })
        signal.throwIfAborted()
        return result
      }
    }
  }
}
