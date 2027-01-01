// 升级后为已有网站分区保留独立退出登录入口。
export const upgradedWebsiteSources = ['KW', 'HK', 'GG', 'HF', 'FA'] as const
export const officialAccountSources = ['MG', 'ME', 'FS', 'LZ', 'DT', 'DB', 'QI', ...upgradedWebsiteSources] as const
export const websiteOnlySources = ['YY'] as const
export const accountSources = ['NC', 'KG', 'QQ', 'QS', 'BI', 'XM', ...officialAccountSources, ...websiteOnlySources] as const
export const accountItemLimit = 1500
// 从当前行连续播放可遍历已加载目录。批量操作单独限制一次提交的行数。
export const accountBatchLimit = 500
export const kugouMemberCooldownMs = 60000
export type MemberRestriction = { code: 20028 | 34139; retryAt: number }
export class KugouMemberError extends Error {
  readonly restriction: MemberRestriction

  constructor(restriction: MemberRestriction) {
    super('listRestricted')
    this.restriction = restriction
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
  'followingDynamic',
  'recentFollowing',
  'liveFollowing',
  'topics',
  'receivedComments',
  'friends',
  'purchasedAlbums',
  'fm',
  'radar',
  'home',
  'likes',
  'playlists',
  'collectedPlaylists',
  'audioCollections',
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
  'accountStats',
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
  sessionOnly?: boolean
  canPersist?: boolean
  revision: number
  name?: string
  /** 仅本次登录有效的不透明 light://art 句柄。 */
  avatar?: string
  checked?: number
  loginRetryAt?: number
  /** 新二维码会话已建立，来源尚未返回图片。 */
  issuingQr?: boolean
  /** 来源已确认本次验证，当前用户身份仍未知。 */
  confirmedQr?: boolean
  /** 显式网页登录，用于网易云验证或在独立窗口等待完成。 */
  officialLogin?: 'pending'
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
export type PersonalAction = 'play' | 'insert' | 'append' | 'download' | 'favoriteVideo'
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
  /** 独立详情窗口使用的哔哩哔哩公开视频标识。 */
  videoId?: string
  /** 本地曲库 ID 仅用于显示红心，实际操作仍须会话行键。 */
  videoKey?: string
  /** 共享操作使用公开目录字段，私有句柄及来源原始响应留在主进程。 */
  media?: Pick<import('./model').Track, 'id' | 'resourceId' | 'commentId' | 'mvId' | 'programId' | 'format' | 'noDownload' | 'suggestion'>
  group?: string
  album?: string
  duration?: number
  cover?: string
  key: string
  /** 仅限单次登录的不透明标识，禁止作为操作键。 */
  identity?: string
  /** 此账号行所代表实体的稳定本地曲库键。 */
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
        | { op: 'login'; registerDevice?: boolean; official?: true; sessionOnly?: true }
        | { op: 'check' | 'refreshQr' | 'disconnect' | 'preview' | 'website' | 'renew' | 'logout' }
        | { op: 'feed'; feed: PersonalFeed; page: number; list?: string; continuation?: string; variant?: string }
        | { op: 'play'; key: string; keys?: string[] }
        | { op: 'tracks'; keys: string[]; action: PersonalAction | 'prepare' }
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
    | 'renewMissingToken'
    | 'renewInfoRejected'
    | 'renewTimestampInvalid'
    | 'renewChallengeRejected'
    | 'renewRefreshRejected'
    | 'renewTokenMissingAfterRefresh'
    | 'renewConfirmRejected'
    | 'qrRejected'
    | 'qrFailed'
    | 'qrNotCompleted'
    | 'qrUnconfirmed'
    | 'qrLimited'
    | 'qrInterrupted'
    | 'maintenance'
    | 'privateListUnavailable'
    | 'listRestricted'
    | 'folderRestricted'
    | 'unavailable'
    | 'network'
    | 'changed'
    | 'unsupported'
    | 'pending'
    | 'uncertain'
    | 'limit'
    | 'busy'
  page?: PersonalPage
  /** 一次性续页凭据，用于该账号启动的队列下一页。 */
  continuation?: string
  preview?: SyncPreview
  completed?: number
  liked?: boolean
  destination?: { kind: PersonalKind; term: string; name: string }
  feedback?: string
  discussion?: import('./model').Track
}
