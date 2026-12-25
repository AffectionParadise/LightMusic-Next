import {
  normalizeFoliaAiEndpoint,
  validFoliaAiEndpoint,
  validFoliaAiKey,
  validFoliaAiModel,
  validFoliaAiProvider,
  type FoliaAiConfig,
  type FoliaAiModel,
  type FoliaAiStatus,
  type FoliaAiTask
} from '../../shared/foliaAi'

const maxResponseBytes = 1024 * 1024
const timeoutMs = 90000
type RuntimeConfig = Required<FoliaAiConfig> & { provider: NonNullable<FoliaAiConfig['provider']> }
let config: RuntimeConfig = {
  endpoint: '',
  model: '',
  enabled: false,
  provider: 'openai',
  autoSegmentation: false,
  autoTheme: false,
  dailyLimit: 0
}
let apiKey = ''
let revision = 0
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
  if (targetChanged || !next.enabled) for (const controller of jobs.values()) controller.abort()
  config = {
    endpoint: normalizedEndpoint,
    model: normalizedModel,
    enabled: next.enabled,
    provider,
    autoSegmentation: !!next.autoSegmentation,
    autoTheme: !!next.autoTheme,
    dailyLimit
  }
  if (key !== undefined) apiKey = key.trim()
  else if (targetChanged) apiKey = ''
  revision++
}

export function clearFoliaAiKey() {
  apiKey = ''
  revision++
  for (const controller of jobs.values()) controller.abort()
}

export function foliaAiStatus(saved: FoliaAiConfig): FoliaAiStatus {
  const day = new Date().toISOString().slice(0, 10)
  if (usage.day !== day) usage = { day, requests: 0, promptTokens: 0, completionTokens: 0 }
  return {
    endpoint: saved.endpoint || config.endpoint,
    model: saved.model || config.model,
    enabled: saved.enabled && config.enabled,
    provider: config.provider,
    autoSegmentation: config.autoSegmentation,
    autoTheme: config.autoTheme,
    dailyLimit: config.dailyLimit,
    hasKey: !!apiKey,
    revision,
    usage
  }
}

function endpoint() {
  if (!config.endpoint || !config.model || !apiKey || !config.enabled)
    throw new FoliaAiError('notConfigured', '请先启用远程 AI 并填写 API Key')
  if (config.provider === 'gemini') {
    if (config.endpoint.includes(':generateContent')) return config.endpoint
    const base = config.endpoint.endsWith('/v1beta') ? config.endpoint : config.endpoint + '/v1beta'
    return base + '/models/' + encodeURIComponent(config.model) + ':generateContent'
  }
  if (config.provider === 'anthropic') {
    return config.endpoint.endsWith('/messages')
      ? config.endpoint
      : config.endpoint + (config.endpoint.endsWith('/v1') ? '' : '/v1') + '/messages'
  }
  return config.endpoint.endsWith('/chat/completions')
    ? config.endpoint
    : config.endpoint + (config.endpoint.endsWith('/v1') ? '' : '/v1') + '/chat/completions'
}

async function boundedText(response: Response) {
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.byteLength > maxResponseBytes) throw new FoliaAiError('truncated', '远程 AI 响应过大')
  return new TextDecoder().decode(bytes)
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

function today() {
  const day = new Date().toISOString().slice(0, 10)
  if (usage.day !== day) usage = { day, requests: 0, promptTokens: 0, completionTokens: 0 }
  return day
}

function consumeQuota() {
  today()
  if (config.dailyLimit > 0 && usage.requests >= config.dailyLimit)
    throw new FoliaAiError('quota', '已达到远程 AI 今日请求上限')
  usage.requests++
}

function recordUsage(value: unknown) {
  if (!value || typeof value !== 'object') return
  const u = (value as { usage?: unknown }).usage
  if (!u || typeof u !== 'object') return
  const promptTokens = Number((u as { prompt_tokens?: unknown; input_tokens?: unknown }).prompt_tokens ?? (u as { input_tokens?: unknown }).input_tokens)
  const completionTokens = Number((u as { completion_tokens?: unknown; output_tokens?: unknown }).completion_tokens ?? (u as { output_tokens?: unknown }).output_tokens)
  if (Number.isFinite(promptTokens)) usage.promptTokens += Math.max(0, Math.floor(promptTokens))
  if (Number.isFinite(completionTokens)) usage.completionTokens += Math.max(0, Math.floor(completionTokens))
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
    '颜色必须是 6 位十六进制格式，mode 只能是 LIGHT 或 DARK。',
    JSON.stringify({ title: input.title ?? '', lyric: input.lyric ?? '' })
  ].join('\n')
}

