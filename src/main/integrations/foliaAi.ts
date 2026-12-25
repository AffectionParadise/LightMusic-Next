import {
  normalizeFoliaAiEndpoint,
  validFoliaAiEndpoint,
  validFoliaAiKey,
  validFoliaAiModel,
  type FoliaAiConfig,
  type FoliaAiStatus,
  type FoliaAiTask
} from '../../shared/foliaAi'

const maxResponseBytes = 1024 * 1024
const timeoutMs = 90000
let config: FoliaAiConfig = { endpoint: '', model: '', enabled: false }
let apiKey = ''
let revision = 0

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
  const targetChanged = config.endpoint !== normalizedEndpoint || config.model !== normalizedModel
  config = {
    endpoint: normalizedEndpoint,
    model: normalizedModel,
    enabled: next.enabled
  }
  if (key !== undefined) apiKey = key.trim()
  else if (targetChanged) apiKey = ''
  revision++
}

export function clearFoliaAiKey() {
  apiKey = ''
  revision++
}

export function foliaAiStatus(saved: FoliaAiConfig): FoliaAiStatus {
  return {
    endpoint: saved.endpoint || config.endpoint,
    model: saved.model || config.model,
    enabled: saved.enabled && config.enabled,
    hasKey: !!apiKey,
    revision
  }
}

function endpoint() {
  if (!config.endpoint || !config.model || !apiKey || !config.enabled)
    throw new FoliaAiError('notConfigured', '请先启用远程 AI 并填写 API Key')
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
  fetchImpl: typeof fetch = fetch
) {
  const url = endpoint()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      signal: controller.signal,
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        authorization: 'Bearer ' + apiKey
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: task === 'test' ? '只返回 JSON {"ok":true}。' : prompt(task, input) }
        ],
        temperature: 0.2,
        max_tokens: task === 'segmentation' ? 4096 : 512
      })
    })
    const text = await boundedText(response)
    if (!response.ok) throw new FoliaAiError(response.status === 401 || response.status === 403 ? 'denied' : response.status === 429 ? 'rateLimited' : 'network', '远程 AI 请求失败（' + response.status + '）')
    let body: unknown
    try {
      body = JSON.parse(text)
    } catch {
      throw new FoliaAiError('invalidShape', '远程 AI 返回的 JSON 无效')
    }
    const content = contentOf(body)
    if (!content) throw new FoliaAiError('noText', '远程 AI 没有返回正文')
    return content
  } catch (error) {
    if (error instanceof FoliaAiError) throw error
    if (error instanceof DOMException && error.name === 'AbortError') throw new FoliaAiError('timeout', '远程 AI 请求超时')
    throw new FoliaAiError('network', '无法连接远程 AI 服务')
  } finally {
    clearTimeout(timer)
  }
}
