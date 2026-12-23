import { playCount, providerPlays } from '../../shared/playCount'
import type { DirectoryFacts } from '../../shared/sourceAccounts'
import { obj, rowsOf } from '../media/remote'
import { cardImage } from './sourceAccount'

type Row = Record<string, unknown>

export function cardText(...values: unknown[]) {
  for (const value of values)
    if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 300)
}

function count(...values: unknown[]) {
  for (const value of values) {
    const n = playCount(value)
    if (n !== undefined) return n
  }
}

export function cardDate(value: unknown, recent = false) {
  const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n <= 0) return
  const ms = n < 1e11 ? n * 1000 : n
  if (ms >= (recent ? Date.UTC(2000, 0) : 1) && ms <= Date.now() + 60000) return ms
}

// Only project presentation fields. Never infer a navigation or mutation target from names or counters.
export function accountCard(
  row: Row,
  options: { people?: boolean; video?: boolean; tracks?: unknown } = {}
) {
  const creator = obj(row.creator ?? row.creator_info ?? row.owner ?? row.user ?? row.owner_info)
  const names = row.artists ?? row.singers ?? row.singer ?? row.creator
  const artists = rowsOf(Array.isArray(names) ? names.slice(0, 12) : [])
    .map((artist) =>
      cardText(artist.name, artist.nickname, artist.userName, artist.singerName, artist.simple_display_name,
        artist.author_name, artist.Name, obj(artist.base).author_name)
    )
    .filter(Boolean)
    .join(' / ')
  const subtitle = options.people
    ? cardText(row.authStatusDesc, row.expertTitle, row.remarkName)
    : cardText(
        creator.nickname,
        creator.nick,
        creator.name,
        creator.userName,
        creator.nick_name,
        creator.user_name,
        creator.uname,
        creator.Nick,
        obj(row.creator_info).nickname,
        obj(row.owner_info).nickname,
        obj(row.creator_info).nick,
        row.creator,
        row.creatorName,
        row.ownerName,
        row.creator_name,
        row.creatorNick,
        row.creator_nick,
        row.list_create_username,
        row.author_name,
        row.author,
        row.username,
        artists,
        obj(row.artist).name,
        obj(row.dj).nickname,
        obj(row.radio).name,
        row.artistName,
        row.artist_name,
        row.singerName,
        row.singer_name,
        row.singername,
        row.singer
      )
  const stats = obj(row.stats ?? row.statistics)
  const facts: DirectoryFacts = {
    description: cardText(
      options.people && row.signature,
      row.description,
      row.desc,
      row.Desc,
      row.briefDesc,
      row.intro,
      row.introduction,
      row.summary,
      row.list_intro,
      row.dissdesc,
      row.copywriter,
      row.rcmdtext,
      options.people && row.Signature
    ),
    followers: count(
      row.followeds,
      row.followedCount,
      row.fansCount,
      row.fanCount,
      row.FansNum,
      row.FansCount,
      row.fans_num,
      row.fans_count,
      row.follower_count,
      row.fans,
      row.Fans,
      row.fansnum,
      stats.follower_count
    ),
    following: count(row.follows, row.followCount, row.FollowNum, row.follow_count, row.following_count),
    playlists: count(row.playlistCount, row.playlist_count, row.DissNum),
    albums: count(row.albumSize, row.albumCount, row.album_count, row.AlbumNum),
    trackCount: count(
      options.tracks,
      row.trackCount,
      row.track_count,
      row.count_tracks,
      row.musicSize,
      row.songCount,
      row.song_cnt,
      row.songnum,
      row.song_num,
      row.songNumStr,
      row.musicNum,
      row.file_count,
      row.media_count,
      row.song_count,
      row.song_total,
      row.SongNum,
      row.songNum,
      row.songs_count,
      stats.track_count
    ),
    saves: count(
      row.subscribedCount,
      row.subCount,
      row.collectCount,
      row.collect_count,
      row.favorite_count,
      row.fav_cnt,
      stats.collect_count
    ),
    episodes: count(row.programCount, row.program_count),
    plays: options.people
      ? undefined
      : (providerPlays(row, options.video) ?? count(stats.play_count, row.playTimeCount)),
    published: options.people
      ? undefined
      : cardDate(row.publishTime ?? row.publish_time ?? row.pubtime ?? row.createTime ?? row.create_time),
    playedAt: cardDate(row.playedAt, true)
  }
  return {
    ...facts,
    subtitle,
    ...cardImage(
      row.coverImgUrl,
      row.picUrl,
      row.coverUrl,
      row.cover_url,
      row.cover_url_big,
      row.cover_url_medium,
      row.sizable_cover,
      row.cover_large,
      row.cover_medium,
      row.albumPic,
      row.albumPicUrl,
      row.pic_url,
      row.Cover,
      row.PicUrl,
      row.cover,
      row.logo,
      row.coverImg,
      row.coverImgURL,
      row.coverimg,
      row.imgurl,
      row.image,
      row.pic,
      row.img,
      row.picurl,
      row.img1v1Url,
      row.avatarUrl,
      row.avatar_url,
      row.avatar,
      row.user_pic,
      row.head_pic,
      row.headimg,
      row.headpic,
      row.headimgurl,
      row.Pic,
      row.HeadPic,
      row.Avatar,
      row.AvatarUrl,
      row.HeadUrl,
      row.head_url,
      row.face,
      obj(row.radio).picUrl,
      obj(row.album_info).img
    )
  }
}
