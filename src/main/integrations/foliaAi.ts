import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  normalizeFoliaAiEndpoint,
  validFoliaAiEndpoint,
  validFoliaAiKey,
  validFoliaAiModel,
  validFoliaAiProvider,
  type FoliaAiConfig,
  type FoliaAiProbe,
  type FoliaAiModel,
  type FoliaAiStatus,
  type FoliaAiTask
} from '../../shared/foliaAi'

const maxResponseBytes = 1024 * 1024
const timeoutMs = 90000
type RuntimeConfig = Required<FoliaAiConfig> & { provider: NonNullable<FoliaAiConfig['provider']> }
const defaults: RuntimeConfig = {
  endpoint: '',
  model: '',
  enabled: false,
  provider: 'openai',
  autoSegmentation: false,
  autoTheme: false,
  dailyLimit: 0
}
let config = defaults
let apiKey = ''
let revision = 0
let usageFile = ''
let usage = { day: '', requests: 0, promptTokens: 0, completionTokens: 0 }
const jobs = new Map<string, AbortController>()

export class FoliaAiError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
  }
}

export function configureFoliaAi(next: FoliaAiConfig, key?: string) {
  if (!validFoliaAiEndpoint(next.endpoint) || !validFoliaAiModel(next.model))
    throw new FoliaAiError('invalidConfig', '远程 AI 配置无效')
  if (key !== undefined && !validFoliaAiKey(key)) throw new FoliaAiError('invalidKey', 'API Key 无效')
  const normalizedEndpoint = normalizeFoliaAiEndpoint(next.endpoint)
  const normalizedModel = next.model.trim()
  const provider = next.provider ?? 'openai'
  if (!validFoliaAiProvider(provider)) throw new FoliaAiError('invalidConfig', '远程 AI 协议无效')
  const dailyLimit = next.dailyLimit ?? 0
  if (!Number.isInteger(dailyLimit) || dailyLimit < 0 || dailyLimit > 1000)
    throw new FoliaAiError('invalidConfig', '远程 AI 每日额度无效')
  const targetChanged = config.endpoint !== normalizedEndpoint || config.model !== normalizedModel || config.provider !== provider
  const nextKey = key !== undefined ? key.trim() : targetChanged ? '' : apiKey
  const updated = {
    endpoint: normalizedEndpoint,
    model: normalizedModel,
    enabled: next.enabled,
    provider,
    autoSegmentation: !!next.autoSegmentation,
    autoTheme: !!next.autoTheme,
    dailyLimit
  }
  if (apiKey === nextKey && JSON.stringify(config) === JSON.stringify(updated)) return
  for (const controller of jobs.values()) controller.abort()
  config = updated
  apiKey = nextKey
  revision++
}

export function resetFoliaAi() {
  config = defaults
  clearFoliaAiKey()
}

export function clearFoliaAiKey() {
  apiKey = ''
  revision++
  for (const controller of jobs.values()) controller.abort()
}

export function foliaAiStatus(saved: FoliaAiConfig): FoliaAiStatus {
  today()
  return {
    endpoint: config.endpoint,
    model: config.model,
    enabled: saved.enabled && config.enabled,
    provider: config.provider,
    autoSegmentation: config.autoSegmentation,
    autoTheme: config.autoTheme,
    dailyLimit: config.dailyLimit,
    hasKey: !!apiKey,
    revision,
    usage: { ...usage }
  }
}

// Probes never save settings or enable automation. Only the configured target can use its in-memory key.
function target(probe?: FoliaAiProbe) {
  if (!probe) return { ...config, apiKey }
  if (!validFoliaAiEndpoint(probe.endpoint) || (probe.model && !validFoliaAiModel(probe.model)) ||
      !validFoliaAiProvider(probe.provider ?? 'openai') || (probe.apiKey !== undefined && !validFoliaAiKey(probe.apiKey)))
    throw new FoliaAiError('invalidConfig', '请检查远程 AI 配置')
  const endpoint = normalizeFoliaAiEndpoint(probe.endpoint)
  const provider = probe.provider ?? 'openai'
  const matches = endpoint === config.endpoint && provider === config.provider && probe.model === config.model
  return { ...probe, endpoint, enabled: true, provider, apiKey: probe.apiKey?.trim() || (matches ? apiKey : '') }
}

