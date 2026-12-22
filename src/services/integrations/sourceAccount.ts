import type { Local } from '../../shared/model'
import { avatarPicture, picture } from '../../shared/picture'
import type { AccountSource, PersonalFeed, AccountRequest } from '../../shared/sourceAccounts'
export type AccountFetch = (url: string, init: RequestInit) => Promise<Response>
export type AccountClient = {
  fetch: AccountFetch
  csrf: () => Promise<string>
  confirmFavorite?: (mid: string) => Promise<void>
  signal: AbortSignal
}
export type Self = { id: string; name: string; avatar?: string }
export type Subscription = { kind: 'albums' | 'artists' | 'videos' | 'radios'; id: string; clip?: boolean }
export type AccountItem =
  | { song: Local; feedback?: 'daily' | 'fm' }
  | {
      title: string
      subtitle?: string
      image?: string
      entity?: { kind: import('../../shared/sourceAccounts').PersonalKind; id: string }
      playlist?: string
      subscription?: boolean
      target?: Subscription
      editable?: boolean
    }
export type FeedResult = {
  items: AccountItem[]
  more: boolean
  missing?: number
  group?: string
  plays?: Map<string, number>
}

// Restrict optional cover hints to the same image hosts as public catalogue results.
export function cardImage(...values: unknown[]) {
  for (const candidate of values) {
    const url = picture(candidate) ?? avatarPicture(candidate)
    if (url) return { image: url }
  }
  return {}
}
export interface ProviderAccount {
  feeds: PersonalFeed[]
  // Authorization checks are tied to the actual requested operation.
  challenge?(
    client: AccountClient,
    registerDevice?: boolean
  ): Promise<{ image: string; check: () => Promise<'pending' | 'scanned' | 'confirmed' | 'expired'> }>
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
  likes?(client: AccountClient, user: Self): Promise<string[]>
  resolve?(client: AccountClient, ids: string[]): Promise<Local[]>
  like?(client: AccountClient, id: string, value: boolean, user: Self): Promise<void>
  liked?(client: AccountClient, user: Self, id: string): Promise<boolean>
  dislike?(client: AccountClient, feed: 'daily' | 'fm', id: string): Promise<void>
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
export function publishListener(source: AccountSource, value: Listener) {
  listeners.set(source, value)
  value.client.signal.addEventListener(
    'abort',
    () => {
      if (listeners.get(source) === value) listeners.delete(source)
    },
    { once: true }
  )
}
export function listener(source?: string) {
  return source ? listeners.get(source) : undefined
}
