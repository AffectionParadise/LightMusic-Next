import { active, type Command, type Prefs, type State } from '../../shared/model'
import { privateMode } from '../../shared/playHistory'
import { bindSongTheme } from '../../shared/playerChoices'
import { readablePair, songPair, readableSongTheme } from '../../shared/foliaColors'
import type { FoliaAiReply, FoliaAiProvider } from '../../shared/foliaAi'
import {
  recordAutoFailure, resetFoliaAi, cancelFoliaAi, clearFoliaAiKey, configureFoliaAi,
  discoverFoliaAiModels, foliaAiStatus, requestFoliaAi, FoliaAiError
} from './foliaAi'
import { foliaAiJson, generateFoliaDraft, saveSegments } from './foliaAiGeneration'

type SaveTheme = Extract<Command, { type: 'saveSongTheme' }>
type Configure = Extract<Command, { type: 'foliaAiConfigure' }>
type FoliaCommand = Extract<Command, { type: 'foliaAiConfigure' | 'foliaAiStatus' | 'foliaAiTest' |
  'foliaAiModels' | 'foliaAiClearKey' | 'foliaAiCancel' | 'foliaAiGenerate' | 'saveLyricSegments' }> | SaveTheme
type Effects = {
  refresh: () => void
  persist: () => void
  applyTheme: (id: string) => void
}

// 保存、恢复与状态查询从同一份偏好读取可选字段，密钥仅传给运行时。
function connection(p: Prefs, c?: Configure) {
  return {
    endpoint: c?.endpoint ?? p.foliaAiEndpoint,
    model: c?.model ?? p.foliaAiModel,
    enabled: c?.enabled ?? p.foliaAiEnabled,
    provider: (c?.provider ?? p.foliaAiProvider) as FoliaAiProvider,
    autoSegmentation: c?.autoSegmentation ?? p.foliaAiAutoSegmentation,
    autoTheme: c?.autoTheme ?? p.foliaAiAutoTheme,
    dailyLimit: c?.dailyLimit ?? p.foliaAiDailyLimit
  }
}

export function restoreFoliaConnection(p: Prefs) {
  if (p.foliaAiEndpoint && p.foliaAiModel) {
    try {
      configureFoliaAi(connection(p))
      return
    } catch { /* 旧配置不完整时不能保留上一个键。 */ }
  }
  resetFoliaAi()
  p.foliaAiEnabled = false
}

function configure(p: Prefs, c: Configure) {
  const next = connection(p, c)
  if (next.enabled && (next.autoTheme || next.autoSegmentation) && !next.dailyLimit)
    throw new FoliaAiError('quota', '自动任务需要设置每日上限')
  configureFoliaAi(next, c.apiKey)
  p.foliaAiEndpoint = next.endpoint
  p.foliaAiModel = next.model
  p.foliaAiEnabled = next.enabled
  p.foliaAiProvider = next.provider
  p.foliaAiAutoSegmentation = next.autoSegmentation
  p.foliaAiAutoTheme = next.autoTheme
  p.foliaAiDailyLimit = next.dailyLimit
}

export function foliaAiFailure(error: unknown) {
  const failure: FoliaAiReply = error instanceof FoliaAiError
    ? { ok: false, code: error.code, message: error.message }
    : { ok: false, code: 'network', message: '远程 AI 请求失败' }
  return JSON.stringify(failure)
}

