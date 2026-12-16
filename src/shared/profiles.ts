export const subPages = [
  'radioPostersId',
  'radioArtistsId','radioSubscribersId',
  'userFollowsId','userFansId','userCoversId','userBackingId',
  'artistFansId','artistPartnersId','artistPhotosId',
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
    NC: ['artistId', 'artistAlbumsId', 'artistVideosId','artistFansId'],
    DB:['artistId','artistPartnersId','artistPhotosId','artistFansId'],
    QI:['artistId','artistAlbumsId'],
    KG: ['artistId', 'artistAlbumsId', 'artistVideosId'],
    KW: ['artistId', 'artistAlbumsId', 'artistVideosId'],
    QQ: ['artistId', 'artistAlbumsId', 'artistVideosId'],
    MG: ['artistId', 'artistAlbumsId'],
    QS: ['artistId', 'artistAlbumsId']
  },
  user: {
    NC: ['userId', 'userRadiosId','userFollowsId','userFansId'],
    BI:['userId','userFollowsId','userFansId'],
    FS:['userId','userCoversId','userBackingId','userFollowsId','userFansId'],
    HK:['userId'],
    QQ: ['userId', 'userSavedId', 'userAlbumsId'],
    ME: ['userId', 'userCreatedId', 'userSavedId', 'userRadiosId', 'userSubscriptionsId','userFollowsId','userFansId'],
    XM: ['userId', 'userRadiosId', 'userSubscriptionsId','userFollowsId','userFansId'],
    DT: ['userId','userFollowsId','userFansId'],
    DB: ['userId', 'userRadiosId']
  }
}
export function profileTabs(source: string, kind: string) {
  if (kind.startsWith('radio')){
    const tabs=source==='DB'?['radioId','radioPostersId','radioArtistsId']:source==='ME'?['radioId','radioArtistsId']:source==='NC'?['radioId','radioSubscribersId']:[]
    return tabs.includes(kind)?tabs:[]
  }
  const group = kind.startsWith('artist') ? profiles.artist : profiles.user
  const keys = Object.hasOwn(group, source) ? group[source] : []
  return keys.includes(kind) ? keys : []
}
export const detailTitle = (id: string, source: string, en: boolean) => {
  const labels: Record<string, string[]> = {
    radioId: source==='DB'?['剧照','Stills']:['节目','Episodes'],
    radioArtistsId:source==='DB'?['演职人员','Cast']:['配音演员','Cast'],
    radioSubscribersId:['订阅者','Subscribers'],
    artistFansId:['粉丝','Fans'],
    artistPartnersId:['合作影人','Co-stars'],
    artistPhotosId:['影人照片','Photos'],
    userFollowsId:['关注','Following'],
    userFansId:['粉丝','Fans'],
    userCoversId:['翻唱','Covers'],
    userBackingId:['伴奏','Backing tracks'],
    radioPostersId: ['海报', 'Posters'],
    artistId: source==='DB'?['参演作品','Filmography']:['歌曲', 'Songs'],
    artistAlbumsId: ['专辑', 'Albums'],
    artistVideosId: ['MV', 'Videos'],
    userId:source==='FS'?['原唱','Originals']:['BI','HK'].includes(source)?['视频','Videos']:['DB', 'DT'].includes(source)
      ? ['专辑', 'Albums']
      : ['NC', 'QQ'].includes(source)
        ? ['公开歌单', 'Playlists']
        : ['作品', 'Tracks'],
    userCreatedId: ['创建的歌单', 'Created playlists'],
    userSavedId: ['收藏的歌单', 'Saved playlists'],
    userAlbumsId: ['收藏的专辑', 'Saved albums'],
    userRadiosId: source === 'DB' ? ['电影', 'Movies'] : ['电台', 'Radio'],
    userSubscriptionsId: ['订阅', 'Subscriptions']
  }
  return labels[id]?.[en ? 1 : 0] || id
}
