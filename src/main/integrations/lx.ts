import { lxRendition } from './lxRendition'
import { sourceManifest } from '../../shared/sources'
import { BrowserWindow, dialog } from 'electron'
import { readFile, writeFile, stat, rename, unlink } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { z } from 'zod'
import type { Local, State, LxBatchResult, LxCommand, LxPlayback } from '../../shared/model'
import type { AudioLevel } from '../../shared/quality'
import { LxImportError, musicQuery } from '../../services/integrations/lx'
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

async function exportScripts(main: BrowserWindow, key?: string, feedback?: boolean, entries = list) {
  const single = key ? entries.find((x) => id(x) === key) : undefined
  if (!entries.length || (key && !single)) throw Error('Unknown source')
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
        scripts: entries.map((x) => ({ name: x.meta.name, text: original(x) }))
      })
  if (Buffer.byteLength(data) > limit) throw new LxImportError('size')
  await writeFile(filePath, data, { mode: 0o600 })
  return feedback ? JSON.stringify({ saved: single ? 1 : entries.length }) : ''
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

function scriptFailure(error: unknown, en: boolean, fallback: keyof typeof failures) {
  const code = error instanceof LxImportError ? error.code : fallback
  const status = error instanceof LxImportError && error.status ? ' (HTTP ' + error.status + ')' : ''
  const description = fallback === 'script' && code === 'address'
    ? en
      ? 'Initialization requires a public HTTPS domain. The script requested a blocked address.'
      : '初始化时请求了受限地址，只允许公网域名的 HTTPS 请求。'
    : failures[code][en ? 1 : 0]
  return description + status
}

