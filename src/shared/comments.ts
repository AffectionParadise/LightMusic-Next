import { validUserId } from './user'
import type { Entity, Track } from './model'

export type CommentMark = 'strong' | 'em' | 'u' | 's' | 'code' | 'quote' | 'mention' | 'topic'
export type CommentRun = { text: string; marks?: CommentMark[]; link?: string; emoji?: string }
export type CommentEntry = {
  mine?: boolean
  likedByMe?: boolean
  id?: string
  author: string
  authorLabels?: string[]
  avatar?: string
  // Provider field consumed by the main process before sending rows to the UI.
  avatarOriginal?: string
  text: string
  runs?: CommentRun[]
  likes: number
  score?: number
  userId?: string
  timestamp?: number
  timeLabel?: string
  location?: string
  replyCount?: number
  replies: CommentEntry[]
  floor?: { term: string; count: number }
}
export type CommentAuthor = {
  source: string
  id: string
  name: string
  avatar?: string
  labels?: string[]
  local?: Pick<CommentEntry, 'text' | 'location' | 'timestamp' | 'timeLabel'> & {
    likes?: number
    playlist?: boolean
  }
}

// An embedded thread belongs to its comment provider, not the song's provider.
export function commentAuthor(source: string, entry: CommentEntry): CommentAuthor | undefined {
  const id = entry.userId?.trim()
  const name = entry.author.trim()
  if (!id || !name || /^(?:0+|null|undefined|anonymous|-1)$/i.test(id)) return
  const { avatar, text, location, timestamp, timeLabel, likes } = entry
  if (Object.hasOwn(commentKinds, source) && validUserId(source, id)) return { source, id, name, avatar }
  // No public user catalogue on these services. Keep the original comment
  // available without fabricating a profile URL or a list of works.
  if (
    source === 'MG'
      ? /^[\w-]{1,64}$/.test(id)
      : ['KG', 'KW', 'QS'].includes(source) && /^[1-9]\d{0,22}$/.test(id)
  )
    return {
      source, id, name, avatar,
      labels: source === 'MG' ? entry.authorLabels : undefined,
      local: { text, location, timestamp, timeLabel, likes }
    }
}

export type CommentPage = {
  commentUnavailable?: 'missingPlaylistId'
  topics?: string[]
  classifications?: string[]
  commentSource?: string
  threads?: CommentEntry[]
  cursor?: string
  total?: number
  notes?: string[]
  more?: boolean
}
export type CommentTarget = Track | Entity

export function commentTimeFormatter(en: boolean) {
  const locale = en ? 'en' : 'zh-CN'
  const relative = new Intl.RelativeTimeFormat(locale)
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })
  const full = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium' })
  const minute = 60_000,
    hour = 60 * minute,
    day = 24 * hour
  return (timestamp: number, now: number) => {
    const age = now - timestamp
    const exact = full.format(timestamp)
    // Allow a small clock skew, but never describe a future date as a past event.
    if (age < -minute) return { label: exact, exact }
    if (age >= 7 * day) return { label: date.format(timestamp), exact }
    if (age < minute) return { label: en ? 'Just now' : '刚刚', exact, next: timestamp + minute }
    const unit = age < hour ? 'minute' : age < day ? 'hour' : 'day'
    const step = unit === 'minute' ? minute : unit === 'hour' ? hour : day
    const count = Math.floor(age / step)
    return { label: relative.format(-count, unit), exact, next: timestamp + (count + 1) * step }
  }
}

export const ncCommentPrefixes = {
  song: 'R_SO_4_', video: 'R_MV_5_', playlist: 'A_PL_0_', rank: 'A_PL_0_',
  album: 'R_AL_3_', radio: 'A_DR_14_', program: 'A_DJ_1_'
} as const
export type NcCommentKind = keyof typeof ncCommentPrefixes
export const qqCommentId = /^[a-zA-Z0-9_!.*-]{1,256}$/
export const qqSongId = /^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,63}$/
export function kgCommentTarget(term: string) {
  const song = /^new\.song\.([1-9]\d{0,15})~[a-f0-9]{32}$/i.exec(term)
  if (song && Number.isSafeInteger(Number(song[1]))) return { kind: 'song' as const, id: song[1] }
  const collection = /^new\.(album|playlist)\.([1-9]\d{0,15}|collection_[\w-]{1,69})$/.exec(term)
  if (collection && (collection[1] === 'playlist' || !collection[2].startsWith('collection_')))
    return { kind: collection[1] as 'album' | 'playlist', id: collection[2] }
}
export function qqCommentTarget(term: string) {
  const match = /^(?:new|hot)\.song\.([\w-]+)$/.exec(term)
  if (match && qqSongId.test(match[1])) return { kind: 'song' as const, id: match[1] }
}
export function ncCommentTarget(term: string) {
  const match = /^(?:new|hot)\.([a-z]+)\.([1-9]\d{0,22})$/.exec(term)
  if (!match || !Object.hasOwn(ncCommentPrefixes, match[1])) return
  return { kind: match[1] as NcCommentKind, id: match[2] }
}
export const commentKinds: Record<string, string[]> = {
  NC: Object.keys(ncCommentPrefixes),
  KG: ['song', 'playlist', 'album'],
  QQ: ['song', 'video', 'rank', 'playlist', 'album'],
  KW: ['song', 'video', 'rank', 'playlist'],
  MG: ['song'],
  ME: ['song', 'playlist'],
  BI: ['song', 'video'],
  XM: ['song', 'radio'],
  HK: ['video'],
  DB: ['album', 'radio'],
  FS: ['song', 'playlist', 'video'],
  LZ: ['song', 'album', 'video'],
  HF: ['song'],
  GG: ['song'],
  QS: ['song']
}
export const commentKind = (t: CommentTarget) =>
  'kind' in t ? t.kind : t.video ? 'video' : t.source === 'NC' && t.programId ? 'program' : 'song'
export const commentSource = (t: CommentTarget) => t.source || ('kind' in t ? 'NC' : '')
export function canComment(t: CommentTarget) {
  if (t.source === 'XM' && ('kind' in t ? t.id : t.resourceId)?.startsWith('fm_')) return false
  const source = commentSource(t)
  return (
    Object.hasOwn(commentKinds, source) &&
    commentKinds[source].includes(commentKind(t)) &&
    ('kind' in t || !!t.resourceId)
  )
}
export function canSortComments(source: string, kind: string) {
  return (
    ['NC', 'KG', 'KW', 'QQ', 'ME', 'BI', 'QS', 'MG', 'DB', 'HF'].includes(source) ||
    (source === 'XM' && kind === 'radio') ||
    (source === 'FS' && kind === 'video')
  )
}
export function commentTerm(t: CommentTarget, hot: boolean) {
  return [
    hot ? 'hot' : 'new',
    commentKind(t),
    'kind' in t ? t.id : t.programId || t.commentId || t.resourceId
  ].join('.')
}