function endpoint(connection: ReturnType<typeof target>, models = false) {
  const { endpoint, provider, model, apiKey, enabled } = connection
  if (!endpoint || !apiKey || (!models && (!model || !enabled)))
    throw new FoliaAiError('notConfigured', '请检查服务、模型和 API Key')
  const gemini = provider === 'gemini'
  const version = gemini ? '/v1beta' : '/v1'
  const action = gemini ? '/models/' + encodeURIComponent(model) + ':generateContent'
    : provider === 'anthropic' ? '/messages' : '/chat/completions'
  const base = endpoint.replace(/\/(?:chat\/completions|messages|models(?:\/[^/]+:generateContent)?)$/, '')
  const prefix = base !== endpoint || /\/v\d+(?:beta)?$/.test(base) ? base : base + version
  return prefix + (models ? '/models' : action)
}

async function boundedText(response: Response) {
  const reader = response.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return text + decoder.decode()
      bytes += value.byteLength
      if (bytes > maxResponseBytes) {
        void reader.cancel().catch(() => undefined)
        throw new FoliaAiError('truncated', '远程 AI 响应过大')
      }
      text += decoder.decode(value, { stream: true })
    }
  } finally {
    reader.releaseLock()
  }
}

function contentOf(value: unknown) {
  if (!value || typeof value !== 'object') return ''
  const choices = (value as { choices?: unknown }).choices
  if (!Array.isArray(choices) || !choices.length || !choices[0] || typeof choices[0] !== 'object') return ''
  const message = (choices[0] as { message?: unknown }).message
  if (!message || typeof message !== 'object') return ''
  const content = (message as { content?: unknown }).content
  if (typeof content === 'string') return content.trim()
  if (!Array.isArray(content)) return ''
  return content
    .map((part) => part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : '')
    .join('')
    .trim()
}

function geminiContentOf(value: unknown) {
  if (!value || typeof value !== 'object') return ''
  const candidates = (value as { candidates?: unknown }).candidates
  const parts = candidates && Array.isArray(candidates) && candidates[0] && typeof candidates[0] === 'object'
    ? (candidates[0] as { content?: unknown }).content
    : undefined
  const items = parts && typeof parts === 'object' ? (parts as { parts?: unknown }).parts : undefined
  return Array.isArray(items)
    ? items.map((part) => part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : '').join('').trim()
    : ''
}

function anthropicContentOf(value: unknown) {
  if (!value || typeof value !== 'object') return ''
  const content = (value as { content?: unknown }).content
  return Array.isArray(content)
    ? content.map((part) => part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : '').join('').trim()
    : ''
}

function promptText(task: FoliaAiTask | 'test', input: { lines?: string[]; title?: string; lyric?: string }) {
  return task === 'test' ? '只返回 JSON {"ok":true}。' : prompt(task, input)
}

export function loadFoliaUsage(profile: string) {
  usageFile = join(profile, 'folia-ai-usage.json')
  usage = { day: '', requests: 0, promptTokens: 0, completionTokens: 0 }
  if (!existsSync(usageFile)) return
  try {
    const { day, requests, promptTokens, completionTokens } = JSON.parse(readFileSync(usageFile, 'utf8'))
    if (typeof day === 'string' && [requests, promptTokens, completionTokens].every(n => Number.isSafeInteger(n) && n >= 0))
      usage = { day, requests, promptTokens, completionTokens }
  } catch { /* Ignore invalid local statistics. */ }
}

