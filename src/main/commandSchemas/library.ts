import { z } from 'zod'
import { musicCareFields, musicCareItemLimit, ruleLimit } from '../../shared/localLibrary'
import { tagFields, maxArt, tagLength, validNumber } from '../../shared/tags'
import { digestId, id } from './fields'

const file = z.string().min(1).max(2048)
const items = z.array(id).min(1).max(musicCareItemLimit)
const name = z.string().trim().min(1).max(100)
const rules = z.string().max(ruleLimit)

export const librarySchemas = [
  z.strictObject({
    type: z.literal('musicSnapshot'), action: z.enum(['playlist', 'export']), name,
    items: z.array(id.min(1)).min(1).max(200000)
  }),
  z.strictObject({ type: z.literal('musicChapters'), id }),
  z.strictObject({ type: z.literal('musicCare'), action: z.enum(['compare', 'cancel', 'ignored']) }),
  z.strictObject({
    type: z.literal('musicCare'), action: z.literal('group'), by: z.enum(['artist', 'album']),
    items: z.array(id.min(1)).min(1).max(musicCareItemLimit), target: z.string().uuid().optional(),
    name: name.regex(/^[^\p{Cc}]+$/u).optional()
  }),
  z.strictObject({ type: z.literal('musicCare'), action: z.enum(['ignore', 'unignore']), items }),
  z.strictObject({
    type: z.literal('musicCare'), action: z.enum(['fill', 'restore']), items,
    fields: z.array(z.enum(musicCareFields)).min(1).max(musicCareFields.length)
  }),
  z.strictObject({
    type: z.literal('musicImport'), action: z.literal('start'),
    options: z.strictObject({
      recursive: z.boolean(), minimum: z.number().int().min(0).max(3600), audioOnly: z.boolean(),
      register: z.boolean(), watch: z.boolean()
    }).refine(v => !v.watch || v.register)
  }),
  z.strictObject({ type: z.literal('musicImport'), action: z.enum(['pause', 'resume', 'cancel', 'status', 'dismiss']) }),
  z.strictObject({ type: z.literal('librarySettings'), action: z.enum(['status', 'fill', 'stop', 'restore', 'retry', 'review']) }),
  z.strictObject({ type: z.literal('catalogFile'), id: digestId, action: z.literal('choose') }),
  z.strictObject({ type: z.literal('catalogFile'), id: digestId, file, action: z.literal('read') }),
  z.strictObject({
    type: z.literal('catalogFile'), id: digestId, file, action: z.enum(['preview', 'save', 'remove']),
    text: rules, version: z.string().regex(/^(?:new|[0-9a-f]{64})$/)
  }),
  z.strictObject({ type: z.literal('catalogDefaults'), id: digestId }),
  z.strictObject({ type: z.literal('catalogWatch'), id: digestId.optional(), enabled: z.boolean() }),
  z.strictObject({ type: z.literal('catalogRules'), id: digestId, rules }),
  z.strictObject({ type: z.literal('catalogIgnore'), id: digestId, restore: file.optional() })
] as const

export const catalogRootsSchema = z.strictObject({
  type: z.literal('catalogRoots'), action: z.enum(['add', 'scan', 'remove']), id: digestId.optional()
})

// 允许用空串清除封面。本地显示不改写文件，写标签时还要逐项检查长度与数字格式。
const cover = z.string().max(Math.ceil(maxArt / 3) * 4 + 24)
  .refine(v => !v || /^data:image\/(jpeg|png);base64,[a-z0-9+/]+=*$/i.test(v)).optional()
const displayText = z.string().max(512).refine(v => !v.includes('\0')).optional()

export const tagSchemas = [
  z.strictObject({
    type: z.literal('localDisplay'), id, modified: z.number(), revision: z.string().uuid().optional(),
    fields: z.strictObject({ title: displayText, artist: displayText, album: displayText, cover })
  }),
  z.object({
    type: z.literal('tags'),
    ids: z.array(id).min(1).max(5000),
    patch: z.strictObject({
      ...Object.fromEntries(tagFields.map(([key]) => [
        key,
        z.string().max(tagLength(key)).refine(v => !v.includes('\0') && validNumber(key, v)).optional()
      ])),
      cover
    })
  })
] as const
