export const subPages = [
  'playlistSubscribersId',
  'radioDescId',
  'radioPostersId',
  'radioArtistsId',
  'radioSubscribersId',
  'userFeaturedId',
  'userAudioSavedId',
  'userCollectionsId',
  'userWeekId',
  'userAllId',
  'userDescId',
  'userRecommendedId',
  'userHotId',
  'userVideosId',
  'userVideosPlayedId',
  'userVideosSavedId',
  'userFollowsId',
  'userFansId',
  'userCoversId',
  'userBackingId',
  'artistFansId',
  'artistPartnersId',
  'artistPhotosId',
  'artistTopId',
  'artistAlbumsId',
  'artistVideosId',
  'userCreatedId',
  'userSavedId',
  'userAlbumsId',
  'userRadiosId',
  'userSubscriptionsId'
] as const
export type SubPage = (typeof subPages)[number]
const profiles: Record<string, Record<string, string[]>> = {
  artist: {
    ME: ['artistId'],
    NC: ['artistId', 'artistTopId', 'artistAlbumsId', 'artistVideosId', 'artistFansId'],
    DB: ['artistId', 'artistPartnersId', 'artistPhotosId', 'artistFansId'],
    QI: ['artistId', 'artistAlbumsId'],
    KG: ['artistId', 'artistAlbumsId', 'artistVideosId'],
    KW: ['artistId', 'artistAlbumsId', 'artistVideosId'],
    QQ: ['artistId', 'artistAlbumsId', 'artistVideosId', 'artistPhotosId'],
    MG: ['artistId', 'artistAlbumsId', 'artistVideosId'],
    QS: ['artistId', 'artistAlbumsId']
  },
  user: {
    HF: ['userId'],
    GG: ['userId'],
    NC: ['userId', 'userWeekId', 'userAllId', 'userRadiosId', 'userFollowsId', 'userFansId'],
    BI: [
      'userId',
      'userHotId',
      'userAudioSavedId',
      'userFeaturedId',
      'userCollectionsId',
      'userSavedId',
      'userVideosId',
      'userVideosPlayedId',
      'userVideosSavedId',
      'userFollowsId',
      'userFansId'
    ],
    FS: ['userId', 'userCoversId', 'userBackingId', 'userFollowsId', 'userFansId'],
    HK: ['userId'],
    QQ: ['userId', 'userCreatedId', 'userSavedId', 'userAlbumsId'],
    ME: [
      'userId',
      'userHotId',
      'userCreatedId',
      'userSavedId',
      'userRadiosId',
      'userSubscriptionsId',
      'userFollowsId',
      'userFansId'
    ],
    XM: [
      'userId',
      'userDescId',
      'userRadiosId',
      'userSubscriptionsId',
      'userFollowsId',
      'userFansId',
      'userRecommendedId'
    ],
    DT: ['userId', 'userFollowsId', 'userFansId'],
    DB: ['userId', 'userRadiosId']
  }
}
export type DetailPage = {
  source: string
  kind: string
  term: string
  name: string
  album?: { item: { id: string; name: string } }
}

