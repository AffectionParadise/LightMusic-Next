import type { Local } from '../../shared/model'
import { avatarPicture, picture } from '../../shared/picture'
import { playCount } from '../../shared/playCount'
import type { AccountSource, PersonalFeed, AccountRequest, DirectoryFacts, MusicPreferenceChange, MusicPreferences } from '../../shared/sourceAccounts'
// An explicit refusal of a current-user request is not proof that the
// saved identity changed. The restore flow can defer or repeat this check.
export class AccountCheckDenied extends Error {}

export type AccountFetch = (url: string, init: RequestInit) => Promise<Response>
export type AccountClient = {
  fetch: AccountFetch
  csrf: () => Promise<string>
  kuwoUserId?: () => Promise<string | undefined>
  acceptQQLogin?: (uin: string, key: string) => Promise<void>
  confirmFavorite?: (mid: string) => Promise<void>
  signal: AbortSignal
}
export type Self = { id: string; name: string; avatar?: string }
export type Subscription = { kind: 'albums' | 'artists' | 'videos' | 'radios'; id: string; clip?: boolean }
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
      entity?: { kind: import('../../shared/sourceAccounts').PersonalKind; id: string }
      playlist?: string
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

// Align by native ID, never by the position of a decoder result. A missing track must
// not move another play's time onto its neighbour. Keep repeated plays in source order.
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

// Restrict optional cover hints to the same image hosts as public catalogue results.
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
  // Authorization checks are tied to the actual requested operation.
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
    list?: string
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

// Only native media adapters use this lookup. Neither IPC nor third-party resolvers receive a client.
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
