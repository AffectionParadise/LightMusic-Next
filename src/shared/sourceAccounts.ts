// Upgrades keep a separate way to sign out of pre-existing website partitions.
export const upgradedWebsiteSources = ['KW', 'HK', 'GG', 'HF', 'FA'] as const
export const officialAccountSources = ['MG', 'ME', 'FS', 'LZ', 'DT', 'DB', 'QI', ...upgradedWebsiteSources] as const
export const websiteOnlySources = ['YY'] as const
export const accountSources = ['NC', 'KG', 'QQ', 'QS', 'BI', 'XM', ...officialAccountSources, ...websiteOnlySources] as const
export const accountItemLimit = 1500
export const kugouMemberCooldownMs = 60000
export type MemberRestriction = { code: 20028 | 34139; retryAt: number }
export class KugouMemberError extends Error {
  constructor(readonly restriction: MemberRestriction) {
    super('listRestricted')
  }
}
export function memberRestrictionMessage(en: boolean, restriction?: MemberRestriction) {
  const code = restriction?.code
  if (code === 20028)
    return en
      ? 'Kugou requires verification to read playlist tracks (20028). Check Kugou for a prompt and retry later.'
      : '酷狗要求安全验证，暂时无法读取歌单曲目（20028）。请在酷狗查看验证提示，稍后重试。'
  if (code === 34139)
    return en
      ? 'Kugou temporarily limited requests for playlist tracks (34139). Please retry later.'
      : '酷狗暂时限制读取歌单曲目（34139）。请稍后重试。'
  return en
    ? 'Kugou requires verification or has limited playlist requests. Please retry later.'
    : '酷狗要求安全验证或限制了歌单请求，请稍后重试。'
}
export type AccountSource = (typeof accountSources)[number]
export const personalFeeds = [
  'daily',
  'dailyHistory',
  'suggestedCreators',
  'wishAlbums',
  'listeningAlbums',
  'newSongs',
  'newVideos',
  'suggestedRadios',
  'suggestedPrograms',
  'familiar',
  'suggestedVideos',
  'topics',
  'receivedComments',
  'friends',
  'purchasedAlbums',
  'fm',
  'radar',
  'home',
  'likes',
  'playlists',
  'recommended',
  'playlist',
  'albums',
  'artists',
  'videos',
  'likedVideos',
  'watchLater',
  'radios',
  'cloud',
  'recent',
  'recentVideos',
  'recentAlbums',
  'recentPlaylists',
  'recentRadios',
  'recentVoices',
  'week',
  'yearRank',
  'allTime',
  'myRadio',
  'programs',
  'following',
  'followers',
  'counts',
  'level',
  'membership',
  'dislikedSongs',
  'dislikedArtists',
  'dislikedStyles',
  'myComments',
  'purchases',
  'collection'
] as const
export type PersonalFeed = (typeof personalFeeds)[number]
export type CommentOperation = 'post' | 'reply' | 'delete' | 'like' | 'unlike'
export type SourceAccount = {
  source: AccountSource
  phase: 'public' | 'guest' | 'pending' | 'active' | 'expired'
  restoring?: boolean
  restoreBlocked?: boolean
  retryAt?: number
  temporary?: boolean
  revision: number
  name?: string
  /** Opaque light://art handle, valid only for this signed-in session. */
  avatar?: string
  checked?: number
  loginRetryAt?: number
  /** The new QR session exists, but the provider has not yet delivered its image. */
  issuingQr?: boolean
  /** The provider confirmed this challenge. The current user is still unknown. */
  confirmedQr?: boolean
  /** Explicit website sign-in, offered for NetEase verification or pending in a separate window. */
  officialLogin?: 'offered' | 'pending'
  feeds: PersonalFeed[]
  likes: boolean
  sync: boolean
  comments: boolean
  editPlaylists: boolean
  createPlaylist?: boolean
  canRenew?: boolean
  sessionControls: boolean
}
export type PersonalKind = 'albumId' | 'artistId' | 'radioId' | 'userId'
export type PersonalAction = 'play' | 'insert' | 'append' | 'download'
export type PersonalLink = 'entity' | 'artist' | 'album' | 'comments'
export type DirectoryFacts = {
  plays?: number
  trackCount?: number
  description?: string
  followers?: number
  following?: number
  playlists?: number
  albums?: number
  saves?: number
  episodes?: number
  published?: number
  playedAt?: number
}
export type PersonalItem = DirectoryFacts & {
  entity?: PersonalKind
  artistLink?: string
  artists?: { name: string; linked: boolean }[]
  albumLink?: boolean
  comments?: boolean
  download?: boolean
  unavailable?: boolean
  video?: boolean
  videoId?: string
  group?: string
  album?: string
  duration?: number
  cover?: string
  key: string
  /** Opaque, scoped to a single sign-in. Never accepted as an action key. */
  identity?: string
  /** Stable local-library key for an entity represented by this account row. */
  resourceKey?: string
  profileFavorite?: boolean
  resource?: { kind: 'playlist' | 'album' | 'artist' | 'radio' | 'user' | 'rank'; id: string }
  track?: boolean
  title: string
  subtitle?: string
  kind: 'song' | 'playlist' | 'info'
  subscription?: boolean
  editable?: boolean
  feedback?: 'daily' | 'fm'
}
export type FeedVariants = { variants?: { id: string; name: string }[]; selectedVariant?: string }
export type PersonalPage = FeedVariants & { items: PersonalItem[]; more: boolean; missing?: number }
type Bound = { source: AccountSource; revision: number }
export type MusicPreference = { key: string; name: string; score: number }
export type MusicPreferenceChange = { key: string; from: number; score: number }
export type MusicPreferences = { profiles: MusicPreference[]; writable: boolean }

