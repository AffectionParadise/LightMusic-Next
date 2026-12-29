import { describe, expect, it } from 'vitest'
import type { LyricSegmentEntry } from '../../src/core/lyricSegmentation'
import { foliaAiConnectionSnapshot, foliaAiGenerateSummary } from '../../src/renderer/src/features/lyrics/foliaAiConnectionModel'

const entries = [{ line: { text: '春风' } as never, index: 0, occurrence: 0, key: '0' }] as unknown as LyricSegmentEntry[]
const input = (overrides: Partial<Parameters<typeof foliaAiConnectionSnapshot>[1]> = {}) => ({
  endpoint: 'https://example.com',
  model: 'model-a',
  provider: 'openai' as const,
  apiKey: '',
  enabled: true,
  autoTheme: false,
  autoSegmentation: false,
  dailyLimit: 0,
  hasKey: true,
  ...overrides
})

describe('Folia AI 连接模型', () => {
  it('区分已保存、未保存和密钥状态', () => {
    const saved = { ...input(), hasKey: true, revision: 1, usage: { day: '', requests: 0, promptTokens: 0, completionTokens: 0 } }
    expect(foliaAiConnectionSnapshot(saved, input())).toMatchObject({ same: true, changed: false, state: 'ready' })
    expect(foliaAiConnectionSnapshot(saved, input({ model: 'model-b' }))).toMatchObject({ changed: true, state: 'changed' })
    expect(foliaAiConnectionSnapshot(saved, input({ hasKey: false }))).toMatchObject({ state: 'pending' })
    expect(foliaAiConnectionSnapshot(undefined, input({ enabled: false }))).toMatchObject({ same: false, changed: false, state: 'idle' })
  })

  it('计算分词和主题草稿的资格、额度与范围', () => {
    expect(foliaAiGenerateSummary({
      en: false, task: 'segmentation', track: 'track', enabled: true, hasKey: true,
      dailyLimit: 2, requests: 1, batches: 1, entries
    })).toEqual({ ready: true, enough: true, scope: '同步歌词 1 行 · 1 次请求' })
    expect(foliaAiGenerateSummary({
      en: true, task: 'theme', track: 'track', enabled: true, hasKey: true,
      dailyLimit: 1, requests: 1, batches: 1, entries
    })).toEqual({ ready: true, enough: false, scope: 'Title and lyric excerpt' })
    expect(foliaAiGenerateSummary({
      en: false, task: 'theme', track: undefined, enabled: true, hasKey: false,
      dailyLimit: 0, requests: 0, batches: 1, entries: []
    })).toEqual({ ready: false, enough: true, scope: '仅曲名' })
  })
})
