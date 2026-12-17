import { detectMedia, rememberDelivery } from '../../services/media/mediaInspection'
import { validMediaRange } from '../../services/media/mediaResponse'
import { sourceManifest } from '../../shared/sources'
import { BrowserWindow, dialog } from 'electron'
import { readFile, writeFile, stat, rename, unlink } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join, basename } from 'node:path'
import { z } from 'zod'
import type { Local, State, LxCommand, LxPlayback } from '../../shared/model'
import type { AudioLevel } from '../../shared/quality'
import {
  capabilities,
  downloadLxScript,
  lxMaxBytes,
  LxImportError,
  lxAudio,
  lxRequest,
  musicQuery,
  publicUrl
} from '../../services/integrations/lx'
import md5 from 'blueimp-md5/js/md5.js?raw'
import bootstrap from '../lxWorker.js?raw'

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
  bom: z.boolean().optional(),
  sources: z.record(z.string(), z.array(z.string())),
  enabled: z.boolean()
})
type Script = z.infer<typeof stored>
let list: Script[] = []
let current: Script | undefined
let damaged = false
const limit = 64 * 1024 * 1024
const id = (v: Script) => createHash('sha256').update(v.meta.rawScript).digest('hex')
const recent = new WeakMap<Local, Map<AudioLevel, { script: Script; url: string; until: number }>>()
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
  let initIssue: LxImportError | undefined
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

function summary(s: State) {
  const describe = (x: Script) => ({
    name: x.meta.name,
    version: x.meta.version,
    providers: Object.keys(x.sources),
    enabled: x === current && x.enabled
  })
  s.lxSource = current ? describe(current) : undefined
  s.lxSources = list.map((x) => ({
    ...describe(x),
    id: id(x),
    selected: x === current,
    author: x.meta.author,
    description: x.meta.description,
    qualities: x.sources
  }))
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
    name: (tag('name') || name).slice(0, 100),
    version: tag('version').slice(0, 40),
    author: tag('author')
      .replace(/^https?:\/\/(.+?)[/?#].*$/i, '$1')
      .slice(0, 100),
    description: tag('description').slice(0, 512),
    homepage: tag('homepage').slice(0, 512)
  })
}

// Backups contain only script text and a display name. Never trust saved
// capabilities or activation state from a file supplied by another user.
const backup = z.object({
  format: z.literal('LightMusic-LX-1'),
  scripts: z
    .array(
      z.object({
        name: z.string().max(100),
        text: z
          .string()
          .min(1)
          .max(lxMaxBytes + 1)
      })
    )
    .min(1)
    .max(256)
})
const original = (x: Script) => (x.bom ? '\uFEFF' : '') + x.meta.rawScript
async function exportScripts(main: BrowserWindow, key?: string, feedback?: boolean) {
  const single = key ? list.find((x) => id(x) === key) : undefined
  if (!list.length || (key && !single)) throw Error('Unknown source')
  const ext = single ? 'js' : 'json'
  const label = single ? single.meta.name.replace(/[^\p{L}\p{N}_. -]/gu, '_').slice(0, 75) : 'Sources'
  const { canceled, filePath } = await dialog.showSaveDialog(main, {
    defaultPath: 'LX-' + label + '.' + ext,
    filters: [{ name: 'LX Music', extensions: [ext] }]
  })
  if (canceled || !filePath) return ''
  if (!filePath.toLowerCase().endsWith('.' + ext)) throw new LxImportError('format')
  const data = single
    ? original(single)
    : JSON.stringify({
        format: 'LightMusic-LX-1',
        scripts: list.map((x) => ({ name: x.meta.name, text: original(x) }))
      })
  if (Buffer.byteLength(data) > limit) throw new LxImportError('size')
  await writeFile(filePath, data, { mode: 0o600 })
  return feedback ? JSON.stringify({ saved: single ? 1 : list.length }) : ''
}
type Input = { name: string; bytes: Buffer }
type Job = { label: string; load: () => Promise<Input[]> }
async function pickScript(main: BrowserWindow): Promise<Job[]> {
  const { filePaths, canceled } = await dialog.showOpenDialog(main, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'LX Music', extensions: ['js', 'json'] }]
  })
  if (canceled) return []
  return filePaths.map((path) => ({
    label: basename(path),
    load: async () => {
      const info = await stat(path)
      if (!info.isFile()) throw new LxImportError('format')
      if (/\.json$/i.test(path)) {
        if (info.size > limit) throw new LxImportError('size')
        try {
          const data = backup.parse(JSON.parse(await readFile(path, 'utf8')))
          return data.scripts.map((x) => ({ name: x.name, bytes: Buffer.from(x.text) }))
        } catch {
          throw new LxImportError('format')
        }
      }
      if (!/\.js$/i.test(path)) throw new LxImportError('format')
      if (info.size > lxMaxBytes) throw new LxImportError('size')
      return [{ bytes: await readFile(path), name: basename(path) }]
    }
  }))
}