export type AccountRequest =
  | { op: 'status' }
  | (Bound &
      (
        | { op: 'login'; registerDevice?: boolean; official?: true }
        | { op: 'check' | 'refreshQr' | 'disconnect' | 'preview' | 'website' | 'renew' | 'logout' }
        | { op: 'feed'; feed: PersonalFeed; page: number; list?: string; continuation?: string; variant?: string }
        | { op: 'play'; key: string; keys?: string[] }
        | { op: 'tracks'; keys: string[]; action: PersonalAction }
        | { op: 'link'; key: string; target: PersonalLink; artistIndex?: number }
        | { op: 'likeStatus'; key: string }
        | { op: 'musicPreferences'; changes?: MusicPreferenceChange[] }
        | { op: 'createPlaylist'; name: string }
        | { op: 'dislike'; key: string }
        | { op: 'like'; key: string; value: boolean }
        | { op: 'trackLike'; song: string; value?: boolean }
        | { op: 'subscribe'; key: string; value: boolean }
        | { op: 'member'; key: string; list: string; value: boolean }
        | { op: 'sync'; preview: string; direction: 'pull' | 'push' }
        | {
            op: 'comment'
            action: CommentOperation
            kind?: import('./comments').NcCommentKind
            song: string
            comment?: string
            content?: string
          }
      ))
export type SyncPreview = {
  key: string
  pull: number
  push: number
  matched: number
  missing: number
  samples: string[]
  uploads: string[]
  expires?: number
  remainingPull?: number
  remainingPush?: number
}
export type AccountResult = {
  accounts: SourceAccount[]
  memberRestriction?: MemberRestriction
  preferences?: MusicPreferences
  qr?: string
  scanned?: boolean
  error?:
    | 'vault'
    | 'expired'
    | 'unchanged'
    | 'renewDenied'
    | 'renewUnchanged'
    | 'qrRejected'
    | 'qrVerification'
    | 'qrFailed'
    | 'qrNotCompleted'
    | 'qrUnconfirmed'
    | 'qrLimited'
    | 'qrInterrupted'
    | 'maintenance'
    | 'privateListUnavailable'
    | 'listRestricted'
    | 'unavailable'
    | 'network'
    | 'changed'
    | 'unsupported'
    | 'pending'
    | 'uncertain'
    | 'limit'
    | 'busy'
  page?: PersonalPage
  /** Single-use continuation for the next page of the queue started by this account. */
  continuation?: string
  preview?: SyncPreview
  completed?: number
  liked?: boolean
  destination?: { kind: PersonalKind; term: string; name: string }
  feedback?: string
  discussion?: import('./model').Track
}