function persistUsage() {
  if (!usageFile) return
  try {
    writeFileSync(usageFile + '.tmp', JSON.stringify(usage))
    renameSync(usageFile + '.tmp', usageFile)
  } catch {
    throw new FoliaAiError('storage', '无法保存请求计数，请检查资料目录')
  }
}

function today() {
  const day = new Date().toISOString().slice(0, 10)
  if (usage.day !== day) usage = { day, requests: 0, promptTokens: 0, completionTokens: 0 }
  return day
}

export function checkFoliaQuota(count: number) {
  today()
  if (config.dailyLimit > 0 && usage.requests + count > config.dailyLimit)
    throw new FoliaAiError('quota', '今日剩余请求次数不足')
}

function consumeQuota() {
  checkFoliaQuota(1)
  usage.requests++
  try { persistUsage() } catch (error) { usage.requests--; throw error }
}

function recordUsage(value: Record<string, unknown>) {
  const info = value.usage ?? value.usageMetadata
  if (!info || typeof info !== 'object') return
  const u = info as Record<string, unknown>
  const tokens = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n > 0 && n <= 100000000 ? n : 0
  usage.promptTokens += tokens(u.prompt_tokens ?? u.input_tokens ?? u.promptTokenCount)
  usage.completionTokens += tokens(u.completion_tokens ?? u.output_tokens ?? u.candidatesTokenCount)
  persistUsage()
}

function prompt(task: FoliaAiTask, input: { lines?: string[]; title?: string; lyric?: string }) {
  if (task === 'segmentation') {
    return [
      '你是歌词分词器。只返回 JSON，不要 Markdown，不要解释。',
      '输出格式必须是 {"lines":[["词组1","词组2"], ...]}。',
      '每一行必须按输入顺序返回，拼接后逐字等于原文。不得改字、删标点、合并或跨行借字。',
      JSON.stringify({ lines: input.lines ?? [] })
    ].join('\n')
  }
  return [
    '你是歌曲主题设计器。只返回 JSON，不要 Markdown，不要解释。',
    '输出字段必须为 name、background、textPrimary、accent、lyricHighlight、spectrum、mode。',
    '颜色须为 #RRGGBB，mode 只能是 LIGHT 或 DARK。正文和背景对比度至少 4.5，歌词高亮至少 3。',
    JSON.stringify({ title: input.title ?? '', lyric: input.lyric ?? '' })
  ].join('\n')
}

async function runJob<T>(jobId: string | undefined, duration: number, run: (signal: AbortSignal) => Promise<T>) {
  const id = jobId ?? crypto.randomUUID()
  if (jobs.has(id)) throw new FoliaAiError('busy', '该请求正在处理中')
  const controller = new AbortController()
  jobs.set(id, controller)
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; controller.abort() }, duration)
  try {
    const result = await run(controller.signal)
    controller.signal.throwIfAborted()
    return result
  } catch (error) {
    if (controller.signal.aborted)
      throw new FoliaAiError(timedOut ? 'timeout' : 'cancelled', timedOut ? '远程 AI 请求超时' : '远程 AI 请求已取消')
    if (error instanceof FoliaAiError) throw error
    throw new FoliaAiError('network', '无法连接远程 AI 服务')
  } finally {
    clearTimeout(timer)
    jobs.delete(id)
  }
}

async function readResponse(response: Response, signal: AbortSignal): Promise<Record<string, unknown>> {
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined)
    throw new FoliaAiError(response.status === 401 || response.status === 403 ? 'denied' : response.status === 429 ? 'rateLimited' : 'network', '远程 AI 请求失败（' + response.status + '）')
  }
  const text = await boundedText(response)
  signal.throwIfAborted()
  try {
    const data: unknown = JSON.parse(text)
    if (data && typeof data === 'object' && !Array.isArray(data)) return data as Record<string, unknown>
  } catch { /* Never return the provider response in errors. */ }
  throw new FoliaAiError('invalidShape', '远程 AI 返回的 JSON 无效')
}

