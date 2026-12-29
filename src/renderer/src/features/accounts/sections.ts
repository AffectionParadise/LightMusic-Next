import type { PersonalFeed, SourceAccount } from '../../../../shared/sourceAccounts'

export const feeds: Record<PersonalFeed, [string, string]> = {
  dailyHistory: ['历史日推', 'Past daily mixes'],
  suggestedCreators: ['推荐创作者', 'Recommended creators'],
  wishAlbums: ['想听', 'Want to listen'],
  listeningAlbums: ['在听', 'Listening now'],
  newSongs: ['关注歌手新歌', 'New songs from followed artists'],
  newVideos: ['关注歌手新 MV', 'New MVs from followed artists'],
  suggestedRadios: ['推荐电台', 'Recommended stations'],
  suggestedPrograms: ['推荐节目', 'Recommended episodes'],
  familiar: ['熟悉的旋律', 'Familiar favorites'],
  suggestedVideos: ['推荐 MV', 'Recommended MVs'],
  followingDynamic: ['关注动态', 'Following activity'],
  recentFollowing: ['最近更新的关注用户', 'Recently updated follows'],
  liveFollowing: ['关注中的直播', 'Following live rooms'],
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
  collectedPlaylists: ['收藏的收藏夹', 'Collected folders'],
  audioCollections: ['音频收藏夹', 'Audio collections'],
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
  yearRank: ['年度听歌排行', 'Yearly ranking'],
  allTime: ['所有时间排行', 'All-time ranking'],
  myRadio: ['我的电台', 'My stations'],
  programs: ['我的节目', 'My episodes'],
  following: ['我的关注', 'Following'],
  followers: ['我的粉丝', 'Followers'],
  counts: ['收藏统计', 'Collection counts'],
  accountStats: ['账号统计', 'Account stats'],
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
      'suggestedCreators',
      'recommended',
      'fm',
      'radar',
      'home',
      'newSongs',
      'newVideos',
      'suggestedRadios',
      'suggestedPrograms',
      'familiar',
      'suggestedVideos',
      'followingDynamic',
      'recentFollowing',
      'liveFollowing'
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
      'wishAlbums',
      'listeningAlbums',
      'artists',
      'videos',
      'likedVideos',
      'watchLater',
      'radios',
      'purchases',
      'purchasedAlbums',
      'cloud',
      'collectedPlaylists',
      'audioCollections'
    ].includes(feed)
  )
    return 1
  if (feed.startsWith('recent') || feed === 'week' || feed === 'yearRank' || feed === 'allTime') return 2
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
export function emptyFeedMessage(account: SourceAccount, feed: PersonalFeed, en: boolean) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  if (account.source === 'KW') {
    if (feed === 'likes')
      return cn('酷我未返回公开的喜欢列表。私密歌单仅在酷我内可见。', 'Kuwo returned no public liked songs. Check private playlists in Kuwo.')
    if (feed === 'playlists')
      return cn('酷我仅提供公开歌单。更改歌单可见性后，可在此刷新。', 'Only public playlists appear here. Refresh after changing visibility in Kuwo.')
  }
  if (account.source === 'XM') {
    if (feed === 'radios')
      return cn('喜马拉雅未返回订阅专辑。请核对登录账号，订阅后刷新。', 'No subscriptions returned. Check your Ximalaya account and refresh after subscribing.')
    if (feed === 'purchasedAlbums')
      return cn('喜马拉雅未返回已购专辑。请核对购买时使用的账号。', 'No albums returned. Check the Ximalaya account used for your purchases.')
    if (feed === 'suggestedRadios')
      return cn('喜马拉雅暂未提供推荐专辑，可稍后刷新或查看订阅。', 'No recommendations from Ximalaya yet. Refresh later or check your subscriptions.')
  }
  if (account.source === 'LZ') {
    if (feed === 'likes')
      return cn('官网未返回收藏歌曲。请核对登录账号，收藏后刷新。', 'No saved songs returned. Check the account used on the website and refresh.')
    if (feed === 'playlists')
      return cn('官网未返回歌单。请核对登录账号，创建歌单后刷新。', 'No playlists returned. Check your account and refresh after creating a playlist on the website.')
  }
  return feedName(account, feed, en) + cn('中还没有内容，可切换其他分类。', ' is empty. Try another category.')
}

