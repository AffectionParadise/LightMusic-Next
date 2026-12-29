import { accountCard, cardText } from '../../integrations/accountCards'
import type { Local } from '../../../shared/model'
import { cardImage, type AccountItem } from '../../integrations/sourceAccount'
import { metadata, type Row } from '../../catalogue/catalogue'
import { obj, rowsOf, remoteTrack, kugouAuthors } from '../../media/remote'
import { fileHash, numeric, videoCover, videoDetails } from './records'

function accountVideoCover(row: Row) {
  const cover = obj(row.cover)
  return videoCover(
    row.hdpic, row.hd_pic, row.mv_img, row.mvpic, row.mv_pic, row.video_pic, row.video_cover,
    row.img, row.imgurl, row.img_url, row.video_img, row.pic, row.Pic, cover.big_url, row.cover,
    row.cover_url, row.sizable_cover, obj(row.trans_param).union_cover, row.album_cover,
    cardImage(row.hdpic, row.video_cover, row.cover, row.img, row.pic).image
  )
}

export async function savedVideos(rows: Row[], signal: AbortSignal, liked: boolean) {
  const missing = new Map<string, Local[]>()
  const items = rows.flatMap<AccountItem>((raw) => {
    const nested = obj(raw.video_info)
    const row = { ...raw, ...obj(raw.base), ...nested, ...obj(nested.base) }
    const title = cardText(
      row.videoname, row.video_name, row.video_title, row.mv_name, row.title, row.name, row.filename, row.file_name
    )
    if (!title) return []
    const card = accountCard(row, { video: true })
    const image = accountVideoCover(row) || videoCover(card.image)
    // 喜欢列表可能省略 mvhash，改用与歌手视频相同的 MKV 标识。
    const rendition = liked ? fileHash(row.mkv_sd_hash) || fileHash(row.mkv_qhd_hash) : ''
    const hash = (fileHash(row.mvhash) || fileHash(row.mv_hash) || rendition).toLowerCase()
    if (!hash) return [{ ...card, title, image }]
    const credits = kugouAuthors(rowsOf(row.authors ?? row.singers).map(author => author.base ?? author))
    const track = remoteTrack('KG', hash, title, credits.length ? credits : card.subtitle, 'MV',
      Number(row.duration ?? row.timelength) / 1000, true)
    const id = numeric(row.videoid) || numeric(row.video_id) || numeric(row.mvid) || numeric(row.mv_id) ||
      (liked && numeric(row.id))
    return metadata(track, image, { hash, playCount: card.plays, credits }).map((song) => {
      if (id && (!image || !credits.some(author => author.id) || !song.duration)) {
        const group = missing.get(id) ?? []
        group.push(song)
        missing.set(id, group)
      }
      return { song }
    })
  })
  // 每页最多一次可选公开查询，须同时匹配视频和录音，禁止发送账号会话或给只读行授予播放权。
  if (missing.size) {
    const details = await videoDetails([...missing.keys()].slice(0, 30), signal).catch(() => [])
    signal.throwIfAborted()
    for (const detail of details) {
      const group = missing.get(numeric(detail.video_id))
      if (!group || Number(detail.is_publish) !== 1 || Number(detail.deleted) !== 0) continue
      const image = accountVideoCover(detail)
      const authors = kugouAuthors(detail.authors)
      const artist = authors.map(a => a.name).join(' / ')
      const duration = Number(detail.timelength) / 1000
      const hashes = [detail.mkv_sd_hash, detail.mkv_qhd_hash, detail.mvhash].map((h) => fileHash(h).toLowerCase())
      for (const song of group) {
        const remote = song.remote
        if (!remote || !hashes.includes(String(remote.hash))) continue
        if (!remote.albumThumbUrl && image) remote.albumThumbUrl = image
        if (!song.duration && Number.isFinite(duration) && duration > 0) song.duration = remote.duration = duration
        if (artist && (!song.artist || artist === song.artist) && !rowsOf(remote.credits).some(a => a.id)) {
          song.artist = remote.artist = artist
          remote.credits = authors
        }
      }
    }
  }
  return items
}