export async function requestFoliaAi(
  task: FoliaAiTask | 'test',
  input: { lines?: string[]; title?: string; lyric?: string },
  fetchImpl: typeof fetch = fetch,
  jobId?: string
) {
  const url = endpoint()
  if (task !== 'test') consumeQuota()
  const controller = new AbortController()
  if (jobId) jobs.set(jobId, controller)
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  try {
    const promptBody = promptText(task, input)
    const common = {
      method: 'POST',
      redirect: 'error' as const,
      credentials: 'omit' as const,
      signal: controller.signal,
      headers: { accept: 'application/json', 'content-type': 'application/json' }
    }
    const request = config.provider === 'gemini'
      ? {
          ...common,
          headers: { ...common.headers, 'x-goog-api-key': apiKey },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: promptBody }] }], generationConfig: { temperature: 0.2, maxOutputTokens: task === 'segmentation' ? 4096 : 512 } })
        }
      : config.provider === 'anthropic'
        ? {
            ...common,
            headers: { ...common.headers, 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
            body: JSON.stringify({ model: config.model, max_tokens: task === 'segmentation' ? 4096 : 512, temperature: 0.2, system: '你是一个严格输出 JSON 的助手。', messages: [{ role: 'user', content: promptBody }] })
          }
        : {
            ...common,
            headers: { ...common.headers, authorization: 'Bearer ' + apiKey },
            body: JSON.stringify({ model: config.model, messages: [{ role: 'system', content: promptBody }], temperature: 0.2, max_tokens: task === 'segmentation' ? 4096 : 512 })
          }
    const response = await fetchImpl(url, request)
    const text = await boundedText(response)
    if (controller.signal.aborted) throw new FoliaAiError('cancelled', '远程 AI 请求已取消')
    if (!response.ok) {
      try { recordUsage(JSON.parse(text)) } catch { /* Provider errors may have an empty body. */ }
      throw new FoliaAiError(response.status === 401 || response.status === 403 ? 'denied' : response.status === 429 ? 'rateLimited' : 'network', '远程 AI 请求失败（' + response.status + '）')
    }
    let body: unknown
    try { body = JSON.parse(text) } catch { throw new FoliaAiError('invalidShape', '远程 AI 返回的 JSON 无效') }
    recordUsage(body)
    const content = config.provider === 'gemini' ? geminiContentOf(body) : config.provider === 'anthropic' ? anthropicContentOf(body) : contentOf(body)
    if (!content) throw new FoliaAiError('noText', '远程 AI 没有返回正文')
    return content
  } catch (error) {
    if (error instanceof FoliaAiError) throw error
    if (error instanceof DOMException && error.name === 'AbortError')
      throw new FoliaAiError(timedOut ? 'timeout' : 'cancelled', timedOut ? '远程 AI 请求超时' : '远程 AI 请求已取消')
    throw new FoliaAiError('network', '无法连接远程 AI 服务')
  } finally {
    clearTimeout(timer)
    if (jobId) jobs.delete(jobId)
  }
}

export function cancelFoliaAi(jobId: string) {
  const controller = jobs.get(jobId)
  if (!controller) return false
  controller.abort()
  return true
}

function modelsEndpoint() {
  if (config.provider === 'gemini') {
    const marker = config.endpoint.indexOf('/models/')
    const base = marker >= 0
      ? config.endpoint.slice(0, marker)
      : config.endpoint.endsWith('/v1beta') ? config.endpoint : config.endpoint + '/v1beta'
    return base + '/models'
  }
  const marker = config.endpoint.indexOf('/v1/models')
  const withoutRequest = config.endpoint.endsWith('/chat/completions')
    ? config.endpoint.slice(0, -'/chat/completions'.length)
    : config.endpoint
  const base = marker >= 0
    ? config.endpoint.slice(0, marker) + '/v1'
    : withoutRequest.endsWith('/v1') ? withoutRequest : withoutRequest + '/v1'
  return base + '/models'
}

export async function discoverFoliaAiModels(fetchImpl: typeof fetch = fetch): Promise<FoliaAiModel[]> {
  if (!config.endpoint || !apiKey) throw new FoliaAiError('notConfigured', '请先填写服务地址和 API Key')
  if (config.provider === 'anthropic') return []
  const url = modelsEndpoint()
  const response = await fetchImpl(url, {
    method: 'GET',
    redirect: 'error',
    credentials: 'omit',
    headers: config.provider === 'gemini' ? { accept: 'application/json', 'x-goog-api-key': apiKey } : { accept: 'application/json', authorization: 'Bearer ' + apiKey }
  })
  const text = await boundedText(response)
  if (!response.ok) throw new FoliaAiError(response.status === 401 || response.status === 403 ? 'denied' : response.status === 429 ? 'rateLimited' : 'network', '模型列表请求失败（' + response.status + '）')
  let body: unknown
  try { body = JSON.parse(text) } catch { throw new FoliaAiError('invalidShape', '模型列表格式无效') }
  const raw = config.provider === 'gemini'
    ? (body && typeof body === 'object' && Array.isArray((body as { models?: unknown }).models) ? (body as { models: unknown[] }).models : [])
    : (body && typeof body === 'object' && Array.isArray((body as { data?: unknown }).data) ? (body as { data: unknown[] }).data : [])
  return raw.slice(0, 200).flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const id = typeof (item as { id?: unknown }).id === 'string'
      ? (item as { id: string }).id
      : typeof (item as { name?: unknown }).name === 'string'
        ? (item as { name: string }).name.replace(/^models\//, '')
        : ''
    return id && validFoliaAiModel(id) ? [{ id, name: id, provider: config.provider }] : []
  })
}