// 资料页各标签展示同一实体。双方都有 ID 时禁止只比较名称，不同发行可同名。
export function currentEntity(
  page: DetailPage | undefined,
  source: string,
  type: string,
  id?: string,
  name?: string
) {
  if (!page || page.source !== source || !page.kind.endsWith('Id')) return false
  if (page.kind !== type + 'Id' && !(page.kind.startsWith(type) && subPages.some((k) => k === page.kind)))
    return false
  const album = type === 'album' ? page.album?.item : undefined
  if (id) return id === page.term || id === album?.id
  const normalize = (value: string) => value.normalize('NFKC').trim().toLowerCase()
  return !!name && normalize(name) === normalize(album?.name || page.name)
}
export function profileTabs(source: string, kind: string, term?: string) {
  if (source === 'ME' && (term == null || term.startsWith('org_'))) {
    const groups = ['artistId', 'artistPartnersId', 'artistFansId']
    if (groups.includes(kind)) return groups
  }
  if (source === 'NC' && (kind === 'playlistId' || kind === 'playlistSubscribersId'))
    return ['playlistId', 'playlistSubscribersId']
  if (source === 'DB' && term && (
    (kind.startsWith('radio') && /^(?:book|game)_/.test(term)) ||
    (kind.startsWith('artist') && term.startsWith('personage_'))
  )) return []
  if (source === 'XM' && term?.startsWith('fm_')) return []
  if (source === 'XM' && (kind === 'radioId' || kind === 'radioDescId')) return ['radioId', 'radioDescId']
  if (kind.startsWith('radio')) {
    const tabs =
      source === 'DB'
        ? ['radioId', 'radioPostersId', 'radioArtistsId']
        : source === 'ME'
          ? ['radioId', 'radioArtistsId']
          : source === 'NC'
            ? ['radioId', 'radioSubscribersId']
            : []
    return tabs.includes(kind) ? tabs : []
  }
  const group = kind.startsWith('artist') ? profiles.artist : profiles.user
  const keys = Object.hasOwn(group, source) ? group[source] : []
  return keys.includes(kind) ? keys : []
}
export const detailTitle = (id: string, source: string, en: boolean, term?: string) => {
  const labels: Record<string, string[]> = {
    playlistId: ['歌曲', 'Songs'],
    playlistSubscribersId: ['收藏者', 'Subscribers'],
    radioDescId: ['降序', 'Descending'],
    radioId:
      source === 'XM' ? ['升序', 'Ascending'] : source === 'DB' ? ['图片', 'Photos'] : ['节目', 'Episodes'],
    radioArtistsId: source === 'DB' ? ['演职人员', 'Cast'] : ['配音演员', 'Cast'],
    radioSubscribersId: ['订阅者', 'Subscribers'],
    artistFansId: source === 'ME' ? ['社团职员', 'Staff'] : ['粉丝', 'Fans'],
    artistPartnersId: source === 'ME' ? ['声优', 'Cast'] : ['合作影人', 'Co-stars'],
    artistPhotosId: source === 'QQ' ? ['歌手写真', 'Photos'] : ['影人照片', 'Photos'],
    userFollowsId: ['关注', 'Following'],
    userFansId: ['粉丝', 'Fans'],
    userCoversId: ['翻唱', 'Covers'],
    userBackingId: ['伴奏', 'Backing tracks'],
    radioPostersId: ['海报', 'Posters'],
    artistId:
      source === 'ME'
        ? term?.startsWith('org_')
          ? ['社团广播剧', 'Dramas']
          : ['参演广播剧', 'Drama credits']
        : source === 'DB'
          ? ['参演作品', 'Filmography']
          : ['歌曲', 'Songs'],
    artistTopId: ['热门精选', 'Top songs'],
    artistAlbumsId: ['专辑', 'Albums'],
    artistVideosId: ['MV', 'Videos'],
    userFeaturedId: ['代表作', 'Featured'],
    userAudioSavedId: ['最多收藏', 'Most saved audio'],
    userCollectionsId: ['合集与系列', 'Collections'],
    userWeekId: ['最近一周', 'Last week'],
    userAllId: ['所有时间', 'All time'],
    userDescId: ['声音降序', 'Episodes (desc.)'],
    userRecommendedId: ['相关推荐', 'Recommended'],
    userHotId: ['最多播放', 'Most played'],
    userVideosId: ['视频', 'Videos'],
    userVideosPlayedId: ['视频播放量', 'Most watched'],
    userVideosSavedId: ['视频收藏量', 'Most saved videos'],
    userId:
      source === 'XM'
        ? ['声音升序', 'Episodes (asc.)']
        : source === 'ME'
          ? ['最新作品', 'Latest works']
          : source === 'BI'
            ? ['音频', 'Audio']
            : source === 'FS'
              ? ['原唱', 'Originals']
              : source === 'HK'
                ? ['视频', 'Videos']
                : ['DB', 'DT'].includes(source)
                  ? ['专辑', 'Albums']
                  : ['NC', 'QQ'].includes(source)
                    ? ['公开歌单', 'Playlists']
                    : ['作品', 'Tracks'],
    userCreatedId: ['创建的歌单', 'Created playlists'],
    userSavedId: source === 'BI' ? ['公开收藏夹', 'Public folders'] : ['收藏的歌单', 'Saved playlists'],
    userAlbumsId: ['收藏的专辑', 'Saved albums'],
    userRadiosId:
      source === 'XM' ? ['专辑', 'Albums'] : source === 'DB' ? ['电影', 'Movies'] : ['电台', 'Radio'],
    userSubscriptionsId: ['订阅', 'Subscriptions']
  }
  return labels[id]?.[en ? 1 : 0] || id
}
