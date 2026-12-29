import { BrowserWindow } from 'electron'
import { z } from 'zod'
import type { LxPlayback } from '../../shared/model'
import { capabilities, LxImportError, lxRequest, musicQuery, publicUrl } from '../../services/integrations/lx'
import md5 from 'blueimp-md5/js/md5.js?raw'
import bootstrap from '../lxWorker.js?raw'
import adapters from '../sourceWorker.js?raw'
import { type CatalogRequest } from './pluginCatalog'
import { extension, type Script, mappedProviders } from './lxScript'

// 在工作线程内运行随附的 UMD 实现，不提供 Node 桥接。
declare const LX_HTML_PARSER: string
const worker = [md5, adapters, bootstrap].join('\n;\n')

const message = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('extension'), details: extension }),
  z.object({ kind: z.literal('ready'), sources: z.unknown(), registered: z.literal(true) }),
  z.object({
    kind: z.literal('http'),
    id: z.number().int(),
    url: z.string().max(8192),
    options: z.unknown()
  }),
  z.object({ kind: z.literal('results'), rows: z.array(z.record(z.string(), z.unknown())).max(20) }),
  z.object({ kind: z.literal('url'), url: z.string().max(8192) })
])

// 短生命周期文档采用不透明源，无预加载、Node 桥接或直接网络访问。仅由 Blob 工作线程执行用户所选文件。
export async function invoke(
  meta: Script['meta'],
  signal: AbortSignal,
  query?: ReturnType<typeof musicQuery> | CatalogRequest,
  diagnostic?: LxPlayback
) {
  signal.throwIfAborted()
  const host = new BrowserWindow({
    show: false,
    skipTaskbar: true,
    webPreferences: {
      partition: 'lx-isolated',
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      webSecurity: true,
      devTools: false,
      backgroundThrottling: false
    }
  })
  const requests = new AbortController()
  const network = AbortSignal.any([signal, requests.signal])
  const web = host.webContents
  web.setWindowOpenHandler(() => ({ action: 'deny' }))
  web.on('will-navigate', (e) => e.preventDefault())
  web.session.setPermissionRequestHandler((_w, _p, cb) => cb(false))
  web.session.setPermissionCheckHandler(() => false)
  const stop = () => {
    if (!host.isDestroyed()) host.destroy()
  }
  let initIssue: LxImportError | undefined
  signal.addEventListener('abort', stop, { once: true })
  try {
    const policy =
      "default-src 'none'; script-src 'unsafe-eval'; worker-src blob:; connect-src 'none'; base-uri 'none'"
    await host.loadURL(
      'data:text/html;charset=utf-8,' +
        encodeURIComponent('<meta http-equiv="Content-Security-Policy" content="' + policy + '">')
    )
    const code = !meta.extension || meta.extension.format === 'MusicFree' ? LX_HTML_PARSER + '\n;' + worker : worker
    await web.executeJavaScript('(' + installWorker.toString() + ')(' + JSON.stringify(code) + ')')
    let payload: unknown = { kind: 'init', meta }
    let initialized = false
    for (let i = 0; i < 12; i++) {
      signal.throwIfAborted()
      const result = await web.executeJavaScript('window.nextMessage(' + JSON.stringify(payload) + ')')
      const m = message.parse(JSON.parse(result))
      if (m.kind === 'http') {
        // LX 脚本可能并发尝试多个镜像，首个响应缓慢时不得阻塞其他请求。
        payload = undefined
        const scope = initialized ? 'playback' : 'script'
        void lxRequest(m.url, m.options, network, scope)
          .catch((error) => {
            if (scope === 'script')
              initIssue =
                error instanceof LxImportError
                  ? error
                  : new LxImportError(error.message === 'Blocked LX address' ? 'address' : 'network')
            return undefined
          })
          .then((response) => {
            if (network.aborted) return
            if (scope === 'script' && response?.statusCode && response.statusCode >= 400)
              initIssue = new LxImportError('script', response.statusCode)
            if (scope === 'playback' && diagnostic && response?.statusCode && response.statusCode >= 400)
              diagnostic.httpStatus = response.statusCode
            const reply = { kind: 'reply', id: m.id, error: !response, response }
            return web.executeJavaScript('window.lxReply(' + JSON.stringify(reply) + ')')
          })
          .catch(stop)
      } else if ((m.kind === 'ready' || m.kind === 'extension') && !initialized) {
        const details = m.kind === 'extension' ? m.details : undefined
        const sources = m.kind === 'ready' ? capabilities(m.sources) : mappedProviders(m.details)
        if (!query) return { sources, details }
        if ('kind' in query) {
          if (!details?.search || !details.resolver || details.identity !== meta.extension?.identity ||
              details.format !== meta.extension.format) throw Error('Provider changed')
        } else if (!sources[query.source]?.includes(query.info.type)) throw Error('Unsupported quality')
        initialized = true
        payload = 'kind' in query && query.kind === 'search' ? query : { kind: 'resolve', query }
      } else if (m.kind === 'results' && initialized && query && 'kind' in query && query.kind === 'search') {
        return { rows: m.rows }
      } else if (m.kind === 'url' && initialized) {
        if (!m.url.trim() && !diagnostic?.httpStatus) return {}
        return { url: publicUrl(m.url, 'playback').href }
      } else throw Error('Invalid LX event')
    }
    throw Error('Request limit')
  } catch (error) {
    if (!query && initIssue && !(error instanceof LxImportError)) throw initIssue
    throw error
  } finally {
    requests.abort()
    signal.removeEventListener('abort', stop)
    stop()
  }
}

function installWorker(source: string) {
  const task = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })))
  const queue: string[] = []
  let receive: ((msg: string) => void) | undefined
  function deliver(value: string) {
    if (receive) {
      const cb = receive
      receive = undefined
      cb(value)
    } else if (queue.length < 12) queue.push(value)
  }
  task.onerror = () => deliver('{}')
  task.onmessage = (e) => {
    try {
      const msg = JSON.stringify(e.data)
      deliver(msg.length <= 300000 ? msg : '{}')
    } catch {
      deliver('{}')
    }
  }
  Object.assign(window, {
    lxReply: (payload: unknown) => task.postMessage(payload),
    nextMessage: (payload: unknown) =>
      new Promise<string>((resolve) => {
        if (payload !== undefined) task.postMessage(payload)
        if (queue.length) resolve(queue.shift()!)
        else receive = resolve
      })
  })
}
