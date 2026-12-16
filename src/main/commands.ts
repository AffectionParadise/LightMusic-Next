import { tagFields, maxArt, tagLength, validNumber } from '../shared/tags'
import { audioLevels } from '../shared/quality'
import { miniPanels } from '../core/mini'
import { z } from 'zod'
import { motions, scenes, textures } from '../shared/appearance'
const id = z.string().max(512)
const color = z.string().regex(/^#[a-f0-9]{6}$/i)
const unit = z.enum([
  'toggle',
  'next',
  'previous',
  'undo',
  'reverse',
  'dedupe',
  'clear',
  'clearHistory',
  'clearSearch',
  'mini',
  'desktop',
  'main',
  'min',
  'max',
  'quit',
  'close',
  'legacy',
  'legacyFolder',
  'closeVideo',
  'cancelProbe',
  'backup',
  'restore',
  'unlock',
  'downloadFolder',
  'importTheme',
  'themeFolder',
  'exportFolder',
  'exportTheme',
  'chooseFolder',
  'chooseVideoFolder',
  'videoFolder',
  'defaultVideoFolder',
  'clearJobs',
  'relinkFolder',
  'retryJobs',
  'recenter',
  'cacheUsage',
  'clearCache',
  'lxImport',
  'lxRemove',
  'lxToggle',
  'openLyrics',
  'updates'
])
export const commandSchema = z.union([
  z.object({ type: unit }),
  z
    .object({
      type: z.literal('switchSource'),
      session: z.number().int().nonnegative(),
      token: z.string().min(1).max(64),
      quality: z.literal(audioLevels).optional(),
      id: id.min(1)
    })
    .strict(),
  z.object({ type: z.enum(['lxSelect', 'lxDelete']), id: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
  z.object({ type: z.literal('lxImportUrl'), url: z.string().trim().min(1).max(8192) }).strict(),
  z
    .object({
      type: z.literal('closeChoice'),
      action: z.enum(['hide', 'mini', 'exit']),
      remember: z.boolean()
    })
    .strict(),
  z.object({
    type: z.literal('aboutLink'),
    target: z.enum(['project', 'issues', 'java', 'license', 'notices', 'guide'])
  }),
  z.object({ type: z.literal('miniMenu'), panel: z.enum(miniPanels).nullable() }),
  z.object({
    type: z.literal('miniAction'),
    action: z.enum(['info', 'comments', 'sheets', 'mv', 'style', 'download', 'quit'])
  }),
  z.object({ type: z.enum(['files', 'folder', 'checkFiles']), list: id.optional() }),
  z.object({ type: z.literal('refreshTracks'), items: z.array(id).min(1).max(20000) }),
  z.object({
    type: z.literal('listEdit'),
    id,
    snapshot: z.array(id).max(200000),
    action: z.enum(['clear', 'reverse', 'dedupe', 'remove', 'move', 'sort']),
    positions: z.array(z.number().int().nonnegative()).max(200000).optional(),
    target: z.number().int().nonnegative().optional()
  }),
  z
    .object({
      type: z.literal('manageJobs'),
      action: z.enum(['cancel', 'remove', 'retry']),
      jobIds: z.array(id.min(1)).min(1).max(10000).optional()
    })
    .strict(),
  z.object({
    type: z.literal('picture'),
    key: z.enum(scenes),
    name: z.string().trim().min(1).max(40).optional(),
    value: z
      .object({
        image: z
          .string()
          .regex(/^[a-f0-9-]{36}\.png$/)
          .optional(),
        source: z.enum(['theme', 'solid', 'cover', 'gradient', 'custom']),
        blur: z.number().min(0).max(100),
        shade: z.number().min(0).max(95),
        hue: z.number().min(0).max(360),
        motion: z.enum(motions),
        texture: z.enum(textures).optional(),
        color: color.optional(),
        adaptive: z.boolean().optional(),
        contrast: z.number().min(-100).max(100).optional(),
        temperature: z.number().min(-100).max(100).optional(),
        vignette: z.number().min(0).max(100).optional(),
        grain: z.number().min(0).max(20).optional(),
        zoom: z.number().min(100).max(150).optional(),
        speed: z.number().min(10).max(200).optional(),
        strength: z.number().min(0).max(100).optional(),
        fade: z.number().min(0).max(2000).optional(),
        fps: z.number().min(10).max(60).optional(),
        brightness: z.number().min(0).max(200),
        saturation: z.number().min(0).max(200)
      })
      .optional()
  }),
  z.object({
    type: z.literal('tags'),
    ids: z.array(id).min(1).max(5000),
    patch: z
      .object({
        ...Object.fromEntries(
          tagFields.map(([key]) => [
            key,
            z
              .string()
              .max(tagLength(key))
              .refine((v) => !v.includes('\0') && validNumber(key, v))
              .optional()
          ])
        ),
        cover: z
          .string()
          .max(Math.ceil(maxArt / 3) * 4 + 24)
          .refine((v) => !v || /^data:image\/(jpeg|png);base64,[a-z0-9+/]+=*$/i.test(v))
          .optional()
      })
      .strict()
  }),
  z.object({
    type: z.literal('copyTheme'),
    id,
    name: z.string().trim().min(1).max(80),
    accent: color,
    background: color,
    textPrimary: color,
    lyricHighlight: color,
    spectrum: color,
    image: z.boolean(),
    mode: z.enum(['LIGHT', 'DARK', 'AUTO'])
  }),
  z.object({
    type: z.literal('settings'),
    patch: z.record(
      z.string(),
      z.union([z.number(), z.boolean(), z.string().max(255), z.array(z.number()).min(1).max(257)])
    )
  }),
  z.object({ type: z.literal('favorite'), key: id }),
  z.object({ type: z.literal('create'), name: z.string().max(200) }),
  z.object({
    type: z.enum([
      'delete',
      'rename',
      'select',
      'reveal',
      'download',
      'playMv',
      'downloadMv',
      'downloadLyric',
      'sourcePage',
      'relinkDownload',
      'showDownload',
      'playDownload',
      'cancel',
      'retry',
      'convert',
      'archiveTheme',
      'starTheme',
      'starStyle',
      'clearSection',
      'rememberSource',
      'wallpaper',
      'saveEffect',
      'dropEffect',
      'subtitle'
    ]),
    id,
    name: z.string().max(200).optional()
  }),
  z.object({
    type: z.enum(['play', 'append', 'insert', 'unqueue', 'remove', 'recycle', 'like', 'addTo', 'reorder']),
    ids: z.array(id).max(200000),
    list: id.optional(),
    index: z.number().int().min(0).optional(),
    doubleClick: z.boolean().optional(),
    session: z.number().int().optional()
  }),
  z.object({ type: z.literal('lyricText'), session: z.number().int() }),
  z.object({ type: z.literal('seek'), time: z.number(), session: z.number().int() })
])
