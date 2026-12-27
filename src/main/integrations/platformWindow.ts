import { BrowserWindow, session } from 'electron'
import { yinyuetaiSession } from './yinyuetaiWindow'
import { randomUUID } from 'node:crypto'
import { officialAccountSources, type AccountSource } from '../../shared/sourceAccounts'
import type { AccountClient } from '../../services/integrations/sourceAccount'

const sites: Partial<Record<AccountSource, { start: string; navigation: string[]; api: string[] }>> = {
  BI: {
    start: 'https://www.bilibili.com/',
    navigation: [],
    api: ['passport.bilibili.com', 'api.bilibili.com', 'www.bilibili.com']
  },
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
    api: [
      'login-user.kugou.com',
      'gateway.kugou.com',
      'kugouvip.kugou.com',
      'relationuser.kugou.com',
      'listenservice.kugou.com',
      'mcloudservice.kugou.com',
      'userservice.kugou.com'
    ]
  },
  KW: {
    start: 'https://www.kuwo.cn/?login=open',
    navigation: ['www.kuwo.cn', 'login.kuwo.cn'],
    api: ['www.kuwo.cn', 'vip1.kuwo.cn', 'nplserver.kuwo.cn']
  },
  HK: {
    start: 'https://haokan.baidu.com/',
    navigation: ['haokan.baidu.com', 'passport.baidu.com'],
    api: ['haokan.baidu.com']
  },
  HF: { start: 'https://www.hifiti.net/user/login', navigation: ['www.hifiti.net'], api: ['www.hifiti.net'] },
  GG: {
    start: 'https://www.gggmusic.com/user-login.htm',
    navigation: ['www.gggmusic.com'],
    api: ['www.gggmusic.com']
  },
  FA: { start: 'https://www.chatcyf.com/login/', navigation: ['www.chatcyf.com'], api: ['www.chatcyf.com'] },
  YY: { start: 'https://www.yinyuetai.com/profile', navigation: ['www.yinyuetai.com'], api: [] },
  DT: {
    start: 'https://www.duitang.com/',
    navigation: ['www.duitang.com'],
    api: ['www.duitang.com']
  },
  DB: {
    start: 'https://accounts.douban.com/passport/login?redir=https%3A%2F%2Fmusic.douban.com%2F',
    navigation: ['accounts.douban.com', 'www.douban.com', 'music.douban.com'],
    api: ['music.douban.com']
  },
  QI: {
    start: 'https://music.91q.com/',
    navigation: ['music.91q.com'],
    api: ['music.91q.com']
  },
  ME: {
    start: 'https://www.missevan.com/member/login',
    navigation: ['www.missevan.com', 'passport.bilibili.com'],
    api: ['www.missevan.com']
  },
  FS: {
    start: 'https://5sing.kugou.com/login/',
    navigation: ['5sing.kugou.com', 'activity.kugou.com', 'login.kugou.com'],
    api: ['5sservice.kugou.com', '5sing.kugou.com']
  },
  LZ: {
    start: 'https://www.lizhinb.com/account/login/',
    navigation: ['www.lizhinb.com'],
    api: ['www.lizhinb.com']
  },
  XM: {
    start: 'https://www.ximalaya.com/',
    navigation: ['www.ximalaya.com', 'passport.ximalaya.com'],
    api: ['www.ximalaya.com', 'passport.ximalaya.com']
  },
  MG: {
    start: 'https://music.migu.cn/v5/',
    navigation: ['music.migu.cn', 'passport.migu.cn', 'passport.miguvideo.com'],
    api: ['app.c.nf.migu.cn']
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
  jar?: { cookies: Electron.Cookies; hosts: string[]; dirty: boolean }
  finish: () => void
  dispose: () => void
  focus?: () => void
}
export type LoginMode = 'restore' | 'official' | 'website'
export function platformWindow(
  source: AccountSource,
  parent: BrowserWindow,
  onCancel: (reason?: 'verify') => void,
  mode?: LoginMode
): PlatformWindow {
  const config = sites[source]
  if (!config) throw Error('unsupported')
  const lifetime = new AbortController()
  // Website-only providers keep their own Chromium storage. A verified
  // account always starts with a clean jar, including silent restoration.
  const website = mode === 'website' || config.api.length === 0
  const partition = website ? 'persist:source-website-' + source : 'source-account-' + randomUUID()
  const ses = source === 'YY' ? yinyuetaiSession() : session.fromPartition(partition, { cache: false })
  const jar = { cookies: ses.cookies, hosts: config.api, dirty: false }
  const changed = () => {
    jar.dirty = true
  }
  if (!website) ses.cookies.on('changed', changed)
  ses.setPermissionRequestHandler((_w, _p, callback) => callback(false))
  ses.setPermissionCheckHandler(() => false)
  const blockDownload = (event: Electron.Event) => event.preventDefault()
  if (source !== 'YY') ses.on('will-download', blockDownload)
  // Block renderer-initiated top level navigation, including redirects, before any request leaves the partition.
  if (source !== 'YY') ses.webRequest.onBeforeRequest((details, done) => {
    done({ cancel: details.resourceType === 'mainFrame' && !allowed(details.url, config.navigation) })
  })
  const createWindow = () => {
    const child = new BrowserWindow({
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
    child.setMenu(null)
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    child.webContents.on('will-navigate', (event, url) => {
      if (!allowed(url, config.navigation)) event.preventDefault()
    })
    child.webContents.on('will-redirect', (event, url, _inPlace, mainFrame) => {
      if (mainFrame && !allowed(url, config.navigation)) event.preventDefault()
    })
    return child
  }
  // Website authentication is user initiated. Never follow a URL from a QR reply.
  const interactive =
    ((website || officialAccountSources.some((s) => s === source)) && mode !== 'restore') ||
    ((source === 'NC' || source === 'QQ' || source === 'XM') && mode === 'official')
  const win = interactive ? createWindow() : undefined
  let pending = true
  function finish() {
    pending = false
    if (win && !win.isDestroyed()) win.destroy()
  }
  function dispose() {
    lifetime.abort()
    finish()
    ses.removeListener('will-download', blockDownload)
    ses.cookies.removeListener('changed', changed)
    if (website) {
      ses.flushStorageData()
      void ses.cookies.flushStore().catch(() => {})
    } else void ses.clearStorageData().catch(() => {})
    if (source !== 'YY') void ses.closeAllConnections().catch(() => {})
  }
  win?.once('closed', () => {
    // The sign-in may have finished between two checks. Keep only this
    // partition alive for one last identity check, never after parent exit.
    if (pending && !parent.isDestroyed())
      onCancel(!website && jar.dirty ? 'verify' : undefined)
  })
  const cancel = () => onCancel()
  parent.once('closed', cancel)
  lifetime.signal.addEventListener('abort', () => parent.removeListener('closed', cancel), { once: true })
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
  const start = website && source === 'KW' ? 'https://www.kuwo.cn/' : config.start
  void win?.loadURL(start).catch(() => {
    if (pending) onCancel()
  })
  // No DOM injection, preload bridge or arbitrary URLs. The user controls the
  // official page. Closing it only signals that the account can be read again.
  async function confirmFavorite(mid: string) {
    lifetime.signal.throwIfAborted()
    if (source !== 'QQ' || pending || !/^\w[\w-]{0,63}$/.test(mid)) throw Error('unsupported')
    const page = createWindow()
    const close = () => {
      if (!page.isDestroyed()) page.destroy()
    }
    lifetime.signal.addEventListener('abort', close, { once: true })
    try {
      await new Promise<void>((resolve, reject) => {
        page.once('closed', () => resolve())
        let presented = false
        const show = () => {
          if (presented) return
          presented = true
          if (!page.isDestroyed()) {
            page.show()
            page.focus()
          }
        }
        page.once('ready-to-show', show)
        page.webContents.once('dom-ready', show)
        void page
          .loadURL('https://y.qq.com/n/ryqq/songDetail/' + mid)
          .catch(() => reject(Error('unavailable')))
      })
      lifetime.signal.throwIfAborted()
    } finally {
      lifetime.signal.removeEventListener('abort', close)
      close()
    }
  }
  return {
    jar,
    finish,
    dispose,
    focus: () => win?.focus(),
    client: {
      signal: lifetime.signal,
      kuwoUserId: source === 'KW' && !website ? async () => {
        lifetime.signal.throwIfAborted()
        const [owner] = await ses.cookies.get({ url: 'https://www.kuwo.cn/', name: 'userid' })
        return owner?.value
      } : undefined,
      acceptQQLogin:
        source === 'QQ'
          ? async (uin, key) => {
              if (!/^[1-9]\d{0,15}$/.test(uin) || !/^[\x21-\x7e]{1,2048}$/.test(key) || /[;,]/.test(key))
                throw Error('invalid')
              // The mobile sign-in RPC can return credentials in JSON instead of Set-Cookie.
              // Only the QQ Music API partition may receive them, never the renderer.
              for (const [name, value] of [
                ['qqmusic_uin', uin],
                ['qqmusic_key', key]
              ]) {
                lifetime.signal.throwIfAborted()
                const url = 'https://u.y.qq.com/'
                const [existing] = await ses.cookies.get({ url, name })
                if (existing?.value) continue
                lifetime.signal.throwIfAborted()
                await ses.cookies.set({
                  url,
                  name,
                  value,
                  domain: '.y.qq.com',
                  secure: true,
                  httpOnly: true,
                  path: '/'
                })
              }
            }
          : undefined,
      confirmFavorite: source === 'QQ' ? confirmFavorite : undefined,
      csrf: async () => {
        lifetime.signal.throwIfAborted()
        if (source === 'QQ') {
          const [field] = await ses.cookies.get({ url: 'https://c.y.qq.com/', name: 'qqmusic_key' })
          if (!field?.value) return ''
          let hash = 5381
          for (const char of field.value) hash = (hash * 33 + char.charCodeAt(0)) | 0
          return String(hash & 0x7fffffff)
        }
        if (source !== 'NC') return ''
        const [field] = await ses.cookies.get({ url: 'https://music.163.com/', name: '__csrf' })
        return field?.value || ''
      },
      fetch: async (url, init) => {
        // The mobile preferences page needs the current QQ partition only on this exact GET.
        // Keep it outside navigation, general API and credential export hosts.
        const preferencePage = source === 'QQ' && (init.method ?? 'GET') === 'GET' &&
          url === 'https://i.y.qq.com/n2/m/client/preferences_set_v2/index.html'
        if (website || (!preferencePage && !allowed(url, config.api))) throw Error('unsupported')
        const signal = AbortSignal.any([
          lifetime.signal,
          AbortSignal.timeout(14000),
          ...(init.signal ? [init.signal] : [])
        ])
        signal.throwIfAborted()
        const requestHeaders = new Headers(init.headers)
        for (const key of ['cookie', 'authorization', 'host']) requestHeaders.delete(key)
        if (source === 'KW') {
          const target = new URL(url)
          if (target.origin === 'https://vip1.kuwo.cn' && target.pathname === '/vip/v2/sysinfo') {
            // The official web profile requires websid. Bind it only to the fixed
            // profile request and the same UID, never to public playlist calls.
            const cookies = await ses.cookies.get({ url: 'https://www.kuwo.cn/' })
            const uid = cookies.find((c) => c.name === 'userid')?.value
            const sid = cookies.find((c) => c.name === 'websid')?.value
            if (!sid || !uid || uid !== target.searchParams.get('uid')) throw Error('expired')
            url = target.origin + target.pathname + '?' + new URLSearchParams({ op: 'gui', uid, sid, vers: '' })
          } else if (target.origin !== 'https://nplserver.kuwo.cn' || target.pathname !== '/pl.svc') {
            throw Error('unsupported')
          }
          signal.throwIfAborted()
        }
        if (source === 'MG') {
          // The first-party H5 client takes the current login partition's own credentials as headers.
          const site = 'https://app.c.nf.migu.cn/'
          if (!url.startsWith(site)) throw Error('unsupported')
          for (const name of ['uid', 'pacmtoken']) {
            const [field] = await ses.cookies.get({ url: site, name })
            if (field?.value) requestHeaders.set(name, field.value)
          }
          signal.throwIfAborted()
        }
        const result = await ses.fetch(url, {
          ...init,
          headers: requestHeaders,
          signal,
          cache: 'no-store',
          credentials: source === 'KW' && url.startsWith('https://nplserver.kuwo.cn/') ? 'omit' : 'include',
          redirect: 'error'
        })
        signal.throwIfAborted()
        return result
      }
    }
  }
}
