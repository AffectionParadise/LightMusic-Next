export const matrix = {
  NC: [
    'daily fm recommended dailyHistory newSongs newVideos suggestedRadios suggestedVideos suggestedPrograms',
    'likes playlists collection albums artists videos radios cloud purchases purchasedAlbums topics',
    'recent recentVideos recentAlbums recentPlaylists recentRadios recentVoices week allTime',
    'myRadio programs following followers counts level membership myComments receivedComments'
  ],
  KG: [
    'daily fm recommended dailyHistory',
    'playlists likes videos likedVideos cloud purchases purchasedAlbums',
    'recent week allTime',
    'following followers friends membership'
  ],
  QQ: [
    'fm radar home recommended newSongs',
    'likes playlists collection albums videos artists',
    '',
    'following followers friends membership dislikedSongs dislikedArtists dislikedStyles'
  ],
  QS: ['daily familiar', 'playlists collection likes', '', ''],
  BI: ['suggestedVideos', 'playlists watchLater', 'recentVideos', 'following followers'],
  MG: ['daily', 'likes playlists collection', '', '']
}
export const labels = {
  daily: '每日推荐',
  familiar: '熟悉的旋律',
  suggestedPrograms: '推荐节目',
  watchLater: '稍后再看',
  dislikedSongs: '不喜欢的歌曲',
  dislikedArtists: '不喜欢的歌手',
  dislikedStyles: '不喜欢的风格',
  newSongs: '关注歌手新歌',
  newVideos: '关注歌手新 MV',
  suggestedRadios: '推荐电台',
  suggestedVideos: '推荐 MV',
  topics: '收藏专栏',
  receivedComments: '收到的评论',
  friends: '我的好友',
  fm: '私人 FM',
  recommended: '推荐歌单',
  dailyHistory: '历史日推',
  likes: '喜欢的歌曲',
  playlists: '我的歌单',
  albums: '收藏专辑',
  artists: '关注歌手',
  videos: '收藏视频',
  radios: '订阅电台',
  cloud: '我的云盘',
  purchases: '已购歌曲',
  recent: '最近播放',
  recentVideos: '最近视频',
  recentAlbums: '最近专辑',
  recentPlaylists: '最近歌单',
  recentRadios: '最近电台',
  recentVoices: '最近声音',
  week: '近七天排行',
  allTime: '所有时间排行',
  myRadio: '我的电台',
  programs: '我的节目',
  following: '我的关注',
  followers: '我的粉丝',
  counts: '收藏统计',
  level: '账号等级',
  membership: '黑胶等级',
  myComments: '我的评论',
  likedVideos: '赞过的视频',
  purchasedAlbums: '已购专辑',
  radar: '雷达推荐',
  home: '首页推荐歌单',
  collection: '云端收藏'
}
export const overrides = {
  KG: { membership: '会员状态', recommended: '风格推荐' },
  NC: { collection: '收藏歌单' },
  MG: { playlists: '自建歌单', collection: '收藏歌单' },
  BI: { suggestedVideos: '首页推荐视频', playlists: '我的收藏夹' },
  QQ: { fm: '猜你喜欢', radar: '私人 FM', newSongs: '新歌推荐', collection: '收藏歌单', membership: '会员状态' }
}
