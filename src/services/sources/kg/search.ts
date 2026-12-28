import { str, searchRows, make, request } from '../../search/sourceSearch'
import { providerPlays } from '../../../shared/playCount'
import { catalogueQuality } from '../../catalogue/catalogueQuality'
import { type Local } from '../../../shared/model'
import { obj, credits, rowsOf, clean } from '../../media/remote'
import { artistNames, displayText } from '../../../shared/displayText'
import { mvBinding } from '../../media/mvBinding'
import { z } from 'zod'
import { kgCatalogue } from '../../catalogue/kgCatalogue'
import { fileHash, numeric, temporary, tiers } from './records'

const kg = z
  .object({
    ID: str,
    SongName: z.string(),
    SingerName: z.string(),
    Singers: z.unknown().optional(),
    SingerId: z.unknown().optional(),
    AlbumID: str.nullish(),
    AlbumName: z.string().nullish(),
    FileHash: z.string(),
    HQFileHash: z.string().nullish(),
    SQFileHash: z.string().nullish(),
    ResFileHash: z.string().nullish(),
    Image: z.string().nullish(),
    Duration: z.number().nullish()
  })
  .catchall(z.unknown())
// 相邻命中项异常不能移除有效来源。
function kugouCredits(t: z.infer<typeof kg>) {
  const singers = credits(t.Singers)
  if (singers.length) return singers
  const ids = Array.isArray(t.SingerId) ? t.SingerId : [t.SingerId]
  // 斜线可能属于单个艺人名称，如 AC/DC。
  const names = artistNames(t.SingerName)
  const parts = names.length === 1 && ids.length > 1 ? displayText(t.SingerName).split('/') : names
  return parts.map((name, i) => ({ name: name.trim(), id: String(ids[i] || '') }))
}
// 同一页的不同入口可能将标准、HQ 或 SQ 哈希放在主字段。仅按唯一匹配的录音补档，
// 不替换原 ID、播放哈希或权限，也不让推导出的哈希参与下一次匹配。
function renditionIndex(rows: z.infer<typeof kg>[]) {
  const index = new Map<string, { hash: string; seconds: number } | null>()
  const versions = rows.map((row) => {
    const alternate = tiers(row)
    const hqHash = fileHash(row.HQFileHash) || alternate.hqHash
    const sqHash = fileHash(row.SQFileHash) || alternate.sqHash
    const hrHash =
      row.ResFileSize == null || Number(row.ResFileSize) > 0
        ? fileHash(row.ResFileHash) || alternate.hrHash
        : ''
    const seconds = Number(row.Duration)
    if (hrHash && seconds > 0) {
      for (const key of [fileHash(row.FileHash), hqHash, sqHash]) {
        if (!key) continue
        const normalized = key.toLowerCase()
        const prior = index.get(normalized)
        if (prior === undefined) index.set(normalized, { hash: hrHash, seconds })
        else if (
          prior &&
          (prior.hash.toLowerCase() !== hrHash.toLowerCase() || Math.abs(prior.seconds - seconds) > 2)
        )
          index.set(normalized, null)
      }
    }
    return { hqHash, sqHash, hrHash }
  })
  return rows.map((row, i) => {
    const hashes = versions[i]
    if (hashes.hrHash || !row.Duration || row.Duration <= 0) return hashes
    let match = ''
    for (const key of [fileHash(row.FileHash), hashes.hqHash, hashes.sqHash]) {
      const candidate = index.get(key.toLowerCase())
      if (candidate === undefined) continue
      if (
        !candidate ||
        Math.abs(candidate.seconds - row.Duration) > 2 ||
        (match && match.toLowerCase() !== candidate.hash.toLowerCase())
      )
        return hashes
      match = candidate.hash
    }
    return { ...hashes, hrHash: match }
  })
}
export function decode(raw: unknown): Local[] {
  const { lists } = z.object({ data: z.object({ lists: searchRows(kg) }) }).parse(raw).data
  const versions = renditionIndex(lists)
  return lists.map((t, i) => {
    const singers = kugouCredits(t)
    const track = make(
      'KG',
      {
        id: t.ID,
        playCount: providerPlays(t),
        mvId: mvBinding('KG', t),
        qualityType: catalogueQuality('KG', { ...t, ...versions[i] }),
        hash: t.FileHash,
        ...versions[i],
        albumThumbUrl: t.Image || '',
        name: t.SongName,
        artist: singers.map((c) => c.name).join(' / ') || t.SingerName,
        credits: singers,
        releaseId: t.AlbumID || undefined,
        duration: t.Duration || 0,
        albumName: t.AlbumName || ''
      },
      t
    )
    const mix = numeric(t.MixSongID ?? t.ID)
    if (mix && mix === t.ID) track.remote!.kgMixId = mix
    return track
  })
}
export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  const s = encodeURIComponent(q)
  const url =
    'https://songsearch.kugou.com/song_search_v2?keyword=' +
    s +
    '&page=' +
    page +
    '&pagesize=30&userid=0&clientver=&platform=WebFilter&filter=2&iscorrection=1&privilege_filter=0'
  try {
    const data = obj(await request(url, signal))
    const code = Number(data.code)
    if ([401, 403, 405, 429].includes(code)) throw Error(code === 429 ? 'HTTP 429' : 'restricted')
    const tracks = decode(data)
    if (
      tracks.length ||
      page !== 1 ||
      (data.status != null && Number(data.status) !== 1) ||
      Number(data.errcode) ||
      (data.code != null && ![0, 200].includes(code))
    )
      return tracks
  } catch (error) {
    signal.throwIfAborted()
    if (
      !(error instanceof Error) ||
      !/^(?:HTTP (?:404|408|500|502|503|504)|fetch failed)$/.test(error.message)
    )
      throw error
  }
  // 移动和网页目录共用 album_audio_id，勿混用 audio_id。仅补全缺失搜索结果，所选录音和音质仍须常规媒体校验。
  const modern = await kgCatalogue(
    '/v2/search/song',
    signal,
    {
      keyword: q,
      page: String(page),
      pagesize: '30',
      platform: 'AndroidFilter',
      iscorrection: '1',
      privilegefilter: '0',
      area_code: '1',
      dopicfull: '1'
    },
    undefined,
    'complexsearch.kugou.com'
  ).catch((error) => {
    signal.throwIfAborted()
    if (!temporary(error)) throw error
    return undefined
  })
  if (Array.isArray(modern?.lists) && modern.lists.length) return decode({ data: modern })
  let info = modern?.info
  if (!Array.isArray(info)) {
    const second = obj(await request(
      'https://mobiles.kugou.com/api/v3/search/song?format=json&keyword=' +
        s + '&page=' + page + '&pagesize=30', signal))
    if (Number(second.status) !== 1 || Number(second.errcode)) return []
    info = obj(second.data).info
  }
  const lists = rowsOf(info)
    .slice(0, 30)
    .flatMap((row) => {
      const id = clean(row.album_audio_id)
      const name = clean(row.songname)
      const artist = clean(row.singername)
      const hash = clean(row.hash)
      if (!/^[1-9]\d{0,19}$/.test(id) || !name || !artist || !/^[a-f\d]{32}$/i.test(hash)) return []
      return [
        {
          ID: id,
          SongName: name,
          SingerName: artist,
          AlbumID: row.album_id,
          AlbumName: clean(row.album_name),
          FileHash: hash,
          HQFileHash: clean(row['320hash']),
          SQFileHash: clean(row.sqhash),
          ResFileHash: tiers(row).hrHash,
          Duration: Number(row.duration) || 0,
          Image: clean(obj(row.trans_param).union_cover),
          MvHash: clean(row.mvhash)
        }
      ]
    })
  return decode({ data: { lists } })
}