export function feedName(a: SourceAccount, feed: PersonalFeed, en: boolean) {
  const cn = (a: string, b: string) => (en ? b : a)
  if (a.source === 'BI' && feed === 'playlists') return cn('我的收藏夹', 'Favorites folders')
  if (a.source === 'BI' && feed === 'playlist') return cn('收藏夹内容', 'Folder contents')
  if (a.source === 'BI' && feed === 'suggestedVideos') return cn('首页推荐视频', 'Home videos')
  if (a.source === 'BI' && feed === 'followingDynamic') return cn('关注动态', 'Following activity')
  if (a.source === 'BI' && feed === 'recentFollowing') return cn('最近更新', 'Recent updates')
  if (a.source === 'BI' && feed === 'liveFollowing') return cn('关注直播', 'Following live rooms')
  if (a.source === 'BI' && feed === 'collectedPlaylists') return cn('收藏的收藏夹', 'Collected folders')
  if (a.source === 'BI' && feed === 'audioCollections') return cn('音频收藏夹', 'Audio collections')
  if (a.source === 'BI' && feed === 'accountStats') return cn('账号统计', 'Account stats')
  if (['KG', 'QQ'].includes(a.source) && feed === 'membership') return cn('会员状态', 'Membership')
  if (a.source === 'KG' && feed === 'recommended') return cn('风格推荐', 'Style mix')
  if (a.source === 'QQ' && feed === 'fm') return cn('猜你喜欢', 'For you radio')
  if (a.source === 'QQ' && feed === 'radar') return cn('私人 FM', 'Personal radio')
  if (a.source === 'QQ' && feed === 'daily') return cn('每日 30 首', 'Daily 30')
  if (a.source === 'QQ' && feed === 'week') return cn('本周听歌排行', 'This week')
  if (a.source === 'QQ' && feed === 'cloud') return cn('微云音乐网盘', 'Weiyun music')
  if (a.source === 'QQ' && feed === 'newSongs') return cn('新歌推荐', 'New releases')
  if (a.source === 'XM' && feed === 'suggestedRadios') return cn('推荐专辑', 'Recommended albums')
  if (a.source === 'XM' && feed === 'radios') return cn('订阅专辑', 'Subscribed albums')
  if (a.source === 'ME' && feed === 'fm') return cn('猜你喜欢', 'For you')
  if (a.source === 'ME' && feed === 'recommended') return cn('专属推荐音单', 'Personalized audio lists')
  if (a.source === 'ME' && feed === 'suggestedRadios') return cn('专属推荐剧集', 'Personalized dramas')
  if (a.source === 'ME' && feed === 'likes') return cn('喜欢的声音', 'Liked sounds')
  if (a.source === 'ME' && feed === 'playlists') return cn('创建的音单', 'Created audio lists')
  if (a.source === 'ME' && feed === 'collection') return cn('收藏的音单', 'Saved audio lists')
  if (a.source === 'ME' && feed === 'radios') return cn('订阅的剧集', 'Subscribed dramas')
  if (a.source === 'ME' && feed === 'myRadio') return cn('我的剧集', 'My dramas')
  if (a.source === 'DB' && feed === 'albums') return cn('听过', 'Listened')
  if (a.source === 'KW' && feed === 'likes') return cn('我喜欢的音乐', 'Liked songs')
  if (a.source === 'KW' && feed === 'playlists') return cn('我的公开歌单', 'My public playlists')
  if (a.source === 'HK' && feed === 'suggestedVideos') return cn('首页推荐视频', 'Home videos')
  if (a.source === 'HK' && feed === 'newVideos') return cn('关注动态', 'Following activity')
  if (a.source === 'HK' && feed === 'following') return cn('近期更新的关注', 'Recently active creators')
  if ((a.source === 'GG' || a.source === 'HF') && feed === 'collection') return cn('收藏的音乐帖', 'Saved music posts')
  if ((a.source === 'GG' || a.source === 'HF') && feed === 'topics') return cn('发布的音乐帖', 'My music posts')
  if (a.source === 'HF' && feed === 'fm') return cn('收藏帖相关推荐', 'Related to saved posts')
  if (a.source === 'FA' && feed === 'videos') return cn('收藏的视频', 'Saved videos')
  if (a.source === 'FA' && feed === 'suggestedVideos') return cn('收藏视频相关推荐', 'Related to saved videos')
  if (a.source === 'DT' && feed === 'albums') return cn('我的专辑', 'My albums')
  if (a.source === 'QI' && feed === 'collection') return cn('收藏歌单', 'Saved playlists')
  if (a.source === 'QI' && feed === 'artists') return cn('收藏歌手', 'Saved artists')
  if (a.source === 'FS' && feed === 'likes') return cn('歌曲收藏', 'Saved songs')
  if (a.source === 'FS' && feed === 'collection') return cn('歌单收藏', 'Saved playlists')
  if (a.source === 'MG' && feed === 'playlists') return cn('自建歌单', 'Created playlists')
  if (['NC', 'QQ', 'MG'].includes(a.source) && feed === 'collection') return cn('收藏歌单', 'Saved playlists')
  if (a.source === 'QQ' && feed === 'home') return cn('首页推荐歌单', 'Home playlists')
  return feeds[feed][Number(en)]
}
