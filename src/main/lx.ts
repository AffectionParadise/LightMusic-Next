import { BrowserWindow, dialog } from 'electron'
import { readFile, writeFile, stat, rename, unlink } from 'node:fs/promises'
import { join, basename } from 'node:path'
import { z } from 'zod'
import type { Local, State } from '../shared/model'
import type { AudioLevel } from '../shared/quality'
import { capabilities, lxAudio, lxRequest, musicQuery, publicUrl } from '../services/lx'
import worker from './lxWorker.js?raw'

const metadata = z.object({
  name: z.string().min(1).max(100),
  version: z.string().max(40),
  author: z.string().max(100),
  description: z.string().max(512),
  homepage: z.string().max(512),
  rawScript: z.string().min(1).max(1048576)
})
const stored = z.object({
  meta: metadata,
  sources: z.record(z.string(), z.array(z.string())),
  enabled: z.boolean()
})
type Script = z.infer<typeof stored>
let current: Script | undefined
const recent = new WeakMap<Local, { script: Script; quality: AudioLevel; url: string; until: number }>()
const message = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ready'), sources: z.unknown(), registered: z.literal(true) }),
  z.object({
    kind: z.literal('http'),
    id: z.number().int(),
    url: z.string().max(8192),
    options: z.unknown()
  }),
  z.object({ kind: z.literal('url'), url: z.string().max(8192) })
])

// A short-lived, opaque-origin document with no preload, no Node bridge and
// no direct network. Only the blob worker evaluates the user-selected file.
async function invoke(meta: Script['meta'], signal: AbortSignal, query?: ReturnType<typeof musicQuery>) {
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
  const web = host.webContents
  web.setWindowOpenHandler(() => ({ action: 'deny' }))
  web.on('will-navigate', (e) => e.preventDefault())
  web.session.setPermissionRequestHandler((_w, _p, cb) => cb(false))
  web.session.setPermissionCheckHandler(() => false)
  const stop = () => {
    if (!host.isDestroyed()) host.destroy()
  }
  signal.addEventListener('abort', stop, { once: true })
  try {
    const policy =
      "default-src 'none'; script-src 'unsafe-eval'; worker-src blob:; connect-src 'none'; base-uri 'none'"
    await host.loadURL(
      'data:text/html;charset=utf-8,' +
        encodeURIComponent('<meta http-equiv="Content-Security-Policy" content="' + policy + '">')
    )
    await web.executeJavaScript('(' + installWorker.toString() + ')(' + JSON.stringify(worker) + ')')
    let payload: unknown = { kind: 'init', meta }
    let initialized = false
    for (let i = 0; i < 12; i++) {
      signal.throwIfAborted()
      const result = await web.executeJavaScript('window.nextMessage(' + JSON.stringify(payload) + ')')
      const m = message.parse(JSON.parse(result))
      if (m.kind === 'http') {
        const response = await lxRequest(m.url, m.options, signal).catch(() => undefined)
        payload = { kind: 'reply', id: m.id, error: !response, response }
      } else if (m.kind === 'ready' && !initialized) {
        const sources = capabilities(m.sources)
        if (!query) return { sources }
        if (!sources[query.source]?.includes(query.info.type)) throw Error('Unsupported quality')
        initialized = true
        payload = { kind: 'resolve', query }
      } else if (m.kind === 'url' && initialized) {
        return { url: publicUrl(m.url).href }
      } else throw Error('Invalid LX event')
    }
    throw Error('Request limit')
  } finally {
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
    nextMessage: (payload: unknown) =>
      new Promise<string>((resolve) => {
        task.postMessage(payload)
        if (queue.length) resolve(queue.shift()!)
        else receive = resolve
      })
  })
}

function summary(s: State) {
  s.lxSource = current
    ? {
        name: current.meta.name,
        version: current.meta.version,
        providers: Object.keys(current.sources),
        enabled: current.enabled
      }
    : undefined
}
export async function restoreLx(profile: string, s: State) {
  const file = join(profile, 'lx-source.json')
  try {
    if ((await stat(file)).size > 7000000) throw Error()
    current = stored.parse(JSON.parse(await readFile(file, 'utf8')))
  } catch {
    current = undefined
  }
  summary(s)
}

export async function configureLx(
  action: 'lxImport' | 'lxRemove' | 'lxToggle',
  main: BrowserWindow,
  profile: string,
  s: State
) {
  const file = join(profile, 'lx-source.json')
  const en = s.prefs.language === 'en'
  let next = current
  try {
    if (action === 'lxImport') {
      const { filePaths } = await dialog.showOpenDialog(main, {
        properties: ['openFile'],
        filters: [{ name: 'LX Music', extensions: ['js'] }]
      })
      const path = filePaths[0]
      if (!path) return ''
      if (!/\.js$/i.test(path) || (await stat(path)).size > 1048576) throw Error()
      const rawScript = new TextDecoder('utf8', { fatal: true }).decode(await readFile(path))
      const tag = (key: string) =>
        rawScript
          .slice(0, 4096)
          .match(new RegExp('@' + key + '[ \\t]+([^\\r\\n*]*)'))?.[1]
          .trim() || ''
      const meta = metadata.parse({
        rawScript,
        name: tag('name') || basename(path),
        version: tag('version'),
        author: tag('author'),
        description: tag('description'),
        homepage: tag('homepage')
      })
      const { sources } = await invoke(meta, AbortSignal.timeout(6500))
      if (!sources) throw Error()
      next = { meta, sources, enabled: true }
    } else if (action === 'lxRemove') {
      await unlink(file).catch((e: NodeJS.ErrnoException) => {
        if (e.code !== 'ENOENT') throw e
      })
      next = undefined
    } else if (current) next = { ...current, enabled: !current.enabled }
    if (next) {
      await writeFile(file + '.tmp', JSON.stringify(next), { mode: 0o600 })
      await rename(file + '.tmp', file)
    }
    current = next
    summary(s)
    return ''
  } catch {
    return en
      ? 'LX source unchanged. Check script format, connection and file permissions.'
      : 'LX 音源未更改，请检查脚本格式、网络和文件权限'
  }
}

export async function lxStream(
  t: Local,
  range: string | null,
  signal: AbortSignal,
  quality: AudioLevel,
  timeoutMs: number
) {
  const script = current
  if (!script?.enabled) return
  const query = musicQuery(t, quality, script.sources)
  if (!query) return
  const cached = recent.get(t)
  // Leave time for built-in playback if the script or audio server stalls.
  const budget = new AbortController()
  const timer = setTimeout(() => budget.abort(), Math.min(7000, Math.floor(timeoutMs * 0.55)))
  const deadline = AbortSignal.any([signal, budget.signal])
  try {
    const url =
      cached?.script === script && cached.quality === quality && cached.until > Date.now()
        ? cached.url
        : (await invoke(script.meta, deadline, query)).url
    if (!url || current !== script) return
    const response = await lxAudio(url, range, deadline)
    recent.set(t, { url, quality, script, until: Date.now() + 45000 })
    return response
  } catch {
    recent.delete(t)
    signal.throwIfAborted()
  } finally {
    clearTimeout(timer)
  }
}
