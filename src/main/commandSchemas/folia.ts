import { z } from 'zod'
import {
  validFoliaAiDailyLimit, validFoliaAiEndpoint, validFoliaAiKey, validFoliaAiModel, validFoliaAiProvider
} from '../../shared/foliaAi'
import { color, id } from './fields'

const endpoint = z.string().max(512).refine(validFoliaAiEndpoint)
const model = z.string().max(160).refine(validFoliaAiModel)
const provider = z.custom(validFoliaAiProvider).optional()
const apiKey = z.string().max(512).refine(validFoliaAiKey).optional()
const jobId = z.string().min(1).max(96)
const session = z.number().int().nonnegative()
const document = z.string().min(1).max(2097152)

// 枚举模型时可以留空，保存配置仍要求指定模型。
const aiProbe = z.strictObject({ endpoint, model: z.union([z.literal(''), model]), provider, apiKey })

export const segmentRows = z.array(z.strictObject({
  startMs: z.number().int().min(0).max(604800000),
  textDigest: z.string().regex(/^[0-9a-f]{8}$/i),
  occurrence: z.number().int().min(0).max(10000),
  voice: z.enum(['lead', 'backing']),
  cuts: z.array(z.number().int().min(1).max(4096)).max(2048).refine((cuts) => cuts.every((c, i) => !i || c > cuts[i - 1])),
  source: z.enum(['manual', 'accepted-ai'])
})).max(512)

const palette = {
  name: z.string().trim().min(1).max(80),
  background: color,
  textPrimary: color,
  accent: color,
  lyricHighlight: color,
  spectrum: color
}
const theme = z.strictObject({ ...palette, mode: z.enum(['LIGHT', 'DARK', 'AUTO']) })
const songPalette = z.strictObject({
  ...palette, mode: z.enum(['LIGHT', 'DARK']),
  fontStyle: z.enum(['sans', 'serif', 'mono']).optional(),
  animationIntensity: z.enum(['calm', 'normal', 'chaotic']).optional(),
  wordColors: z.array(z.strictObject({ word: z.string().min(1).max(24), color })).max(12).optional(),
  lyricsIcons: z.array(z.string().max(24)).max(6).optional()
})

export const foliaSchemas = [
  // 旧主题标识是外形类似 UUID 的哈希，没有 UUID 版本位。
  z.object({
    type: z.literal('deleteTheme'),
    id: z.string().regex(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
  }).strict(),
  z.object({
    type: z.literal('copyTheme'),
    id,
    ...theme.shape,
    image: z.boolean()
  }),
  z.object({
    type: z.literal('saveSongTheme'),
    pair: z.strictObject({ light: songPalette, dark: songPalette }).optional(),
    session: session.optional(),
    track: id,
    apply: z.boolean().optional(),
    theme
  }).strict(),
  z.object({
    type: z.literal('foliaAiConfigure'),
    endpoint,
    model,
    enabled: z.boolean(),
    provider,
    autoSegmentation: z.boolean().optional(),
    autoTheme: z.boolean().optional(),
    dailyLimit: z.number().int().min(0).max(1000).refine(validFoliaAiDailyLimit).optional(),
    apiKey
  }).strict(),
  z.object({ type: z.literal('foliaAiStatus') }).strict(),
  z.strictObject({ type: z.enum(['foliaAiTest', 'foliaAiModels']), jobId: jobId.optional(), probe: aiProbe.optional() }),
  z.strictObject({ type: z.literal('foliaAiClearKey') }),
  z.strictObject({ type: z.literal('foliaProject'), track: id, session, draft: z.string().max(524288).optional() }),
  z.strictObject({ type: z.literal('foliaEdit'), action: z.literal('read') }),
  z.strictObject({ type: z.literal('offlineLyrics'), action: z.enum(['scan', 'find', 'online']), keyword: z.string().max(256) }),
  z.strictObject({ type: z.literal('offlineLyrics'), action: z.enum(['cancel', 'clear']) }),
  z.strictObject({ type: z.literal('offlineLyrics'), action: z.enum(['select','onlineSelect']), key: z.uuid() }),
  z.strictObject({ type: z.literal('offlineLyrics'), action: z.literal('archive'), scope: z.enum(['local', 'queue']) }),
  z.strictObject({ type: z.literal('foliaEdit'), action: z.literal('write'), document }),
  z.strictObject({ type: z.literal('foliaEdit'), action: z.literal('preview'), document, track: id, session }),
  z.strictObject({ type: z.literal('saveLyricSegments'), track: id, session, rows: segmentRows }),
  z.object({ type: z.literal('foliaAiCancel'), jobId }).strict(),
  z.object({
    type: z.literal('foliaAiGenerate'),
    session,
    auto: z.boolean().optional(),
    task: z.enum(['segmentation', 'theme']),
    track: id,
    jobId: jobId.optional()
  }).strict()
] as const
