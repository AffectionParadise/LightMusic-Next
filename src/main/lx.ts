import { BrowserWindow, dialog } from 'electron'
import { readFile, writeFile, stat, rename, unlink } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join, basename } from 'node:path'
import { z } from 'zod'
import type { Local, State, LxCommand, LxPlayback } from '../shared/model'
import type { AudioLevel } from '../shared/quality'
import {
  capabilities,
  downloadLxScript,
  lxMaxBytes,
  LxImportError,
  lxAudio,
  lxRequest,
  musicQuery,
  publicUrl
} from '../services/lx'
import md5 from 'blueimp-md5/js/md5.js?raw'
import bootstrap from './lxWorker.js?raw'

// Run the bundled UMD implementation inside the worker, with no Node bridge.
const worker = md5 + '\n;\n' + bootstrap

const metadata = z.object({
  name: z.string().min(1).max(100),
  version: z.string().max(40),
  author: z.string().max(100),
  description: z.string().max(512),
  homepage: z.string().max(512),
  rawScript: z.string().min(1).max(lxMaxBytes)
})
const stored = z.object({
  meta: metadata,
  sources: z.record(z.string(), z.array(z.string())),
  enabled: z.boolean()
})
type Script = z.infer<typeof stored>
let list: Script[] = []
let current: Script | undefined
let damaged = false
const limit = 64 * 1024 * 1024
const id = (v: Script) => createHash('sha256').update(v.meta.rawScript).digest('hex')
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
async function invoke(
  meta: Script['meta'],
  signal: AbortSignal,
  query?: ReturnType<typeof musicQuery>,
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
        // LX scripts may race multiple mirrors. A slow first response must not block the others.
        payload = undefined
        const scope = initialized ? 'playback' : 'script'
        void lxRequest(m.url, m.options, network, scope)
          .catch(() => undefined)
          .then((response) => {
            if (network.aborted) return
            if (scope === 'playback' && diagnostic && response?.statusCode && response.statusCode >= 400)
              diagnostic.httpStatus = response.statusCode
            const reply = { kind: 'reply', id: m.id, error: !response, response }
            return web.executeJavaScript('window.lxReply(' + JSON.stringify(reply) + ')')
          })
          .catch(stop)
      } else if (m.kind === 'ready' && !initialized) {
        const sources = capabilities(m.sources)
        if (!query) return { sources }
        if (!sources[query.source]?.includes(query.info.type)) throw Error('Unsupported quality')
        initialized = true
        payload = { kind: 'resolve', query }
      } else if (m.kind === 'url' && initialized) {
        return { url: publicUrl(m.url, 'playback').href }
      } else throw Error('Invalid LX event')
    }
    throw Error('Request limit')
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

function summary(s: State) {
  const describe = (x: Script) => ({
    name: x.meta.name,
    version: x.meta.version,
    providers: Object.keys(x.sources),
    enabled: x === current && x.enabled
  })
  s.lxSource = current ? describe(current) : undefined
  s.lxSources = list.map((x) => ({ ...describe(x), id: id(x), selected: x === current }))
}
export async function restoreLx(profile: string, s: State) {
  const file = join(profile, 'lx-source.json')
  damaged = false
  try {
    if ((await stat(file)).size > limit) throw Error()
    const raw = JSON.parse(await readFile(file, 'utf8'))
    if (raw.version === 2) {
      list = z.array(stored).parse(raw.scripts)
      current = list.find((v) => id(v) === raw.selected)
      if (!current || new Set(list.map(id)).size !== list.length) throw Error()
    } else {
      current = stored.parse(raw)
      list = [current]
    }
  } catch (e) {
    damaged = (e as NodeJS.ErrnoException).code !== 'ENOENT'
    list = []
    current = undefined
  }
  summary(s)
}

function parseScript(bytes: Buffer, name: string) {
  if (bytes.length > lxMaxBytes) throw new LxImportError('size')
  const rawScript = new TextDecoder('utf8', { fatal: true }).decode(bytes)
  if (/^\s*</.test(rawScript)) throw new LxImportError('html')
  if (!rawScript.trim() || rawScript.includes('\0')) throw new LxImportError('format')
  const tag = (key: string) =>
    rawScript
      .slice(0, 4096)
      .match(new RegExp('@' + key + '[ \\t]+([^\\r\\n*]*)'))?.[1]
      .trim() || ''
  return metadata.parse({
    rawScript,
    name: tag('name') || name.slice(0, 100),
    version: tag('version'),
    author: tag('author'),
    description: tag('description'),
    homepage: tag('homepage')
  })
}

async function pickScript(main: BrowserWindow) {
  const { filePaths, canceled } = await dialog.showOpenDialog(main, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'LX Music', extensions: ['js'] }]
  })
  if (canceled) return []
  return filePaths.map((path) => async () => {
    const info = await stat(path)
    if (!/\.js$/i.test(path) || !info.isFile()) throw new LxImportError('format')
    if (info.size > lxMaxBytes) throw new LxImportError('size')
    return { bytes: await readFile(path), name: basename(path) }
  })
}

