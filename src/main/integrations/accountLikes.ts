import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import type { AccountClient, ProviderAccount, Self } from '../../services/integrations/sourceAccount'
import { qqSongId } from '../../shared/comments'
import type { Local } from '../../shared/model'
import type { AccountRequest, AccountResult, SyncPreview } from '../../shared/sourceAccounts'
import { accountSong, isAccountRecording, nativeId, type AccountRows } from './accountRows'

type Preview = {
  key: string
  local: string[]
  remote: string[]
  pull: Local[]
  push: string[]
  until: number
}

export type AccountLikesState = { preview?: Preview }
const equal = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => b[i] === id)

type LikeRequest =
  | Extract<AccountRequest, { op: 'like' | 'likeStatus' | 'trackLike' | 'sync' }>
  | (Pick<Exclude<AccountRequest, { op: 'status' }>, 'source' | 'revision'> & { op: 'preview' })

// 预览只属于已验证会话，进度由外层保留，以便失败时区分已确认和未确认的写入。
export async function accountLikes(
  q: LikeRequest,
  {
    api,
    client,
    user,
    entry,
    validate,
    progress,
    localTracks,
    accept
  }: {
    api: ProviderAccount
    client: AccountClient
    user: Self
    entry: AccountLikesState & AccountRows
    validate: () => void
    progress: { submitted: boolean; completed: number }
    localTracks: () => Local[]
    accept: (songs: Local[]) => Promise<unknown>
  }
): Promise<Omit<AccountResult, 'accounts'>> {
  const { source } = q
  const readLike = async (id: string) => {
    if (api.liked) return api.liked(client, user, id)
    if (!api.likes) throw Error('unsupported')
    return (await api.likes(client, user)).includes(id)
  }
  const writeLike = async (id: string, value: boolean) => {
    if (!api.like) throw Error('unsupported')
    entry.preview = undefined
    progress.submitted = true
    await api.like(client, id, value, user)
    validate()
    if (!api.likes) {
      progress.submitted = false
      return
    }
    // 写入成功后喜欢列表可能尚未更新，只重试读取。
    for (const ms of [0, 800, 2000]) {
      validate()
      if (ms) await delay(ms, undefined, { signal: client.signal })
      validate()
      const actual = await readLike(id)
      validate()
      if (actual === value) {
        progress.submitted = false
        return
      }
    }
    if (source === 'QQ') {
      progress.submitted = false
      throw Error('unchanged')
    }
    throw Error('uncertain')
  }
  if (q.op === 'trackLike') {
    if (!api.likes || !api.like) throw Error('unsupported')
    const liked = await readLike(q.song)
    validate()
    if (q.value === undefined || q.value === liked) return { liked }
    await writeLike(q.song, q.value)
    return { liked: q.value }
  }
  if (q.op === 'like' || q.op === 'likeStatus') {
    const item = accountSong(entry, source, q.key)
    const id = nativeId(item.song)
    if (!api.likes || !api.like || !id || item.song.video || item.song.remote?.programId)
      throw Error('unsupported')
    const liked = await readLike(id)
    validate()
    if (q.op === 'likeStatus') return { liked }
    if (liked !== q.value) await writeLike(id, q.value)
    validate()
    return {}
  }
  if (!api.likes || !api.resolve || !api.like) throw Error('unsupported')
  const localItems = () =>
    new Map(
      localTracks()
        .filter(
          (t) =>
            isAccountRecording(t, source) &&
            (source === 'QQ'
              ? qqSongId.test(nativeId(t)) && !/^\d+$/.test(nativeId(t))
              : /^[1-9]\d{0,22}$/.test(nativeId(t)))
        )
        .map((t) => [nativeId(t), t])
    )
  // 网络往返前即消耗，失败或取消的请求也计入。
  const plan = entry.preview
  entry.preview = undefined
  if (q.op === 'sync' && (!plan || q.preview !== plan.key || Date.now() >= plan.until))
    throw Error('changed')
  const local = localItems()
  const remote = [...new Set(await api.likes(client, user))]
  validate()
  const known = new Set(remote),
    localIds = [...local.keys()]
  if (q.op === 'preview') {
    const incoming = remote.filter((id) => !local.has(id))
    const outgoing = localIds.filter((id) => !known.has(id))
    const batch = incoming.slice(0, 30),
      push = outgoing.slice(0, source === 'QQ' ? 1 : 10)
    const details = batch.length ? await api.resolve(client, batch) : []
    validate()
    if (details.some((t) => !isAccountRecording(t, source) || !batch.includes(nativeId(t))))
      throw Error('changed')
    const resolved = new Map(details.map((t) => [nativeId(t), t]))
    const pull = batch.flatMap((id) => resolved.get(id) ?? [])
    if (!equal([...localItems().keys()], localIds)) throw Error('changed')
    const key = randomUUID()
    entry.preview = { key, local: localIds, remote, pull, push, until: Date.now() + 120000 }
    const preview: SyncPreview = {
      key,
      expires: entry.preview.until,
      remainingPull: incoming.length - batch.length,
      remainingPush: outgoing.length - push.length,
      pull: pull.length,
      push: push.length,
      matched: local.size - outgoing.length,
      missing: batch.length - pull.length,
      samples: pull.map((t) => t.title),
      uploads: push.map((id) => local.get(id)!.title)
    }
    return { preview }
  }
  if (
    q.op !== 'sync' ||
    !plan ||
    q.preview !== plan.key ||
    Date.now() >= plan.until ||
    !equal([...localItems().keys()], plan.local) ||
    !equal(remote, plan.remote)
  )
    throw Error('changed')
  if (q.direction === 'pull') {
    if (plan.pull.length) await accept(plan.pull)
    validate()
    const saved = localItems()
    if (plan.pull.some((song) => !saved.has(nativeId(song)))) throw Error('uncertain')
    return { completed: plan.pull.length }
  }
  for (const id of plan.push) {
    validate()
    if (!localItems().has(id)) throw Error('changed')
    if (api.liked) {
      const existing = await readLike(id)
      validate()
      if (existing) throw Error('changed')
    }
    await writeLike(id, true)
    progress.completed++
  }
  validate()
  return { completed: progress.completed }
}
