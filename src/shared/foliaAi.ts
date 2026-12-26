export type FoliaAiTask = 'segmentation' | 'theme'

export type FoliaAiProvider = 'openai' | 'gemini' | 'anthropic'

export type FoliaAiModel = {
  id: string
  name?: string
  provider: FoliaAiProvider
}

export type FoliaAiUsage = {
  day: string
  requests: number
  promptTokens: number
  completionTokens: number
}

export type FoliaAiConfig = {
  endpoint: string
  model: string
  enabled: boolean
  provider?: FoliaAiProvider
  autoSegmentation?: boolean
  autoTheme?: boolean
  dailyLimit?: number
}

export type FoliaAiProbe = Pick<FoliaAiConfig, 'provider' | 'endpoint' | 'model'> & { apiKey?: string }

export type FoliaAutoFailure = { at: number; task: FoliaAiTask; code: string }

export type FoliaAiStatus = FoliaAiConfig & {
  failures?: FoliaAutoFailure[]
  provider: FoliaAiProvider
  hasKey: boolean
  revision: number
  usage: FoliaAiUsage
}

export type FoliaPair = { light: FoliaAiTheme; dark: FoliaAiTheme }

export type FoliaAiTheme = {
  fontStyle?: 'sans' | 'serif' | 'mono'
  animationIntensity?: 'calm' | 'normal' | 'chaotic'
  wordColors?: { word: string; color: string }[]
  lyricsIcons?: string[]
  name: string
  background: string
  textPrimary: string
  accent: string
  lyricHighlight: string
  spectrum: string
  mode: 'LIGHT' | 'DARK'
}

export type FoliaAiReply =
  | { ok: true; task: FoliaAiTask; lines?: string[][]; partial?: (string[] | null)[]; theme?: FoliaAiTheme; pair?: FoliaPair; elapsedMs: number; usage?: FoliaAiUsage }
  | { ok: false; code: string; message: string }

const hex = /^#[0-9a-f]{6}$/i

export function validFoliaAiProvider(value: unknown): value is FoliaAiProvider {
  return value === 'openai' || value === 'gemini' || value === 'anthropic'
}

export function validFoliaAiEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > 512 || /[\u0000-\u001f\s]/.test(value)) return false
  try {
    const url = new URL(value)
    if (url.username || url.password || url.search || url.hash || /[?#\\]/.test(value)) return false
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  } catch {
    return false
  }
}

export function normalizeFoliaAiEndpoint(value: string) {
  const url = new URL(value)
  url.pathname = url.pathname.replace(/\/+$/, '')
  return url.toString().replace(/\/$/, '')
}

export function validFoliaAiModel(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 160 && !/[\s\u0000-\u001f]/.test(value)
}

export function validFoliaAiKey(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 512 && !/[\u0000-\u001f]/.test(value)
}

export function validFoliaAiDailyLimit(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 1000
}

export function validFoliaAiTheme(value: unknown): value is FoliaAiTheme {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const theme = value as Record<string, unknown>
  return (
    typeof theme.name === 'string' && !/[\u0000-\u001f]/.test(theme.name) && theme.name.trim().length > 0 && theme.name.length <= 80 &&
    [theme.background, theme.textPrimary, theme.accent, theme.lyricHighlight, theme.spectrum].every((color) => typeof color === 'string' && hex.test(color)) &&
    (theme.mode === 'LIGHT' || theme.mode === 'DARK')
  )
}