const failures = {
  address: [
    '请使用公网域名的 HTTPS 直链，不支持私网、非标准端口或含登录信息的链接。',
    'Use a public HTTPS domain without credentials or a custom port.'
  ],
  download: ['脚本下载失败，请检查链接和网络。', 'Download failed. Check the link and connection.'],
  size: ['脚本超过 1 MiB 上限。', 'The script exceeds the 1 MiB limit.'],
  html: [
    '收到的是网页，请使用 JS 文件直链或下载原始脚本。',
    'Received a web page. Use the raw JavaScript link or save the original script.'
  ],
  format: [
    '请检查脚本内容和格式，需使用 UTF-8 编码的 JS 文件。',
    'Check the script format. A UTF-8 JavaScript file is required.'
  ],
  script: [
    '脚本初始化失败，请检查脚本版本、完整性和网络。',
    'Initialization failed. Check the script version, integrity and network.'
  ],
  timeout: [
    '脚本初始化超时，请检查网络或更换脚本。',
    'Initialization timed out. Check the network or try another script.'
  ],
  providers: [
    '脚本没有提供支持的音乐平台和音质。',
    'The script declared no supported music providers and qualities.'
  ],
  storage: [
    '无法读写音源文件，请检查文件权限。',
    'Cannot read or write the source file. Check file permissions.'
  ]
}

let configuring = false
export async function configureLx(command: LxCommand, main: BrowserWindow, profile: string, s: State) {
  const file = join(profile, 'lx-source.json')
  const en = s.prefs.language === 'en'
  if (configuring) return en ? 'An LX operation is in progress.' : '正在处理 LX 音源，请稍候'
  configuring = true
  let next = current
  let stage: keyof typeof failures = 'storage'
  try {
    if (damaged) throw Error('Invalid stored collection')
    let entries = list.slice()
    if (command.type === 'lxImport' || command.type === 'lxImportUrl') {
      const inputs =
        command.type === 'lxImportUrl'
          ? [() => downloadLxScript(command.url, AbortSignal.timeout(12000))]
          : await pickScript(main)
      if (!inputs.length) return ''
      let bytes = entries.reduce((n, x) => n + Buffer.byteLength(x.meta.rawScript), 0)
      for (const load of inputs) {
        stage = command.type === 'lxImportUrl' ? 'download' : 'storage'
        const input = await load()
        stage = 'format'
        const meta = parseScript(input.bytes, input.name)
        stage = 'script'
        const deadline = AbortSignal.timeout(6500)
        const { sources } = await invoke(meta, deadline).catch((error) => {
          if (deadline.aborted) throw new LxImportError('timeout')
          throw error
        })
        if (!sources) throw new LxImportError('providers')
        next = { meta, sources, enabled: true }
        const index = entries.findIndex((x) => x.meta.rawScript === meta.rawScript)
        if (index < 0) {
          bytes += input.bytes.length
          if (bytes > limit) throw new LxImportError('storage')
          entries.push(next)
        } else entries[index] = next
      }
    } else if (command.type === 'lxSelect' || command.type === 'lxDelete' || command.type === 'lxRemove') {
      const target = 'id' in command ? entries.find((x) => id(x) === command.id) : current
      if (!target) return en ? 'Source unavailable.' : '音源不存在，请重新选择'
      if (command.type === 'lxSelect') next = { ...target, enabled: true }
      else {
        entries = entries.filter((x) => x !== target)
        if (target === current) next = entries[0] ? { ...entries[0], enabled: false } : undefined
      }
    } else if (current) next = { ...current, enabled: !current.enabled }
    stage = 'storage'
    if (next) {
      const selected = id(next)
      entries = entries.map((x) => (id(x) === selected ? next! : x.enabled ? { ...x, enabled: false } : x))
      const json = JSON.stringify({ version: 2, selected, scripts: entries })
      if (Buffer.byteLength(json) > limit) throw Error('LX storage limit')
      await writeFile(file + '.tmp', json, { mode: 0o600 })
      await rename(file + '.tmp', file)
    } else
      await unlink(file).catch((e: NodeJS.ErrnoException) => {
        if (e.code !== 'ENOENT') throw e
      })
    list = entries
    current = next
    summary(s)
    return ''
  } catch (error) {
    const code = error instanceof LxImportError ? error.code : stage
    const status = error instanceof LxImportError && error.status ? ' (HTTP ' + error.status + ')' : ''
    return (en ? 'LX source unchanged. ' : 'LX 音源未更改。') + failures[code][en ? 1 : 0] + status
  } finally {
    configuring = false
  }
}

export async function lxStream(
  t: Local,
  range: string | null,
  signal: AbortSignal,
  quality: AudioLevel,
  timeoutMs: number,
  report?: (result: LxPlayback) => void
) {
  const script = current
  if (!script?.enabled) return
  const query = musicQuery(t, quality, script.sources)
  if (!query) return
  const diagnostic: LxPlayback = { name: script.meta.name, used: false }
  const cached = recent.get(t)
  // Leave time for built-in playback if the script or audio server stalls.
  const budget = new AbortController()
  const timer = setTimeout(() => budget.abort(), Math.min(7000, Math.floor(timeoutMs * 0.55)))
  const deadline = AbortSignal.any([signal, budget.signal])
  try {
    const url =
      cached?.script === script && cached.quality === quality && cached.until > Date.now()
        ? cached.url
        : (await invoke(script.meta, deadline, query, diagnostic)).url
    if (!url || current !== script) return
    const response = await lxAudio(url, range, deadline)
    if (current !== script) {
      await response.body?.cancel().catch(() => {})
      return
    }
    report?.({ name: script.meta.name, used: true })
    recent.set(t, { url, quality, script, until: Date.now() + 45000 })
    return response
  } catch {
    recent.delete(t)
    signal.throwIfAborted()
    if (current === script) report?.(diagnostic)
  } finally {
    clearTimeout(timer)
  }
}
