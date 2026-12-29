import { themeExcerpt } from '../../../../core/foliaAiInput'
import type { LyricSegmentEntry } from '../../../../core/lyricSegmentation'
import type { FoliaAiProvider, FoliaAiStatus, FoliaAiTask } from '../../../../shared/foliaAi'

export type FoliaAiConnectionSnapshot = {
  same: boolean
  changed: boolean
  state: 'changed' | 'ready' | 'pending' | 'idle'
}

/** 只比较当前草稿和已保存配置，避免界面分支重复判断密钥与自动任务状态。 */
export function foliaAiConnectionSnapshot(
  saved: FoliaAiStatus | undefined,
  input: {
    endpoint: string
    model: string
    provider: FoliaAiProvider
    apiKey: string
    enabled: boolean
    autoTheme: boolean
    autoSegmentation: boolean
    dailyLimit: number
    hasKey: boolean
  }
): FoliaAiConnectionSnapshot {
  const same = !!saved && saved.endpoint === input.endpoint && saved.model === input.model && saved.provider === input.provider
  const changed = !!saved && (!same || !!input.apiKey || saved.enabled !== input.enabled || saved.autoTheme !== input.autoTheme ||
    saved.autoSegmentation !== input.autoSegmentation || saved.dailyLimit !== input.dailyLimit)
  const state = changed ? 'changed' : input.enabled && input.hasKey ? 'ready' : input.enabled ? 'pending' : 'idle'
  return { same, changed, state }
}

export type FoliaAiGenerateSummary = {
  ready: boolean
  enough: boolean
  scope: string
}

/** 计算远程草稿入口的资格、额度和发送范围，页面只负责显示和触发命令。 */
export function foliaAiGenerateSummary(input: {
  en: boolean
  task: FoliaAiTask | undefined
  track: string | undefined
  enabled: boolean
  hasKey: boolean
  dailyLimit: number
  requests: number
  batches: number
  entries: LyricSegmentEntry[]
}): FoliaAiGenerateSummary {
  const ready = input.enabled && input.hasKey && !!input.track
  const enough = !input.dailyLimit || input.requests + input.batches <= input.dailyLimit
  const scope = input.task === 'segmentation'
    ? input.en
      ? `${input.entries.length} timed lines · ${input.batches} request(s)`
      : `同步歌词 ${input.entries.length} 行 · ${input.batches} 次请求`
    : themeExcerpt(input.entries)
      ? input.en ? 'Title and lyric excerpt' : '曲名和歌词节选'
      : input.en ? 'Title only' : '仅曲名'
  return { ready, enough, scope }
}
