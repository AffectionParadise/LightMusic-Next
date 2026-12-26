import { asRows, get, kwSong, resultCount, tiles, tracks, type Results } from '../../catalogue/catalogue'
import { clean, obj } from '../../media/remote'
import { deniesDownload, hasPlaybackBlock, offFlag } from '../../../shared/access'

const ids = /^[1-9]\d{0,19}$/
export async function recommendation(code: string, page: number, signal: AbortSignal): Promise<Results> {
  if (page > 1) return { items: [], songs: [], more: false }
  const reply = await get('https://www.kuwo.cn/pc/index/info?apiVer=1', signal)
  if (reply.status !== 200 || reply.success === false) throw Error('schema')
  const data = obj(reply.data)
  if (code === 'kwLists') {
    const rows = asRows(obj(data.playList).list).filter(
      (row) => Number(row.source) === 8 && ids.test(String(row.sourceId))
    )
    return {
      ...tiles('KW', 'playlist', rows, (t) => [
        t.sourceId,
        t.name || t.disName,
        '',
        t.pic,
        { trackCount: resultCount(clean(t.inFo).match(/^(\d+)首歌曲$/)?.[1]) }
      ]),
      more: false
    }
  }
  const mv = code === 'kwVideos'
  if (!mv && code !== 'kwSingles') throw Error('schema unknown feed')
  const result = tracks(obj(mv ? data.hotMv : data.newSingleSong).list, (row) => {
    // The MV page is addressed by recording ID. Never use a billing VID or a URL.
    const parts = mv && typeof row.sourceId === 'string' ? row.sourceId.split(';', 9) : []
    const id = mv ? parts[8] : String(row.id)
    if (!ids.test(id) || (mv && (Number(row.source) !== 7 || parts[5] !== 'MUSIC_' + id))) return []
    const songs = kwSong(
      {
        ...row,
        id,
        DC_TARGETID: id,
        artistid: row.artistId,
        albumid: row.albumId,
        albumpic: mv ? undefined : row.pic
      },
      mv
    )
    const rights = obj(row.payInfo)
    for (const song of songs) {
      if (hasPlaybackBlock(row) || hasPlaybackBlock(rights) || Number(rights.cannotOnlinePlay))
        song.restricted = true
      if (
        deniesDownload(row) ||
        Number(rights.cannotDownload) ||
        offFlag(row.download) ||
        offFlag(row.isdownload) ||
        (mv && offFlag(obj(row.mvpayinfo).download))
      )
        song.noDownload = true
    }
    return songs
  })
  return { ...result, more: false }
}
