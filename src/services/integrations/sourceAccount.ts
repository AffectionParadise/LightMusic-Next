import type { Local } from '../../shared/model'
import { avatarPicture, picture } from '../../shared/picture'
import { playCount } from '../../shared/playCount'
import type { AccountSource, PersonalFeed, AccountRequest, DirectoryFacts, MusicPreferenceChange, MusicPreferences } from '../../shared/sourceAccounts'
// 当前用户请求遭拒无法证明已存身份改变，恢复时可推迟或重试检查。
export class AccountCheckDenied extends Error {}

export type AccountFetch = (url: string, init: RequestInit) => Promise<Response>
export type AccountClient = {
  fetch: AccountFetch
  csrf: () => Promise<string>
  kuwoUserId?: () => Promise<string | undefined>
  getRefreshToken?: () => Promise<string | undefined>
  setRefreshToken?: (value: string | undefined) => Promise<void>
  acceptQQLogin?: (uin: string, key: string) => Promise<void>
  confirmFavorite?: (mid: string) => Promise<void>
  signal: AbortSignal
}
export type Self = { id: string; name: string; avatar?: string }
export type Subscription = { kind: 'albums' | 'artists' | 'videos' | 'radios'; id: string; clip?: boolean }
// 只在已验证会话中使用，来源的列表句柄未必是目录 ID。
export type AccountDirectory = {
  private?: boolean
  publicId?: string
  owner?: string
  audioIds?: string[]
}
export type AccountItem =
  | {
      song: Local
      feedback?: 'daily' | 'fm'
      playedAt?: number
      target?: Subscription & { kind: 'videos' }
      subscription?: boolean
    }
  | (DirectoryFacts & {
      title: string
      subtitle?: string
      image?: string
      profile?: string
      profileName?: string
      entity?: { kind: import('../../shared/sourceAccounts').PersonalKind; id: string }
      playlist?: string
      directory?: AccountDirectory
      subscription?: boolean
      target?: Subscription
      editable?: boolean
    })
export type FeedResult = import('../../shared/sourceAccounts').FeedVariants & {
  items: AccountItem[]
  more: boolean
  missing?: number
  group?: string
  plays?: Map<string, number>
}

// 按原生 ID 对齐并保留重复播放顺序，解码结果缺项时不能把播放时间错配给相邻曲目。
export function recentTracks(result: FeedResult, rows: { id: string; time: unknown }[]): FeedResult {
  const byId = new Map(
    result.items.flatMap((item) =>
      'song' in item ? [[String(item.song.remote?.id), item.song] as const] : []
    )
  )
  const now = Date.now() + 60000
  const items = rows.flatMap(({ id, time }) => {
    const song = byId.get(id)
    if (!song) return []
    const stamp = typeof time === 'number' || typeof time === 'string' ? Number(time) : NaN
    const ms = stamp < 1e11 ? stamp * 1000 : stamp
    return [
      {
        song,
        ...(Number.isSafeInteger(ms) && ms >= Date.UTC(2000, 0) && ms <= now ? { playedAt: ms } : {})
      }
    ]
  })
  return { items, more: result.more, missing: rows.length - items.length }
}

// 补充封面仅限公开目录使用的图片主机。
export function cardImage(...values: unknown[]) {
  for (const candidate of values.flatMap((value) => {
    if (!value || typeof value !== 'object') return [value]
    const { url, urls, url_list: list } = value as Record<string, unknown>
    return [url, ...(Array.isArray(urls) ? urls.slice(0, 4) : []), ...(Array.isArray(list) ? list.slice(0, 4) : [])]
  })) {
    if (typeof candidate !== 'string') continue
    const url = picture(candidate) ?? avatarPicture(candidate)
    if (url) return { image: url }
  }
  return {}
}
export function playlistStats(count: unknown, plays: unknown, description?: unknown) {
  const n = typeof count === 'string' && /^\d+$/.test(count) ? Number(count) : count
  return {
    trackCount: typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : undefined,
    plays: playCount(plays),
    description: typeof description === 'string' ? description.trim().slice(0, 300) || undefined : undefined
  }
}
export type LoginChallenge = {
  image: string
  check: () => Promise<'pending' | 'scanned' | 'confirmed' | 'expired'>
  refresh?: (client: AccountClient) => Promise<LoginChallenge>
}
export interface ProviderAccount {
  feeds: PersonalFeed[]
  // 按实际请求的操作检查授权。
  challenge?(client: AccountClient, registerDevice?: boolean): Promise<LoginChallenge>
  revalidate?(client: AccountClient, song: Local, purpose: 'play' | 'download'): Promise<Local>
  self(client: AccountClient): Promise<Self | undefined>
  renew?(client: AccountClient): Promise<void>
  logout?(client: AccountClient): Promise<void>
  feed(
    client: AccountClient,
    user: Self,
    feed: PersonalFeed,
    page: number,
    list?: string,
    parent?: { feed: PersonalFeed; directory?: AccountDirectory }
  ): Promise<FeedResult>
  completeCards?(client: AccountClient, user: Self, feed: PersonalFeed, items: AccountItem[]): Promise<void>
  likes?(client: AccountClient, user: Self): Promise<string[]>
  resolve?(client: AccountClient, ids: string[]): Promise<Local[]>
  like?(client: AccountClient, id: string, value: boolean, user: Self): Promise<void>
  liked?(client: AccountClient, user: Self, id: string): Promise<boolean>
  dislike?(client: AccountClient, feed: 'daily' | 'fm', id: string): Promise<void>
  musicPreferences?(
    client: AccountClient, changes: MusicPreferenceChange[] | undefined, beforeWrite: () => void
  ): Promise<MusicPreferences>
  canEditPlaylists?(user: Self): boolean
  createPlaylist?(client: AccountClient, user: Self, name: string, beforeWrite: () => void): Promise<void>
  fmFeedback?: {
    accepts(song:Local):boolean
    submit(client:AccountClient,user:Self,song:Local):Promise<Local|undefined>
  }
  subscribe?(client: AccountClient, user: Self, list: string | Subscription, value: boolean): Promise<void>
  member?(client: AccountClient, user: Self, list: string, song: string, value: boolean): Promise<void>
  comment?(
    client: AccountClient,
    user: Self,
    action: Extract<AccountRequest, { op: 'comment' }>
  ): Promise<void>
}
export function accountAvatar(...candidates: unknown[]) {
  for (const candidate of candidates) {
    const src = avatarPicture(candidate)
    if (src) return src
  }
}
export function identity(id: unknown, name: unknown, avatar?: string): Self | undefined {
  if (!/^[1-9]\d{0,23}$/.test(String(id)) || typeof name !== 'string' || !name.trim()) return
  return { id: String(id), name: name.trim().slice(0, 80), ...(avatar && { avatar }) }
}

// 仅原生媒体适配器可查询，IPC 和第三方解析器均不能取得客户端。
export type Listener = { client: AccountClient; user: Self }
const listeners = new Map<string, Listener>()
const sessionObservers = new Set<() => void>()
export function onListenerChange(observer: () => void) {
  sessionObservers.add(observer)
  return () => sessionObservers.delete(observer)
}
export function publishListener(source: AccountSource, value: Listener) {
  listeners.set(source, value)
  for (const observer of sessionObservers) observer()
  value.client.signal.addEventListener(
    'abort',
    () => {
      if (listeners.get(source) === value) {
        listeners.delete(source)
        for (const observer of sessionObservers) observer()
      }
    },
    { once: true }
  )
}
export function listener(source?: string) {
  return source ? listeners.get(source) : undefined
}
