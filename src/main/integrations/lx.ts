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
  LxImportError,
  lxAudio,
  lxRequest,
  musicQuery,
  publicUrl
} from '../../services/integrations/lx'
import md5 from 'blueimp-md5/js/md5.js?raw'
import bootstrap from '../lxWorker.js?raw'
import adapters from '../sourceWorker.js?raw'
import { catalogTracks, sourceTier, type CatalogRequest } from './pluginCatalog'
import { checkCatalogue } from '../../services/media/mediaPolicy'
import {
  libraryLimit as limit, scriptLimit, sourceArchive, sourceJobs, sourceLink,
  type SourceFile as Input, type SourceJob as Job
} from '../../services/integrations/sourcePackages'

// 在工作线程内运行随附的 UMD 实现，不提供 Node 桥接。
declare const LX_HTML_PARSER: string
const worker = [md5, adapters, bootstrap].join('\n;\n')
const extension = z.object({
  format: z.enum(['MusicFree', 'Ceru v2', 'Ceru v3', 'Baka V2', 'MyGo']),
  identity: z.string().min(1).max(150), name: z.string().min(1).max(100),
  version: z.string().max(40), author: z.string().max(100), description: z.string().max(512),
  search: z.boolean(), resolver: z.boolean(), qualities: z.array(z.string().max(32)).max(20)
}).refine(v => v.search || v.resolver)

function mappedProviders(v: z.infer<typeof extension>) {
  // 仅用注册的平台键映射，标题和文件名都不参与播放路由。
  const ids: Record<string, string> = {
    netease: 'wy', qq: 'tx', kugou: 'kg', kuwo: 'kw', migu: 'mg', qishui: 'qs'
  }
  const key = v.identity.toLowerCase().replace(/^ceru\./, '').replace(/\.v\d+$/, '')
  // MyGo 等聚合插件使用自己的曲目编号，不能从内置平台编号推断。
  const names = Object.hasOwn(ids, key) ? [ids[key]] : []
  if (!v.resolver || !names.length) return {}
  const aliases: Record<string, string> = {
    standard: '128k', high: '320k', lossless: 'flac', super: 'flac24bit', hires: 'flac24bit'
  }
  const tiers = new Set(v.qualities.map(q => aliases[q] || q))
  const levels = ['128k', '320k', 'flac', 'flac24bit'].filter(q => tiers.has(q))
  return Object.fromEntries(names.map(n => [n, levels.length ? levels : ['128k']]))
}

const metadata = z.object({
  name: z.string().min(1).max(100),
  version: z.string().max(40),
  author: z.string().max(100),
  description: z.string().max(512),
  homepage: z.string().max(512),
  rawScript: z.string().min(1).max(scriptLimit),
  extension: extension.optional()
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
const hashes = new WeakMap<Script['meta'], string>()
function id(v: Script) {
  const value = hashes.get(v.meta) || createHash('sha256').update(v.meta.rawScript).digest('hex')
  hashes.set(v.meta, value)
  return value
}
const recent = new WeakMap<Local, Map<AudioLevel, { script: Script; url: string; until: number }>>()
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
async function invoke(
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


// 仅按用户选中的插件执行搜索。旧结果不得调用新插件，也不能把原始实体交给渲染进程。
type Matches = ReturnType<typeof catalogTracks>
let search: { token: string; script: Script; controller: AbortController; matches?: Matches } | undefined
const selectedEntities = new Map<string, { entry: NonNullable<ReturnType<Matches['get']>>; until: number }>()
export function cancelLxSearch(token?: string) {
  if (!search || (token && search.token !== token)) return
  search.controller.abort()
  search = undefined
}

async function lookup(script: Script, query: string, signal: AbortSignal) {
  const result = await invoke(script.meta, signal, { kind: 'search', query })
  signal.throwIfAborted()
  if (script !== current || !result.rows) throw Error('Stale search')
  return catalogTracks(id(script), result.rows, script.meta.extension?.format)
}

export async function searchLx(key: string, query: string, token: string, en: boolean) {
  const script = current
  if (!script?.enabled || !script.meta.extension?.search || !script.meta.extension.resolver || key !== id(script))
    return en ? 'Select the source again.' : '请重新选择音源'
  cancelLxSearch()
  const controller = new AbortController()
  search = { script, token, controller }
  try {
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)])
    const matches = await lookup(script, query, signal)
    if (search?.controller !== controller) return ''
    search.matches = matches
    return JSON.stringify({ items: Array.from(matches.values(), ({ track }) => ({
      key: track.id, title: track.title, artist: track.artist, restricted: track.restricted
    })) })
  } catch {
    if (controller.signal.aborted) return ''
    return en ? 'Search failed. Check the source or try again.' : '搜索失败，请检查音源服务或稍后重试'
  }
}

export function takeLxTrack(token: string, key: string) {
  if (!search || search.token !== token || search.script !== current || !current?.enabled) return
  const entry = search.matches?.get(key)
  if (!entry || entry.track.restricted) return
  // 连续切歌时仅短暂复用所点条目的原始数据。重开后按标题重新查询并严格校验原编号。
  selectedEntities.set(key, { entry, until: Date.now() + 60000 })
  if (selectedEntities.size > 20) selectedEntities.delete(selectedEntities.keys().next().value!)
  return entry.track
}