let operation: { controller: AbortController; token?: string } | undefined
async function initialize(meta: Script['meta'], signal?: AbortSignal) {
  const timer = AbortSignal.timeout(6500)
  const deadline = signal ? AbortSignal.any([signal, timer]) : timer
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
function incompatible(script?: Script) {
  return script?.enabled && !Object.keys(script.sources).length &&
    !(script.meta.extension?.search && script.meta.extension.resolver)
}

async function verify(target: Script, signal?: AbortSignal) {
  const meta = { ...target.meta }
  const sources = await initialize(meta, signal)
  const updated = { ...target, meta, sources }
  if (incompatible(updated)) throw new LxImportError('providers')
  return updated
}

// 在暂存副本上串行校验。每次只保留一个隔离窗口，失败项继续沿用上次成功的配置。
async function verifyBatch(entries: Script[], ids: Set<string>, signal: AbortSignal, en: boolean, progress: (id: string) => void) {
  const failed: NonNullable<LxBatchResult['failed']> = []
  const result = { saved: 0, failed }
  for (const [index, target] of entries.entries()) {
    const key = id(target)
    if (!ids.has(key)) continue
    signal.throwIfAborted()
    progress(key)
    try {
      entries[index] = await verify(target, signal)
      result.saved++
    } catch (error) {
      result.failed.push({ id: key, error: scriptFailure(error, en, 'script') })
    }
  }
  signal.throwIfAborted()
  return result
}

let configuring = false
export async function configureLx(command: LxCommand, main: BrowserWindow, profile: string, s: State) {
  const file = join(profile, 'lx-source.json')
  const en = s.prefs.language === 'en'
  if (command.type === 'lxCancel') {
    if (operation && command.token === operation.token) operation.controller.abort()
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
    let result: LxBatchResult | undefined
    if ('ids' in command) {
      // 在同一把配置锁内按原库顺序解析目标，任一目标失效就放弃整个请求。
      const ids = new Set(command.ids)
      const targets = entries.filter(x => ids.has(id(x)))
      if (!targets.length || targets.length !== command.ids.length)
        return en ? 'The library changed. Review your selection.' : '音源库已变化，请重新确认所选项。'
      if (command.type === 'lxBatchExport') return await exportScripts(main, undefined, true, targets)
      if (command.type === 'lxBatchDelete') {
        if (command.active !== (current?.enabled ? id(current) : null))
          return en ? 'The active source changed. Review your selection.' : '当前音源已切换，请重新确认所选项。'
        entries = entries.filter(x => !ids.has(id(x)))
        if (current && ids.has(id(current))) next = entries[0] ? { ...entries[0], enabled: false } : undefined
        result = { saved: targets.length, failed: [] }
      } else {
        operation = { token: command.token, controller: new AbortController() }
        result = await verifyBatch(entries, ids, operation.controller.signal, en, key => {
          main.webContents.send('lx-progress', { token: command.token, id: key })
        })
        if (!result.saved) return JSON.stringify(result)
        if (current) next = entries[list.indexOf(current)]
      }
    } else if (command.type === 'lxVerify') {
      const index = entries.findIndex((x) => id(x) === command.id)
      const target = entries[index]
      if (!target) return en ? 'Source unavailable.' : '音源不存在，请重新选择'
      stage = 'script'
      entries[index] = await verify(target)
      if (current === target) next = entries[index]
    } else if (command.type === 'lxImport' || command.type === 'lxImportUrl') {
      operation = { controller: new AbortController() }
      const { signal } = operation.controller
      const jobs: Job[] = command.type === 'lxImportUrl'
        ? [{ label: 'HTTPS', load: async () => [await sourceLink(command.url, signal)] }]
        : await pickScript(main)
      if (!jobs.length) return ''
      let bytes = entries.reduce((n, x) => n + Buffer.byteLength(x.meta.rawScript), 0)
      let passed = 0
      const seen = new Map<string, Script>()
      const fail = (name: string, error: unknown) => {
        errors.push(name + ' · ' + scriptFailure(error, en, stage))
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
              const sources = await initialize(meta, signal)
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
    if (incompatible(next))
      return en ? 'This plugin needs its native player.' : '此插件需要原播放器支持，无法接管轻音播放。'
    stage = 'storage'
    if (next) {
      const selected = id(next)
      entries = entries.map((x) => (id(x) === selected ? next! : x.enabled ? { ...x, enabled: false } : x))
      const json = JSON.stringify({ version: 2, selected, scripts: entries })
      if (Buffer.byteLength(json) > limit) throw Error('LX storage limit')
      await writeFile(file + '.tmp', json, { mode: 0o600 })
      try {
        operation?.controller.signal.throwIfAborted()
        await rename(file + '.tmp', file)
      } catch (error) {
        await unlink(file + '.tmp').catch(() => {})
        throw error
      }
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
    if (result) return JSON.stringify(result)
    if ('feedback' in command && command.feedback)
      return JSON.stringify({ saved, error: errors.join('\n') })
    return errors.length
      ? (en ? 'Saved valid sources. Failed imports' : '已保存有效音源，以下导入失败') +
          '\n' +
          errors.join('\n')
      : ''
  } catch (error) {
    if (operation?.controller.signal.aborted) {
      if (operation.token) return JSON.stringify({ saved: 0, cancelled: true } satisfies LxBatchResult)
      return en ? 'Import cancelled. No changes saved.' : '已取消导入，未更改音源库。'
    }
    const code = error instanceof LxImportError ? error.code : stage
    const status = error instanceof LxImportError && error.status ? ' (HTTP ' + error.status + ')' : ''
    return (en ? 'No sources changed. ' : '音源库未更改。') + failures[code][en ? 1 : 0] + status
  } finally {
    operation = undefined
    configuring = false
  }
}

export async function lxStream(
  t: Local,
  range: string | null,
  signal: AbortSignal,
  quality: AudioLevel,
  timeoutMs: number,
  report?: (result: LxPlayback) => void,
  probeOnly = false
) {
  const script = current
  if (!script?.enabled) return
  const native = t.source === 'LX'
  if (native) {
    if (
      t.remote?.plugin !== id(script) ||
      t.video ||
      t.path ||
      !script.meta.extension?.search ||
      !script.meta.extension.resolver
    )
      throw Error('Plugin not selected')
    checkCatalogue(t, 'play')
  } else if (!sourceManifest(t.source)) return
  const query = native ? undefined : musicQuery(t, quality, script.sources)
  if (!query && !native) return
  const diagnostic: LxPlayback = { name: script.meta.name, used: false }
  try {
    const response = await lxRendition(
      t,
      range,
      signal,
      quality,
      native ? timeoutMs : Math.min(7000, Math.floor(timeoutMs * 0.55)),
      probeOnly,
      script,
      () => current === script && script.enabled,
      (level) => {
        if (native)
          return {
            type: sourceTier(level, script.meta.extension!.qualities),
            resolve: (probe) => pluginUrl(script, t, level, probe, diagnostic)
          }
        const candidate = level === quality ? query : musicQuery(t, level, script.sources)
        if (candidate)
          return {
            type: candidate.info.type,
            resolve: async (probe) => (await invoke(script.meta, probe, candidate, diagnostic)).url
          }
      }
    )
    report?.({ name: script.meta.name, used: true })
    return response
  } catch {
    signal.throwIfAborted()
    if (current === script) report?.(diagnostic)
  }
}
