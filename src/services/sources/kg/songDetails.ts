import { numeric, audioDetails, fileHash } from './records'
import { get, asRows, tiles, resultCount, type Results, picture } from '../../catalogue/catalogue'
import { obj, clean, rowsOf } from '../../media/remote'
import { collectionId } from '../../catalogue/kgCollections'
import { kgClient, kgCatalogue } from '../../catalogue/kgCatalogue'
import { downloadTiers } from './availability'

export async function similar(id: string, signal: AbortSignal) {
  if (numeric(id)) {
    const raw = await get('https://mobiles.kugou.com/api/v3/special/info?specialid=' + id, signal)
    const item = obj(raw.data)
    if (Number(raw.status) !== 1) throw Error('restricted')
    if (numeric(item.specialid) !== id) throw Error('schema id')
    id = clean(item.global_specialid)
  }
  if (!collectionId(id)) throw Error('id')
  const { appid, clientver, clienttime, key } = kgClient()
  const d = await kgCatalogue(
    '/pubsongs/v1/kmr_get_similar_lists',
    signal,
    {},
    {
      appid,
      clientver,
      clienttime,
      key,
      userid: 0,
      ugc: 1,
      show_list: 1,
      need_songs: 1,
      data: [{ global_collection_id: id }]
    }
  )
  const group = asRows(d.list)[0]
  const items = tiles('KG', 'playlist', group?.collection_list || [], (t) => [
    Number(t.is_publish) !== 0 &&
    collectionId(clean(t.global_collection_id)) &&
    t.global_collection_id !== id
      ? t.global_collection_id
      : '',
    t.collection_name,
    t.user_name,
    t.cover || t.flexible_cover,
    { trackCount: resultCount(t.song_count) }
  ])
  return { ...items, more: false }
}

export async function songInfo(result: Results, id: string, signal: AbortSignal) {
  const budget = AbortSignal.any([signal, AbortSignal.timeout(2800)])
  const kg: NonNullable<Results['kg']> = {}
  await Promise.all([
    kgCatalogue('/count/v1/audio/exponent', budget, { mixsongid: id, lastday: '30', srcappid: '2919' })
      .then((d) => {
        const days = new Map<string, number>()
        for (const row of rowsOf(d.lists).slice(0, 30)) {
          const seconds = Number(row.date),
            score = Number(row.exponent)
          if (
            !Number.isSafeInteger(seconds) ||
            seconds < 946684800 ||
            seconds > Date.now() / 1000 ||
            row.exponent == null ||
            !Number.isFinite(score) ||
            score < 0
          )
            continue
          const date = new Date((seconds + 8 * 3600) * 1000).toISOString().slice(0, 10)
          days.set(date, score)
        }
        kg.trend = [...days]
          .map(([date, score]) => ({ date, score }))
          .sort((a, b) => a.date.localeCompare(b.date))
      })
      .catch(() => undefined),
    kgCatalogue(
      '/ocean/v6/song/rank_data',
      budget,
      { album_audio_id: id, is_get_all: '1', srcappid: '2919' },
      { stats_keys: 'song_kg_rank_cn_style' }
    )
      .then((d) => {
        kg.charts = rowsOf(d.normal_list)
          .slice(0, 60)
          .flatMap((row) => {
            const highest = resultCount(row.highest_rank),
              times = resultCount(row.rank_times)
            const rank = numeric(row.rank_id),
              name = clean(row.rank_name).slice(0, 80)
            return numeric(row.album_audio_id) === id && rank && name && highest && times
              ? [{ id: rank, name, highest, times }]
              : []
          })
      })
      .catch(() => undefined),
    kgCatalogue('/count/v1/rank_audio/exponent', budget, { mixsongid: id, scid: '0' })
      .then((d) => {
        if (
          numeric(d.mixsongid) !== id ||
          !/^\d{4}-\d\d-\d\d$/.test(clean(d.date)) ||
          !(Number(d.exponent) >= 0 && Number.isFinite(Number(d.exponent)))
        )
          return
        kg.index = {
          date: clean(d.date),
          score: Number(d.exponent),
          rank: resultCount(d.rank),
          listeners: resultCount(d.listener_num),
          increase: resultCount(d.listener_num_incr)
        }
      })
      .catch(() => undefined),
    audioDetails([id], budget)
      .then(async (rows) => {
        const row = rows.find((t) => numeric(obj(t.base).album_audio_id) === id)
        if (!row) return
        const hash = fileHash(obj(row.audio_info).hash),
          album = numeric(obj(row.base).album_id)
        const authors = rowsOf(row.authors)
          .map((a) => numeric(obj(a.base || a).author_id))
          .filter(Boolean)
        const common = { appid: '1005', clientver: '20489', isCdn: '1' }
        await Promise.all([
          hash &&
            album &&
            downloadTiers(id, album, hash, budget)
              .then((tiers) => {
                if (tiers) kg.downloadTiers = tiers
              })
              .catch(() => undefined),
          hash &&
            kgCatalogue('/v2/author_image/audio', budget, {
              ...common,
              count: '5',
              data: JSON.stringify([{ audio_id: 0, hash, album_audio_id: id, filename: '' }]),
              publish_time: '1',
              show_authors: '1'
            })
              .then((d) => {
                const photos = rowsOf(Array.isArray(d.list) ? d.list[0] : []).flatMap((t) => {
                  if (!authors.includes(numeric(t.author_id)) || Number(t.is_publish) === 0) return []
                  const portraits = Object.values(obj(t.imgs)).flatMap((group) =>
                    rowsOf(group).map((p) => picture(p.sizable_portrait))
                  )
                  const images = new Set([picture(t.sizable_avatar || t.avatar), ...portraits])
                  return [...images].flatMap((src) => (src ? [{ src, title: clean(t.author_name) }] : []))
                })
                if (photos.length) result.photos = photos.slice(0, 8)
              })
              .catch(() => undefined),
          album &&
            kgCatalogue('/v2/album/audio', budget, {
              ...common,
              data: JSON.stringify([{ album_audio_id: Number(id), album_id: Number(album) }]),
              query: 'audioPlay'
            })
              .then((d) => {
                const cover = rowsOf(d.list).find((t) => numeric(obj(t.base).album_id) === album)
                // 视频签名地址不能作为永久封面或播放授权。
                if (fileHash(obj(cover?.dycover).h264_hash)) kg.dynamicCover = true
              })
              .catch(() => undefined)
        ])
      })
      .catch(() => undefined)
  ])
  signal.throwIfAborted()
  result.kg = kg
}
