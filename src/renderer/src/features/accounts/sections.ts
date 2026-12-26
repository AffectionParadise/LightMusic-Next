import type { PersonalFeed, SourceAccount } from '../../../../shared/sourceAccounts'

export const feeds: Record<PersonalFeed, [string, string]> = {
  dailyHistory: ['历史日推', 'Past daily mixes'],
  newSongs: ['关注歌手新歌', 'New songs from followed artists'],
  newVideos: ['关注歌手新 MV', 'New MVs from followed artists'],
  suggestedRadios: ['推荐电台', 'Recommended stations'],
  suggestedPrograms: ['推荐节目', 'Recommended episodes'],
  familiar: ['熟悉的旋律', 'Familiar favorites'],
  suggestedVideos: ['推荐 MV', 'Recommended MVs'],
  topics: ['收藏专栏', 'Saved columns'],
  receivedComments: ['收到的评论', 'Received comments'],
  friends: ['我的好友', 'Friends'],
  purchasedAlbums: ['已购专辑', 'Purchased albums'],
  daily: ['每日推荐', 'Daily mix'],
  home: ['首页推荐', 'Home picks'],
  radar: ['雷达推荐', 'Radar'],
  fm: ['私人 FM', 'Personal radio'],
  likes: ['喜欢的歌曲', 'Liked songs'],
  playlists: ['我的歌单', 'My playlists'],
  playlist: ['歌单曲目', 'Playlist tracks'],
  recommended: ['推荐歌单', 'Suggested playlists'],
  albums: ['收藏专辑', 'Albums'],
  artists: ['关注歌手', 'Artists'],
  likedVideos: ['赞过的视频', 'Liked videos'],
  watchLater: ['稍后再看', 'Watch later'],
  videos: ['收藏视频', 'Videos'],
  radios: ['订阅电台', 'Radio'],
  cloud: ['我的云盘', 'Cloud files'],
  recent: ['最近播放', 'Recently played'],
  recentVideos: ['最近视频', 'Recent videos'],
  recentAlbums: ['最近专辑', 'Recent albums'],
  recentPlaylists: ['最近歌单', 'Recent playlists'],
  recentRadios: ['最近电台', 'Recent stations'],
  recentVoices: ['最近声音', 'Recent episodes'],
  week: ['近七天排行', 'Last 7 days'],
  allTime: ['所有时间排行', 'All-time ranking'],
  myRadio: ['我的电台', 'My stations'],
  programs: ['我的节目', 'My episodes'],
  following: ['我的关注', 'Following'],
  followers: ['我的粉丝', 'Followers'],
  counts: ['收藏统计', 'Collection counts'],
  level: ['账号等级', 'Account level'],
  membership: ['黑胶等级', 'VIP level'],
  dislikedSongs: ['不喜欢的歌曲', 'Disliked songs'],
  dislikedArtists: ['不喜欢的歌手', 'Disliked artists'],
  dislikedStyles: ['不喜欢的风格', 'Disliked styles'],
  myComments: ['我的评论', 'My comments'],
  purchases: ['已购歌曲', 'Purchases'],
  collection: ['云端收藏', 'Collections']
}
export function sectionOf(feed: PersonalFeed) {
  if (
    [
      'daily',
      'dailyHistory',
      'recommended',
      'fm',
      'radar',
      'home',
      'newSongs',
      'newVideos',
      'suggestedRadios',
      'suggestedPrograms',
      'familiar',
      'suggestedVideos'
    ].includes(feed)
  )
    return 0
  if (
    [
      'likes',
      'collection',
      'topics',
      'playlists',
      'playlist',
      'albums',
      'artists',
      'videos',
      'likedVideos',
      'watchLater',
      'radios',
      'purchases',
      'purchasedAlbums',
      'cloud'
    ].includes(feed)
  )
    return 1
  if (feed.startsWith('recent') || feed === 'week' || feed === 'allTime') return 2
  return 3
}
export const countLabels = new Map<string, [string, string]>([
  ['created', ['自建歌单', 'Created playlists']],
  ['subscribed', ['收藏歌单', 'Saved playlists']],
  ['programs', feeds.programs],
  ['myRadio', feeds.myRadio],
  ['albums', feeds.albums],
  ['artists', feeds.artists],
  ['videos', ['收藏 MV', 'Saved MVs']],
  ['radios', feeds.radios]
])

export type Section = ReturnType<typeof sectionOf>
export function sectionsOf(a: SourceAccount) {
  return ([0, 1, 2, 3] as const).filter(
    (id) =>
      (id === 3 && !a.feeds.length) ||
      a.feeds.some((feed) => sectionOf(feed) === id) ||
      (id === 1 && a.sync)
  )
}
export function feedName(a: SourceAccount, feed: PersonalFeed, en: boolean) {
  const cn = (a: string, b: string) => (en ? b : a)
  if (a.source === 'BI' && feed === 'playlists') return cn('我的收藏夹', 'Favorites folders')
  if (a.source === 'BI' && feed === 'playlist') return cn('收藏夹内容', 'Folder contents')
  if (a.source === 'BI' && feed === 'suggestedVideos') return cn('首页推荐视频', 'Home videos')
  if (['KG', 'QQ'].includes(a.source) && feed === 'membership') return cn('会员状态', 'Membership')
  if (a.source === 'KG' && feed === 'recommended') return cn('风格推荐', 'Style mix')
  if (a.source === 'QQ' && feed === 'fm') return cn('猜你喜欢', 'For you radio')
  if (a.source === 'QQ' && feed === 'newSongs') return cn('新歌推荐', 'New releases')
  if (a.source === 'XM' && feed === 'suggestedRadios') return cn('推荐专辑', 'Recommended albums')
  if (a.source === 'XM' && feed === 'radios') return cn('订阅专辑', 'Subscribed albums')
  if (a.source === 'MG' && feed === 'playlists') return cn('自建歌单', 'Created playlists')
  if (['NC', 'QQ', 'MG'].includes(a.source) && feed === 'collection') return cn('收藏歌单', 'Saved playlists')
  if (a.source === 'QQ' && feed === 'home') return cn('首页推荐歌单', 'Home playlists')
  return feeds[feed][Number(en)]
}
