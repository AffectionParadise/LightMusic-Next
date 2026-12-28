import { detectMedia, rememberDelivery } from '../../services/media/mediaInspection'
import { validMediaRange } from '../../services/media/mediaResponse'
import { sourceManifest } from '../../shared/sources'
import { BrowserWindow, dialog } from 'electron'
import { readFile, writeFile, stat, rename, unlink } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { z } from 'zod'
import type { Local, State, LxCommand, LxPlayback } from '../../shared/model'
import type { AudioLevel } from '../../shared/quality'
import { LxImportError, lxAudio, musicQuery } from '../../services/integrations/lx'
import { catalogTracks, sourceTier } from './pluginCatalog'
import { checkCatalogue } from '../../services/media/mediaPolicy'
import {
  libraryLimit as limit,
  sourceLink,
  type SourceJob as Job
} from '../../services/integrations/sourcePackages'
import { type Script, stored } from './lxScript'
import { invoke } from './lxWorker'
import { original, pickScript, batches, parseScript } from './lxImport'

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