// 手动保存和自动生成均在提交前复核会话、隐私模式、对比度和绑定容量。
function saveTheme(s: State, c: SaveTheme, { applyTheme, refresh }: Effects) {
  const track = s.tracks[c.track]
  if (!track || active(s)?.id !== c.track || (c.session !== undefined && s.session !== c.session) ||
      track.video || privateMode(s) || s.privateTrack)
    throw new FoliaAiError('unavailable', '当前歌曲不支持单曲主题')
  const pair = songPair(c.pair, s.lines.map(line => line.text))
  if (c.pair && (!pair || !readablePair(pair))) throw new FoliaAiError('contrast', '请检查两种外观的对比度')
  if (!readableSongTheme(c.theme)) throw new FoliaAiError('contrast', '请提高正文和歌词高亮与背景的对比度')
  const previous = s.prefs.songThemes[c.track]
  const reusable = !!previous && previous !== '-' && !previous.startsWith('#') &&
    previous !== s.prefs.theme && !s.themeArchive.includes(previous) &&
    s.themes.some((theme) => theme.id === previous && theme.category === 'folia-song' && !theme.image) &&
    Object.values(s.prefs.songThemes).filter((value) => value === previous).length === 1
  const id = reusable ? previous : crypto.randomUUID()
  const bindings = bindSongTheme(s.prefs.songThemes, c.track, id)
  if (!bindings) throw new FoliaAiError('capacity', '单曲主题数量已达上限')
  const theme = pair ? (c.theme.mode === 'LIGHT' ? pair.light : pair.dark) : c.theme
  const saved = {
    id,
    folia: pair,
    zh: theme.name,
    en: theme.name,
    mode: theme.mode,
    background: theme.background,
    image: '',
    colors: {
      textPrimary: theme.textPrimary,
      accent: theme.accent,
      lyricHighlight: theme.lyricHighlight,
      spectrum: theme.spectrum
    },
    category: 'folia-song'
  }
  const existing = s.themes.find((item) => item.id === id)
  if (existing) Object.assign(existing, saved)
  else s.themes.push(saved)
  s.prefs.songThemes = bindings
  if (s.prefs.songThemeMode === 'off') s.prefs.songThemeMode = 'manual'
  if (c.apply) {
    s.prefs.theme = id
    applyTheme(id)
  }
  refresh()
}

export async function foliaCommand(s: State, c: FoliaCommand, effects: Effects): Promise<string> {
  try {
    switch (c.type) {
      case 'foliaAiConfigure':
        configure(s.prefs, c)
        effects.persist()
        effects.refresh()
        return JSON.stringify(foliaAiStatus(connection(s.prefs)))
      case 'foliaAiClearKey':
        clearFoliaAiKey()
        return JSON.stringify({ ok: true })
      case 'foliaAiStatus':
        return JSON.stringify(foliaAiStatus(connection(s.prefs)))
      case 'foliaAiTest': {
        const started = Date.now()
        const result = foliaAiJson(await requestFoliaAi('test', {}, fetch, c.jobId, c.probe))
        if (!result || typeof result !== 'object' || (result as { ok?: unknown }).ok !== true)
          throw new FoliaAiError('invalidShape', '连接测试返回格式无效')
        return JSON.stringify({ ok: true, elapsedMs: Date.now() - started })
      }
      case 'foliaAiModels':
        return JSON.stringify({ ok: true, models: await discoverFoliaAiModels(fetch, c.jobId, c.probe) })
      case 'foliaAiCancel':
        return JSON.stringify({ ok: cancelFoliaAi(c.jobId) })
      case 'saveLyricSegments':
        saveSegments(s, c.track, c.session, c.rows)
        effects.refresh()
        return JSON.stringify({ ok: true })
      case 'foliaAiGenerate': {
        if (c.auto && c.task === 'theme' && s.prefs.songThemeMode === 'custom')
          throw new FoliaAiError('stale','已固定当前主题')
        const reply = await generateFoliaDraft(s, c)
        if (c.auto && reply.theme) {
          if (s.prefs.songThemes[c.track] || !s.playing || !s.prefs.foliaAiAutoTheme || s.prefs.songThemeMode==='custom')
            throw new FoliaAiError('stale', '自动主题已取消')
          saveTheme(s, {
            type: 'saveSongTheme', track: c.track, session: c.session, pair: reply.pair, theme: reply.theme
          }, effects)
          return JSON.stringify({ ok: true })
        }
        if (c.auto) effects.refresh()
        return JSON.stringify(reply)
      }
      case 'saveSongTheme':
        saveTheme(s, c, effects)
        return JSON.stringify({ ok: true })
    }
  } catch (error) {
    if (c.type === 'foliaAiGenerate' && c.auto) recordAutoFailure(c.task, error)
    return foliaAiFailure(error)
  }
}