const failures = {
  address: [
    '请使用公网域名的 HTTPS 直链，不支持私网、非标准端口或含登录信息的链接。',
    'Use a public HTTPS domain without credentials or a custom port.'
  ],
  network: [
    '初始化时无法连接音源服务器，请检查网络或稍后重试。',
    'Cannot reach the source server during initialization. Check your connection or retry later.'
  ],
  download: ['脚本下载失败，请检查链接和网络。', 'Download failed. Check the link and connection.'],
  size: ['单个脚本上限为 1 MiB，备份上限为 64 MiB。', 'Limit of 1 MiB per script or 64 MiB per backup.'],
  html: [
    '收到的是网页，请使用 JS 文件直链或下载原始脚本。',
    'Received a web page. Use the raw JavaScript link or save the original script.'
  ],
  format: [
    '请选择 UTF-8 编码的 JS 脚本或本应用导出的 JSON 备份。',
    'Choose a UTF-8 JS file or a JSON backup exported by this app.'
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

async function initialize(meta: Script['meta']) {
  const deadline = AbortSignal.timeout(6500)
  const { sources } = await invoke(meta, deadline).catch((error) => {
    if (deadline.aborted) throw new LxImportError('timeout')
    throw error
  })
  if (!sources) throw new LxImportError('providers')
  return sources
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
    if (command.type === 'lxExport') return await exportScripts(main, command.id, command.feedback)
    let saved = 0
    const errors: string[] = []
    let entries = list.slice()
    if (command.type === 'lxVerify') {
      const index = entries.findIndex((x) => id(x) === command.id)
      const target = entries[index]
      if (!target) return en ? 'Source unavailable.' : '音源不存在，请重新选择'
      stage = 'script'
      const sources = await initialize(target.meta)
      if (JSON.stringify(sources) === JSON.stringify(target.sources)) return ''
      entries[index] = { ...target, sources }
      if (current === target) next = entries[index]
    } else if (command.type === 'lxImport' || command.type === 'lxImportUrl') {
      const jobs: Job[] =
        command.type === 'lxImportUrl'
          ? [
              {
                label: 'HTTPS',
                load: async () => [await downloadLxScript(command.url, AbortSignal.timeout(12000))]
              }
            ]
          : await pickScript(main)
      if (!jobs.length) return ''
      let bytes = entries.reduce((n, x) => n + Buffer.byteLength(x.meta.rawScript), 0)
      let passed = 0
      const seen = new Map<string, Script>()
      const fail = (name: string, error: unknown) => {
        const code = error instanceof LxImportError ? error.code : stage
        const status = error instanceof LxImportError && error.status ? ' (HTTP ' + error.status + ')' : ''
        const description =
          stage === 'script' && code === 'address'
            ? en
              ? 'Initialization requires a public HTTPS domain. The script requested a blocked address.'
              : '初始化时请求了受限地址，只允许公网域名的 HTTPS 请求。'
            : failures[code][en ? 1 : 0]
        errors.push(name + ' · ' + description + status)
      }
      for (const job of jobs) {
        stage = command.type === 'lxImportUrl' ? 'download' : 'storage'
        let inputs: Input[]
        try {
          inputs = await job.load()
        } catch (error) {
          fail(job.label, error)
          continue
        }
        for (const input of inputs) {
          try {
            stage = 'format'
            const meta = parseScript(input.bytes, input.name)
            let entry = seen.get(meta.rawScript)
            if (!entry) {
              stage = 'script'
              const sources = await initialize(meta)
              const index = entries.findIndex((x) => x.meta.rawScript === meta.rawScript)
              const old = entries[index]
              entry = {
                meta,
                sources,
                bom: input.bytes.subarray(0, 3).toString('hex') === 'efbbbf',
                enabled: old?.enabled ?? false
              }
              if (index < 0) {
                if (bytes + input.bytes.length > limit || entries.length >= 256)
                  throw new LxImportError('storage')
                bytes += input.bytes.length
                entries.push(entry)
              } else entries[index] = entry
              seen.set(meta.rawScript, entry)
            }
            passed++
            if (command.activate !== false) next = { ...entry, enabled: true }
            else if (!next || id(next) === id(entry)) next = entry
          } catch (error) {
            fail(input.name, error)
          }
        }
      }
      saved = seen.size
      if (!passed) return (en ? 'LX source unchanged. ' : 'LX 音源未更改。') + errors.join('\n')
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
    if ('feedback' in command && command.feedback)
      return JSON.stringify({ saved, error: errors.join('\n') })
    return errors.length
      ? (en ? 'Saved valid sources. Failed imports' : '已保存有效音源，以下导入失败') +
          '\n' +
          errors.join('\n')
      : ''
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
  if (!script?.enabled || !sourceManifest(t.source)) return
  const query = musicQuery(t, quality, script.sources)
  if (!query) return
  const diagnostic: LxPlayback = { name: script.meta.name, used: false }
  const cached = recent.get(t)?.get(quality)
  // Leave time for built-in playback if the script or audio server stalls.
  const budget = new AbortController()
  const timer = setTimeout(() => budget.abort(), Math.min(7000, Math.floor(timeoutMs * 0.55)))
  const deadline = AbortSignal.any([signal, budget.signal])
  try {
    const url =
      cached?.script === script && cached.until > Date.now()
        ? cached.url
        : (await invoke(script.meta, deadline, query, diagnostic)).url
    if (!url || current !== script) return
    const raw = await lxAudio(url, range, deadline)
    if (!validMediaRange(raw, range)) {
      await raw.body?.cancel()
      throw Error('incomplete')
    }
    const link =
      cached?.script === script && cached.url === url && cached.until > Date.now()
        ? cached
        : { url, script, until: Date.now() + 45000 }
    const fromStart = raw.status === 200 || /^bytes 0-/i.test(raw.headers.get('content-range') || '')
    const response = rememberDelivery(
      fromStart ? await detectMedia(raw, false, true, t, (range) => lxAudio(url, range, deadline)) : raw,
      link
    )
    if (current !== script) {
      await response.body?.cancel().catch(() => {})
      return
    }
    report?.({ name: script.meta.name, used: true })
    const links = recent.get(t) ?? new Map()
    links.set(quality, link)
    recent.set(t, links)
    return response
  } catch {
    recent.get(t)?.delete(quality)
    signal.throwIfAborted()
    if (current === script) report?.(diagnostic)
  } finally {
    clearTimeout(timer)
  }
}
