import type { AccountClient, ProviderAccount, Self } from '../../services/integrations/sourceAccount'
import type { AccountRequest, AccountResult } from '../../shared/sourceAccounts'
import { accountSong, nativeId } from './accountRows'
import { readAccountFeed, type AccountFeedOptions, type AccountFeedState } from './accountFeed'

type Edit = Extract<AccountRequest, {
  op: 'musicPreferences' | 'createPlaylist' | 'dislike' | 'member' | 'subscribe' | 'comment'
}>

// 标记实际提交时机。提交后失去结果时要提示用户核对，不能自动补发一次写请求。
export async function accountMutation(
  q: Edit,
  { api, client, user, entry, options, validate, progress }: {
    api: ProviderAccount
    client: AccountClient
    user: Self
    entry: AccountFeedState
    options: AccountFeedOptions
    validate: () => void
    progress: { submitted: boolean }
  }
): Promise<Omit<AccountResult, 'accounts'>> {
  const { source } = q
  function submitting() {
    validate()
    progress.submitted = true
  }
  if (q.op === 'musicPreferences') {
    if (source !== 'QQ' || !api.musicPreferences) throw Error('unsupported')
    const preferences = await api.musicPreferences(client, q.changes, submitting)
    validate()
    return { preferences }
  }
  if (q.op === 'createPlaylist') {
    if (source !== 'QQ' || !api.createPlaylist || !api.canEditPlaylists?.(user)) throw Error('unsupported')
    await api.createPlaylist(client, user, q.name, submitting)
    validate()
    return {}
  }
  if (q.op === 'dislike' && api.fmFeedback) {
    const item = accountSong(entry, source, q.key)
    if (item.feedback !== 'fm' || item.origin?.feed !== 'fm' || !api.fmFeedback.accepts(item.song))
      throw Error('changed')
    entry.items.delete(q.key)
    submitting()
    const replacement = await api.fmFeedback.submit(client, user, item.song)
    validate()
    if (!replacement) return {}
    if (replacement.source !== source || replacement.path || replacement.video || !replacement.remote)
      throw Error('invalid')
    return await readAccountFeed({ source, revision: q.revision, op: 'feed', feed: 'fm', page: 1 }, {
      api, client, user, entry, options, validate, replacement
    })
  }
  if (q.op === 'dislike') {
    const item = accountSong(entry, source, q.key)
    if (!api.dislike || !item.feedback)
      throw Error('changed')
    entry.items.delete(q.key)
    submitting()
    await api.dislike(client, item.feedback, nativeId(item.song))
    validate()
    return {}
  }
  if (q.op === 'member') {
    const list = entry.items.get(q.list)
    const track = accountSong(entry, source, q.key)
    if (
      !api.member ||
      (api.canEditPlaylists && !api.canEditPlaylists(user)) ||
      !list ||
      !('playlist' in list) ||
      !list.editable ||
      !list.playlist ||
      track.song.video ||
      track.song.remote?.programId
    )
      throw Error('changed')
    submitting()
    await api.member(client, user, list.playlist, nativeId(track.song), q.value)
    validate()
    return {}
  }
  if (q.op === 'subscribe') {
    const item = entry.items.get(q.key)
    if (!api.subscribe || !item || item.subscription !== !q.value) throw Error('changed')
    if ('song' in item && (!item.song.video || item.song.source !== source ||
      item.target?.kind !== 'videos' || item.target.id !== nativeId(item.song))) throw Error('changed')
    const target = 'song' in item ? item.target : item.playlist ?? item.target
    if (!target) throw Error('changed')
    submitting()
    await api.subscribe(client, user, target, q.value)
    validate()
    item.subscription = q.value
    return {}
  }
  if (!api.comment) throw Error('unsupported')
  submitting()
  await api.comment(client, user, q)
  validate()
  return {}
}