export async function requestFoliaAi(
  task: FoliaAiTask | 'test',
  input: { lines?: string[]; title?: string; lyric?: string },
  fetchImpl: typeof fetch = fetch,
  jobId?: string,
  probe?: FoliaAiProbe
) {
  const connection = target(task === 'test' ? probe : undefined)
  const { provider, apiKey, model } = connection
  const url = endpoint(connection)
  return runJob(jobId, timeoutMs, async (signal) => {
    consumeQuota()
    const promptBody = promptText(task, input)
    const common = {
      method: 'POST',
      redirect: 'error' as const,
      credentials: 'omit' as const,
      signal,
      headers: { accept: 'application/json', 'content-type': 'application/json' }
    }
    const request = provider === 'gemini'
      ? {
          ...common,
          headers: { ...common.headers, 'x-goog-api-key': apiKey },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: promptBody }] }], generationConfig: { temperature: 0.2, maxOutputTokens: task === 'segmentation' ? 4096 : 512 } })
        }
      : provider === 'anthropic'
        ? {
            ...common,
            headers: { ...common.headers, 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
            body: JSON.stringify({ model, max_tokens: task === 'segmentation' ? 4096 : 512, temperature: 0.2, system: '你是一个严格输出 JSON 的助手。', messages: [{ role: 'user', content: promptBody }] })
          }
        : {
            ...common,
            headers: { ...common.headers, authorization: 'Bearer ' + apiKey },
            body: JSON.stringify({ model, messages: [{ role: 'system', content: promptBody }], temperature: 0.2, max_tokens: task === 'segmentation' ? 4096 : 512 })
          }
    const body = await readResponse(await fetchImpl(url, request), signal)
    recordUsage(body)
    const finish = body.stop_reason ?? (Array.isArray(body.choices) && body.choices[0]?.finish_reason)
    const geminiFinish = Array.isArray(body.candidates) && body.candidates[0]?.finishReason
    if (finish === 'length' || finish === 'max_tokens' || geminiFinish === 'MAX_TOKENS')
      throw new FoliaAiError('truncated', '模型输出达到长度上限')
    const content = provider === 'gemini' ? geminiContentOf(body) : provider === 'anthropic' ? anthropicContentOf(body) : contentOf(body)
    if (!content) throw new FoliaAiError('noText', '远程 AI 没有返回正文')
    return content
  })
}

export function cancelFoliaAi(jobId: string) {
  const controller = jobs.get(jobId)
  if (!controller) return false
  controller.abort()
  return true
}

export async function discoverFoliaAiModels(fetchImpl: typeof fetch = fetch, jobId?: string, probe?: FoliaAiProbe): Promise<FoliaAiModel[]> {
  const connection = target(probe)
  const { provider, apiKey } = connection
  const url = endpoint(connection, true)
  return runJob(jobId, 30000, async (signal) => {
    const headers = new Headers({ accept: 'application/json' })
    if (provider === 'gemini') headers.set('x-goog-api-key', apiKey)
    else if (provider === 'anthropic') {
      headers.set('x-api-key', apiKey)
      headers.set('anthropic-version', '2023-06-01')
    } else headers.set('authorization', 'Bearer ' + apiKey)
    const response = await fetchImpl(url, { method: 'GET', redirect: 'error', credentials: 'omit', headers, signal })
    const body = await readResponse(response, signal)
    const raw = provider === 'gemini' ? body.models : body.data
    if (!Array.isArray(raw)) throw new FoliaAiError('invalidShape', '模型列表格式无效')
    const models = new Map<string, FoliaAiModel>()
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      if (provider === 'gemini' && Array.isArray(item.supportedGenerationMethods) &&
        !item.supportedGenerationMethods.includes('generateContent')) continue
      const id = typeof item.id === 'string' ? item.id : typeof item.name === 'string' ? item.name.replace(/^models\//, '') : ''
      if (validFoliaAiModel(id)) models.set(id, { id, name: id, provider })
      if (models.size >= 200) break
    }
    return [...models.values()]
  })
}
