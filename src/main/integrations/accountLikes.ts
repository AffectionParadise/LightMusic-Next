import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import type { AccountClient, ProviderAccount, Self } from '../../services/integrations/sourceAccount'
import { qqSongId } from '../../shared/comments'
import type { Local } from '../../shared/model'
import type { AccountRequest, AccountResult, SyncPreview } from '../../shared/sourceAccounts'
import type { FavoritePlacement } from '../library/favorites'
import { accountSong, isAccountRecording, nativeId, type AccountRows } from './accountRows'

type Preview = {
  key: string
  local: string[]
  remote: string[]
  pull: Local[]
  push: string[]
  until: number
}

export type AccountLikesState = {
  preview?: Preview
  deferred?: Set<string>
  importGroup?: Pick<Preview, 'local' | 'remote'> & { at: number }
}
const equal = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => b[i] === id)

// 只携带本批新歌的本地曲库键。上次导入和原有收藏都可以作为位置参照，重启后无需持久化云端列表。
function placement(plan: Preview, local: Map<string, Local>, group: AccountLikesState['importGroup']): FavoritePlacement {
  const after = new Map<string, string>()
  const pending = new Map(plan.pull.map(song => [nativeId(song), song.id]))
  let previous: string | undefined
  for (const id of plan.remote) {
    const existing = local.get(id)
    if (existing) previous = existing.id
    else {
      const added = pending.get(id)
      if (previous && added) after.set(added, previous)
    }
  }
  const now = Date.now()
  // 仅连续确认且两端列表没有外部变化的批次共用时间，避免“最近收藏”把旧页排在新页之前。
  const same = group && equal(group.local, plan.local) && equal(group.remote, plan.remote)
  return { after, at: same ? Math.min(group.at, now) : now }
}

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
    accept: (songs: Local[], placement: FavoritePlacement) => Promise<unknown>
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
    entry.importGroup = undefined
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
  const localItems = () => {
    const items = new Map<string, Local>()
    for (const song of localTracks()) {
      if (!isAccountRecording(song, source)) continue
      const id = nativeId(song)
      const valid = source === 'QQ' ? qqSongId.test(id) && !/^\d+$/.test(id) : /^[1-9]\d{0,22}$/.test(id)
      if (valid && !items.has(id)) items.set(id, song)
    }
    return items
  }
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
    // 暂缺详情的记录等其余记录处理后再试。一次预览仍只查一批，避免首批缺失挡住整份列表。
    const waiting = entry.deferred
    const ready = waiting ? incoming.filter(id => !waiting.has(id)) : incoming
    const available = ready.length ? ready : incoming
    const batch = available.slice(0, 30)
    // 平台逐首置顶时，先从尾批开始，预览仍按本地原顺序展示。
    const push = outgoing.slice(source === 'QQ' ? -1 : -10)
    const details = batch.length ? await api.resolve(client, batch) : []
    validate()
    if (details.some((t) => !isAccountRecording(t, source) || !batch.includes(nativeId(t))))
      throw Error('changed')
    const resolved = new Map(details.map((t) => [nativeId(t), t]))
    const pull = batch.flatMap((id) => resolved.get(id) ?? [])
    if (!equal([...localItems().keys()], localIds)) throw Error('changed')
    const deferred = new Set(ready.length && waiting ? incoming.filter(id => waiting.has(id)) : [])
    for (const id of batch) if (!resolved.has(id)) deferred.add(id)
    entry.deferred = deferred.size ? deferred : undefined
    const key = randomUUID()
    entry.preview = { key, local: localIds, remote, pull, push, until: Date.now() + 120000 }
    const preview: SyncPreview = {
      key,
      expires: entry.preview.until,
      remainingPull: available.length - batch.length,
      remainingPush: outgoing.length - push.length,
      pull: pull.length,
      push: push.length,
      matched: local.size - outgoing.length,
      missing: deferred.size,
      samples: pull.map((t) => t.title),
      uploads: push.map((id) => local.get(id)!.title)
    }
    return { preview }
  }
  const current = localItems()
  if (
    q.op !== 'sync' ||
    !plan ||
    q.preview !== plan.key ||
    Date.now() >= plan.until ||
    !equal([...current.keys()], plan.local) ||
    !equal(remote, plan.remote)
  )
    throw Error('changed')
  if (q.direction === 'pull') {
    if (!plan.pull.length) return { completed: 0 }
    const position = placement(plan, current, entry.importGroup)
    await accept(plan.pull, position)
    validate()
    const saved = localItems()
    if (plan.pull.some((song) => !saved.has(nativeId(song)))) throw Error('uncertain')
    entry.importGroup = plan.remote.some(id => !saved.has(id))
      ? { local: [...saved.keys()], remote: plan.remote, at: position.at }
      : undefined
    return { completed: plan.pull.length }
  }
  for (const id of plan.push.toReversed()) {
    validate()
    if (!equal([...localItems().keys()], plan.local)) throw Error('changed')
    if (api.liked) {
      const existing = await readLike(id)
      validate()
      if (existing || !equal([...localItems().keys()], plan.local)) throw Error('changed')
    }
    await writeLike(id, true)
    progress.completed++
  }
  validate()
  return { completed: progress.completed }
}
