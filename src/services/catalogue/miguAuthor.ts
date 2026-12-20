import { type CommentEntry } from '../../shared/comments'
import { type PlaylistInfo } from '../../shared/playlist'
import { avatarPicture } from '../../shared/picture'
import { clean, rowsOf } from '../media/remote'
import { type Row } from './catalogue'

// Playlist and comment identifiers live in separate namespaces. Never use
// the display name to join records, or round a long account ID via Number.
function accountId(value: unknown) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value)
  if (typeof value !== 'string' || /^[0-]+$/.test(value)) return
  if (/^(?:[1-9]\d{0,22}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(value)) return value
}
function badges(row: Row) {
  const labels = new Set<string>()
  for (const { name } of [
    ...rowsOf(row.userIdentityInfoItems).slice(0, 8),
    ...rowsOf(row.userTagInfos).slice(0, 8)
  ]) {
    if (typeof name !== 'string' || name.length > 36 || /[<>]|:\/\//.test(name)) continue
    const text = clean(name)
    if (text) labels.add(text)
    if (labels.size === 4) break
  }
  return labels.size ? [...labels] : undefined
}
function cancelled(value: unknown) {
  return value != null && !/^(?:0|false)$/i.test(String(value))
}

export function miguCommentAuthor(entry: CommentEntry, user: Row) {
  entry.userId = accountId(user.userId)
  if (cancelled(user.cancelled)) {
    entry.userId = entry.avatar = entry.avatarOriginal = undefined
    return
  }
  if (entry.userId) entry.authorLabels = badges(user)
}

export function miguPlaylistOwner(info: PlaylistInfo, row: Row) {
  const id = accountId(row.ownerId)
  if (
    !id ||
    id !== info.ownerId ||
    !info.item.by ||
    String(row.musicListId) !== info.item.id ||
    cancelled(row.ownerCancelled)
  )
    return
  const avatar = avatarPicture(row.ownerPic)
  info.publicOwner = {
    source: 'MG',
    id,
    name: info.item.by,
    avatar: avatar && /(^|\.)migu\.cn$/i.test(new URL(avatar).hostname) ? avatar : undefined,
    labels: badges(row),
    local: { playlist: true, text: info.item.name }
  }
}