async function pluginUrl(script: Script, t: Local, quality: AudioLevel, signal: AbortSignal, diagnostic: LxPlayback) {
  const cached = selectedEntities.get(t.id)
  const entry = cached && cached.until > Date.now()
    ? cached.entry
    : (await lookup(script, t.title, signal)).get(t.id)
  if (!entry || entry.track.restricted || entry.track.title !== t.title || entry.track.artist !== t.artist)
    throw Error('Track unavailable')
  const type = sourceTier(quality, script.meta.extension!.qualities)
  return (await invoke(script.meta, signal, { kind: 'entity', info: { type, entity: entry.entity } }, diagnostic)).url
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
    qualities: x.sources,
    extension: x.meta.extension && {
      format: x.meta.extension.format, identity: x.meta.extension.identity,
      resolver: x.meta.extension.resolver, search: x.meta.extension.search,
      qualities: x.meta.extension.qualities
    }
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
  if (bytes.length > scriptLimit) throw new LxImportError('size')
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

// 备份仅含脚本文本与显示名，不信任其他用户提供文件中的能力声明和激活状态。
const backup = z.object({
  format: z.literal('LightMusic-LX-1'),
  scripts: z
    .array(
      z.object({
        name: z.string().max(100),
        text: z
          .string()
          .min(1)
          .max(scriptLimit + 1)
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
async function pickScript(main: BrowserWindow): Promise<Job[]> {
  const { filePaths, canceled } = await dialog.showOpenDialog(main, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'LightMusic', extensions: ['js', 'json', 'zip'] }]
  })
  if (canceled) return []
  return filePaths.map((path) => ({
    label: basename(path),
    load: async () => {
      const info = await stat(path)
      if (!info.isFile() || !/\.(?:js|json|zip)$/i.test(path)) throw new LxImportError('format')
      if (info.size > (/\.js$/i.test(path) ? scriptLimit : limit)) throw new LxImportError('size')
      return [{ bytes: await readFile(path), name: basename(path) }]
    }
  }))
}

type Batch = { label: string; inputs?: Input[]; error?: unknown }
async function* batches(jobs: Job[], signal: AbortSignal): AsyncGenerator<Batch> {
  let count = 0
  for (const job of jobs) {
    signal.throwIfAborted()
    try {
      const [file] = await job.load()
      if (/\.zip$/i.test(file.name) || file.bytes.subarray(0, 4).toString('hex') === '504b0304') {
        const inputs = sourceArchive(file.bytes)
        count += inputs.length
        if (count > 256) throw new LxImportError('size')
        yield { label: job.label, inputs }
      } else if (/\.json$/i.test(file.name) || /^\s*\{\s*"/.test(file.bytes.subarray(0, 100).toString())) {
        let doc: unknown
        try {
          doc = JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(file.bytes))
        } catch {
          throw new LxImportError('format')
        }
        const copy = backup.safeParse(doc)
        if (copy.success) {
          count += copy.data.scripts.length
          if (count > 256) throw new LxImportError('size')
          yield { label: job.label, inputs: copy.data.scripts.map(x => ({ name: x.name, bytes: Buffer.from(x.text) })) }
          continue
        }
        const items = sourceJobs(doc, signal)
        count += items.length
        if (count > 256) throw new LxImportError('size')
        // 网络并发有界，校验和激活严格遵循清单顺序。
        for (let i = 0; i < items.length; i += 4) {
          signal.throwIfAborted()
          const chunk = items.slice(i, i + 4)
          const results = await Promise.allSettled(chunk.map(item => item.load()))
          for (const [j, item] of results.entries()) {
            const label = chunk[j].label
            yield item.status === 'fulfilled' ? { label, inputs: item.value } : { label, error: item.reason }
          }
        }
      } else {
        if (++count > 256) throw new LxImportError('size')
        yield { label: job.label, inputs: [file] }
      }
    } catch (error) {
      yield { label: job.label, error }
    }
  }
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
  size: ['单脚本限 5 MiB，离线包限 16 MiB，音源库限 256 项、64 MiB。', 'Limits: 5 MiB per script, 16 MiB per ZIP, 256 entries and 64 MiB in total.'],
  checksum: ['文件与清单中的 SHA-256 不符，已拒绝导入。', 'SHA-256 mismatch. File rejected.'],
  subscription: ['无法识别订阅清单或插件地址。', 'Unrecognized subscription or plugin location.'],
  html: [
    '收到的是网页，请使用 JS 文件直链或下载原始脚本。',
    'Received a web page. Use the raw JavaScript link or save the original script.'
  ],
  format: [
    '请选择 UTF-8 脚本、JSON 清单、轻音备份或 ZIP 离线包。',
    'Choose a UTF-8 script, JSON subscription, LightMusic backup or ZIP archive.'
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

let importing: AbortController | undefined
async function initialize(meta: Script['meta']) {
  const timer = AbortSignal.timeout(6500)
  const deadline = importing ? AbortSignal.any([importing.signal, timer]) : timer
  const { sources, details } = await invoke(meta, deadline).catch((error) => {
    if (deadline.aborted) throw new LxImportError('timeout')
    throw error
  })
  if (!sources) throw new LxImportError('providers')
  if (details) {
    meta.extension = details
    meta.name = details.format === 'MyGo' && meta.name.startsWith('MyGo · ') ? meta.name : details.name
    meta.version = details.version || meta.version
    meta.author = details.author || meta.author
    meta.description = details.description || meta.description
  }
  return sources
}
let configuring = false
export async function configureLx(command: LxCommand, main: BrowserWindow, profile: string, s: State) {
  const file = join(profile, 'lx-source.json')
  const en = s.prefs.language === 'en'
  if (command.type === 'lxCancel') {
    importing?.abort()
    return ''
  }
  if (configuring) return en ? 'A source operation is in progress.' : '正在处理音源，请稍候'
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
      const meta = { ...target.meta }
      const sources = await initialize(meta)
      entries[index] = { ...target, meta, sources }
      if (current === target) next = entries[index]
    } else if (command.type === 'lxImport' || command.type === 'lxImportUrl') {
      importing = new AbortController()
      const signal = importing.signal
      const jobs: Job[] = command.type === 'lxImportUrl'
        ? [{ label: 'HTTPS', load: async () => [await sourceLink(command.url, signal)] }]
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
      for await (const { label, inputs, error } of batches(jobs, signal)) {
        signal.throwIfAborted()
        stage = command.type === 'lxImportUrl' ? 'download' : 'storage'
        if (!inputs) {
          fail(label, error)
          continue
        }
        for (const input of inputs) {
          signal.throwIfAborted()
          try {
            stage = 'format'
            const meta = parseScript(input.bytes, input.name)
            if (input.version) meta.version = input.version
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
                  throw new LxImportError('size')
                bytes += input.bytes.length
                entries.push(entry)
              } else entries[index] = entry
              seen.set(meta.rawScript, entry)
            }
            passed++
            if (command.activate !== false && Object.keys(entry.sources).length) next = { ...entry, enabled: true }
            else if (!next || id(next) === id(entry) || (!Object.keys(next.sources).length && Object.keys(entry.sources).length)) next = entry
          } catch (error) {
            fail(input.name, error)
          }
        }
      }
      signal.throwIfAborted()
      saved = seen.size
      if (!passed) return (en ? 'No sources changed. ' : '音源库未更改。') + errors.join('\n')
    } else if (command.type === 'lxSelect' || command.type === 'lxDelete' || command.type === 'lxRemove') {
      const target = 'id' in command ? entries.find((x) => id(x) === command.id) : current
      if (!target) return en ? 'Source unavailable.' : '音源不存在，请重新选择'
      if (command.type === 'lxSelect') next = { ...target, enabled: true }
      else {
        entries = entries.filter((x) => x !== target)
        if (target === current) next = entries[0] ? { ...entries[0], enabled: false } : undefined
      }
    } else if (current) next = { ...current, enabled: !current.enabled }
    if (next?.enabled && !Object.keys(next.sources).length && !(next.meta.extension?.search && next.meta.extension.resolver))
      return en ? 'This plugin needs its native player.' : '此插件需要原播放器支持，无法接管轻音播放。'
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
    if (current !== next) {
      cancelLxSearch()
      selectedEntities.clear()
    }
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
    if (importing?.signal.aborted) return en ? 'Import cancelled. No changes saved.' : '已取消导入，未更改音源库。'
    const code = error instanceof LxImportError ? error.code : stage
    const status = error instanceof LxImportError && error.status ? ' (HTTP ' + error.status + ')' : ''
    return (en ? 'No sources changed. ' : '音源库未更改。') + failures[code][en ? 1 : 0] + status
  } finally {
    importing = undefined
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
  const native = t.source === 'LX'
  if (native) {
    if (t.remote?.plugin !== id(script) || t.video || t.path || !script.meta.extension?.search ||
        !script.meta.extension.resolver) throw Error('Plugin not selected')
    checkCatalogue(t, 'play')
  } else if (!sourceManifest(t.source)) return
  const query = native ? undefined : musicQuery(t, quality, script.sources)
  if (!query && !native) return
  const diagnostic: LxPlayback = { name: script.meta.name, used: false }
  const cached = recent.get(t)?.get(quality)
  // 脚本或音频服务器停滞时，为内置播放留足时间。
  const budget = new AbortController()
  const timer = setTimeout(() => budget.abort(), native ? timeoutMs : Math.min(7000, Math.floor(timeoutMs * 0.55)))
  const deadline = AbortSignal.any([signal, budget.signal])
  try {
    const url =
      cached?.script === script && cached.until > Date.now()
        ? cached.url
        : native ? await pluginUrl(script, t, quality, deadline, diagnostic)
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
    if (cached && recent.get(t)?.get(quality) === cached) recent.get(t)?.delete(quality)
    signal.throwIfAborted()
    if (current === script) report?.(diagnostic)
  } finally {
    clearTimeout(timer)
  }
}
