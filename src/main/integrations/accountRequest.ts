import { z } from 'zod'
import {
  kgCommentTarget,
  qqCommentId,
  qqSongId,
  ncCommentPrefixes,
  type NcCommentKind
} from '../../shared/comments'
import {
  accountSources,
  personalFeeds,
  accountItemLimit,
  accountBatchLimit,
  type AccountResult
} from '../../shared/sourceAccounts'

const base = { source: z.enum(accountSources), revision: z.number().int().nonnegative() }
const id = z.string().regex(/^[1-9]\d{0,22}$/)
export const accountSchema = z
  .discriminatedUnion('op', [
    z.strictObject({ op: z.literal('status') }),
    z.strictObject({
      ...base,
      op: z.literal('login'),
      sessionOnly: z.literal(true).optional(),
      registerDevice: z.boolean().optional(),
      official: z.literal(true).optional()
    }),
    z.strictObject({
      ...base,
      op: z.enum(['check', 'refreshQr', 'disconnect', 'preview', 'website', 'renew', 'logout'])
    }),
    z.strictObject({
      ...base,
      op: z.literal('feed'),
      feed: z.enum(personalFeeds),
      variant: z
        .string()
        .regex(/^(?:[1-9]\d{0,9}|\d{4}-\d{2}-\d{2})$/)
        .optional(),
      page: z.number().int().min(1).max(1700),
      list: z.uuid().optional(),
      continuation: z.uuid().optional()
    }),
    z.strictObject({ ...base, op: z.literal('likeStatus'), key: z.uuid() }),
    z.strictObject({
      ...base,
      op: z.literal('play'),
      key: z.uuid(),
      keys: z
        .array(z.uuid())
        .min(1)
        .max(accountItemLimit)
        .refine((keys) => new Set(keys).size === keys.length)
        .optional()
    }),
    z.strictObject({
      ...base,
      op: z.literal('tracks'),
      action: z.enum(['play', 'insert', 'append', 'download', 'favoriteVideo', 'prepare']),
      keys: z
        .array(z.uuid())
        .min(1)
        .max(accountBatchLimit)
        .refine((keys) => new Set(keys).size === keys.length)
    }),
    z.strictObject({
      ...base,
      op: z.literal('link'),
      key: z.uuid(),
      target: z.enum(['entity', 'album', 'artist', 'comments']),
      artistIndex: z.number().int().min(0).max(29).optional()
    }),
    z.strictObject({
      ...base,
      source: z.literal('QQ'),
      op: z.literal('musicPreferences'),
      changes: z
        .array(
          z.strictObject({
            key: z.string().regex(/^\d{1,12}$/),
            from: z.int().min(0).max(100),
            score: z.int().min(1).max(99)
          })
        )
        .min(1)
        .max(32)
        .refine((rows) => new Set(rows.map((row) => row.key)).size === rows.length)
        .optional()
    }),
    z.strictObject({
      ...base,
      source: z.literal('QQ'),
      op: z.literal('createPlaylist'),
      name: z
        .string()
        .min(1)
        .max(40)
        .refine((s) => s === s.trim() && [...s].length <= 20 && !/\p{Cc}/u.test(s))
    }),
    z.strictObject({ ...base, op: z.literal('dislike'), key: z.uuid() }),
    z.strictObject({ ...base, op: z.literal('like'), key: z.uuid(), value: z.boolean() }),
    z.strictObject({
      ...base,
      op: z.literal('trackLike'),
      song: z.string().max(64),
      value: z.boolean().optional()
    }),
    z.strictObject({ ...base, op: z.literal('subscribe'), key: z.uuid(), value: z.boolean() }),
    z.strictObject({ ...base, op: z.literal('member'), key: z.uuid(), list: z.uuid(), value: z.boolean() }),
    z.strictObject({
      ...base,
      op: z.literal('sync'),
      preview: z.uuid(),
      direction: z.enum(['pull', 'push'])
    }),
    z.strictObject({
      ...base,
      op: z.literal('comment'),
      kind: z.enum(Object.keys(ncCommentPrefixes) as NcCommentKind[]).optional(),
      action: z.enum(['post', 'reply', 'delete', 'like', 'unlike']),
      song: z.string().max(80),
      comment: z.string().max(256).optional(),
      content: z.string().trim().min(1).max(140).optional()
    })
  ])
  .refine((q) => {
    if (q.op === 'login')
      return (
        (q.registerDevice === undefined || q.source === 'KG') &&
        (!q.official || q.source === 'NC' || q.source === 'QQ' || q.source === 'XM')
      )
    if (q.op === 'link' && q.artistIndex !== undefined) return q.target === 'artist'
    if (q.op === 'tracks' && q.action === 'favoriteVideo') return q.keys.length === 1
    if (q.op !== 'comment' && q.op !== 'trackLike') return true
    if (q.source === 'KG' && q.op === 'comment') {
      if (q.action === 'like' || q.action === 'unlike') return false
      if (q.comment !== undefined && !id.safeParse(q.comment).success) return false
      return q.kind === 'playlist' || q.kind === 'album'
        ? !!kgCommentTarget('new.' + q.kind + '.' + q.song)
        : (!q.kind || q.kind === 'song') &&
            /^[1-9]\d{0,15}$/.test(q.song) &&
            Number.isSafeInteger(Number(q.song))
    }
    if (q.source === 'BI' && q.op === 'comment') {
      return (
        (q.kind === 'song' || q.kind === 'video') &&
        (/^BV[a-zA-Z0-9]{1,40}$/.test(q.song) || /^[1-9]\d{0,22}$/.test(q.song)) &&
        (q.comment === undefined || /^[1-9]\d{0,22}$/.test(q.comment))
      )
    }
    if (q.source !== 'QQ')
      return (
        id.safeParse(q.song).success &&
        (q.op !== 'comment' || q.comment === undefined || id.safeParse(q.comment).success)
      )
    return (
      qqSongId.test(q.song) &&
      (q.op !== 'comment' ||
        ((!q.kind || q.kind === 'song') && (q.comment === undefined || qqCommentId.test(q.comment))))
    )
  })
  .refine(
    (q) =>
      q.op !== 'comment' ||
      (!!q.comment === (q.action !== 'post') &&
        !!q.content === (q.action === 'post' || q.action === 'reply'))
  )

const renewalErrors = [
  'renewDenied',
  'renewUnchanged',
  'renewMissingToken',
  'renewInfoRejected',
  'renewTimestampInvalid',
  'renewChallengeRejected',
  'renewRefreshRejected',
  'renewTokenMissingAfterRefresh',
  'renewConfirmRejected'
] as const satisfies readonly AccountResult['error'][]

export function renewalError(message: string) {
  return renewalErrors.find((code) => code === message)
}

const publicErrors = [
  'vault',
  'changed',
  'expired',
  'busy',
  'unsupported',
  'maintenance',
  'privateListUnavailable',
  'unavailable',
  'uncertain',
  'limit',
  'unchanged',
  ...renewalErrors,
  'qrLimited',
  'qrInterrupted',
  'qrRejected',
  'qrFailed',
  'qrNotCompleted',
  'qrUnconfirmed',
  'listRestricted',
  'folderRestricted'
] as const satisfies readonly AccountResult['error'][]

// 未知错误可能包含服务响应或凭据，只允许公开的错误代码进入渲染进程。
export function accountFailure(message: string) {
  return publicErrors.find((code) => code === message) ?? (message === 'HTTP 429' ? 'limit' : 'network')
}
