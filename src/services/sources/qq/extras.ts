import {
  asRows,
  qqRequest,
  qqSong,
  tracks,
  tiles,
  resultCount,
  type Context,
  type Results,
  type Row
} from '../../catalogue/catalogue'
import { artistAlbums, artistVideos } from '../../catalogue/qqArtist'
import { qqBatch, qqDetail, qqNumber } from '../../catalogue/qqTracks'
import { qqMvInfo } from '../../media/mvDetails'
import { clean, obj, rowsOf } from '../../media/remote'
import { timestamp } from '../../../shared/model'

const relation = 'music.recommend.TrackRelationServer'
const notes = (lines: string[]): Results => ({ songs: [], items: [], notes: lines, more: false })
async function credits(id: string, signal: AbortSignal) {
  const { track, data } = await qqDetail(id, signal)
  const songid = qqNumber(track.id)
  if (!songid) throw Error('schema id')
  const task = AbortSignal.any([signal, AbortSignal.timeout(4500)])
  const read = (module: string, method: string, param: Row) =>
    qqRequest(module, method, param, task).catch(() => undefined)
  const [team, tags, fans, annotations, comments] = await Promise.all([
    read('music.sociality.KolWorksTag', 'SongProducer', { songid }),
    read(relation, 'GetSongLabels', { songid }),
    read('music.musicasset.SongFavRead', 'GetSongFansNumberById', { v_songId: [songid] }),
    read('music.musichallSong.PlayLyricInfo', 'GetSingingAnnotationsInfo', {
      songID: songid,
      needNum: false
    }),
    read('music.globalComment.CommentCountSrv', 'GetCmCount', {
      request: { biz_id: String(songid), biz_type: 1, biz_sub_type: 2 }
    })
  ])
  signal.throwIfAborted()
  const lines: string[] = []
  const add = (label: string, values: unknown[]) => {
    const text = [
      ...new Set(
        values
          .filter((v) => typeof v === 'string')
          .map(clean)
          .filter(Boolean)
      )
    ]
      .join(' / ')
      .slice(0, 500)
    if (text) lines.push(label + '\t' + text)
  }
  for (const key of ['company', 'genre', 'lan', 'pub_time']) {
    const values = rowsOf(obj(obj(data.info)[key]).content)
      .slice(0, 8)
      .map((t) => t.value)
    add(key, key === 'pub_time' && !values.length ? [track.time_public] : values)
  }
  if (qqNumber(track.bpm) && Number(track.bpm) <= 400) add('bpm', [String(track.bpm)])
  const count = qqNumber(obj(fans?.m_numbers)[songid])
  if (count) add('fans', [count.toLocaleString('en-US')])
  const stats = obj(comments?.response)
  const total = resultCount(stats.count)
  if (
    String(stats.biz_id) === String(songid) &&
    stats.biz_type === 1 &&
    stats.biz_sub_type === 2 &&
    total != null
  )
    add('comments', [total.toLocaleString('en-US')])
  add(
    'tags',
    rowsOf(tags?.labels)
      .slice(0, 20)
      .map((t) => t.tagTxt)
  )
  if (annotations?.hasSingingAnnotationsLyric === true) add('annotations', ['✓'])
  for (const row of rowsOf(team?.Lst).slice(0, 40)) {
    const role = clean(row.Title).replace(/\s/g, ' ').slice(0, 40)
    if (role)
      add(
        role,
        rowsOf(row.Producers)
          .slice(0, 24)
          .map((t) => t.Name)
      )
  }
  return notes(lines)
}

async function moments(id: string, signal: AbortSignal) {
  const { track } = await qqDetail(id, signal)
  const number = qqNumber(track.id)
  if (!number) throw Error('schema id')
  // This gateway accepts at most 15 per request. NextPos is opaque.
  const read = (LastPos: string) =>
    qqRequest(
      'music.globalComment.SongTsComment',
      'GetSongTsCmList',
      {
        LastPos,
        HashTagID: '',
        SeekTs: -1,
        Size: 15,
        BizType: 1,
        BizId: String(number)
      },
      signal
    )
  const first = await read('')
  const rows = asRows(first.CmList).slice(0, 15)
  if (
    first.HasMore &&
    typeof first.NextPos === 'string' &&
    first.NextPos.length > 0 &&
    first.NextPos.length <= 1024
  ) {
    const next = await read(first.NextPos).catch(() => undefined)
    signal.throwIfAborted()
    if (next) rows.push(...rowsOf(next.CmList).slice(0, 15))
  }
  const seen = new Set<string>()
  const items = rows.flatMap((t) => {
    const seconds = resultCount(rowsOf(t.SongTsElems)[0]?.Ts)
    const text = clean(t.Content).replace(/\s+/g, ' ')
    const key = clean(t.CmId)
    if (!text || !key || seen.has(key) || seconds == null || !(seconds < Number(track.interval))) return []
    seen.add(key)
    return [{ seconds, text }]
  })
  return notes(items.sort((a, b) => a.seconds - b.seconds).map((t) => timestamp(t.seconds) + '\t' + t.text))
}

async function feed(signal: AbortSignal) {
  const read = (From: number) =>
    qqRequest('music.playlist.PlaylistSquare', 'GetRecommendFeed', { From, Size: 20 }, signal)
  const first = await read(0)
  const rows = asRows(first.List)
  const next = qqNumber(first.FromLimit)
  // FromLimit is an opaque position, independent of the number of cards.
  if (first.HasMore === true && next) {
    const second = await read(next).catch(() => undefined)
    signal.throwIfAborted()
    if (second) rows.push(...rowsOf(second.List))
  }
  return {
    ...tiles(
      'QQ',
      'playlist',
      rows.map((row) => obj(obj(row.Playlist).basic)),
      (t) => {
        const cover = obj(t.cover)
        return [
          t.tid,
          t.title,
          obj(t.creator).nick,
          cover.big_url || cover.medium_url || cover.default_url,
          { trackCount: resultCount(t.song_cnt) }
        ]
      }
    ),
    more: false
  }
}

export async function extraPage({ kind, term, page, signal }: Context): Promise<Results> {
  if (kind === 'qqFeed') return feed(signal)
  if (kind === 'qqRadar') {
    const d = await qqRequest(
      relation,
      'GetRadarSong',
      { Page: page, ReqType: 0, FavSongs: [], EntranceSongs: [] },
      signal
    )
    const result = tracks(
      asRows(d.VecSongs).map((t) => t.Track),
      qqSong
    )
    return { ...result, more: !!d.HasMore && result.songs.length > 0 }
  }
  if (kind === 'qqAlbumsId' || kind === 'qqVideosId') {
    const args = /^([a-zA-Z0-9]{1,64})_(\d{1,4})$/.exec(term)
    if (!args) throw Error('id')
    const type = Number(args[2])
    if (kind === 'qqVideosId') return artistVideos(args[1], page, signal, type)
    if (![0, 1, 11].includes(type)) throw Error('id')
    return artistAlbums(args[1], page, signal, type)
  }
  if (kind === 'qqSongsId') {
    const data = await qqMvInfo(term, signal)
    if (data.vid !== term) throw Error('schema id')
    const ids = [
      ...new Set((Array.isArray(data.related_songs) ? data.related_songs : []).filter(qqNumber).map(String))
    ].slice(0, 30)
    const songs = await qqBatch(ids, true, signal)
    return {
      ...tracks(
        ids.flatMap((k) => (songs.has(k) ? [songs.get(k)] : [])),
        qqSong
      ),
      more: false
    }
  }
  if (kind === 'qqCreditsId') return credits(term, signal)
  if (kind === 'qqMomentsId') return moments(term, signal)
  if (kind === 'qqVersionsId') {
    const { track } = await qqDetail(term, signal)
    const songid = qqNumber(track.id)
    if (!songid) throw Error('schema id')
    const d = await qqRequest(
      'music.musichallSong.OtherVersionServer',
      'GetOtherVersionSongs',
      { songid },
      signal
    )
    const songs = tracks(d.versionList, qqSong).songs.filter(
      (t) => t.remote?.id !== track.mid && Number(t.remote?.songId) !== songid
    )
    return { items: [], songs: [...new Map(songs.map((t) => [t.id, t])).values()], more: false }
  }
  if (kind === 'qqLists') {
    const [mid, ...previous] = term.split(',')
    if (!previous.length || previous.length > 10 || !previous.every(qqNumber)) throw Error('id')
    const { track } = await qqDetail(mid, signal)
    const songid = qqNumber(track.id)
    if (!songid) throw Error('schema id')
    const d = await qqRequest(
      relation,
      'GetRelatedPlaylist',
      { songid, vecPlaylist: previous.map(Number) },
      signal
    )
    if (Number(d.retcode) !== 0) throw Error('schema')
    const rows = asRows(d.vecPlaylist).filter((t) => !previous.includes(String(t.tid)))
    return {
      ...tiles('QQ', 'playlist', rows, (t) => [
        t.tid,
        t.title,
        t.creator,
        t.cover,
        { trackCount: resultCount(t.songNum) }
      ]),
      more: !!rows.length && Number(d.hasMore) === 1
    }
  }
  throw Error('source')
}
