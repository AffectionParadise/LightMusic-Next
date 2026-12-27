import type { AccountClient, FeedResult, Self } from '../../integrations/sourceAccount'
import { musicRpc } from '../../integrations/qqAccount'
import { obj, rowsOf } from '../../media/remote'
import { qqNumber } from '../../catalogue/qqTracks'

type Songs = (rows: unknown) => FeedResult

// Folia 0.8.6 uses qq-music-api v3.3.9. Keep radio 99, Radar and dirid
// 202 distinct, including when one of the three has no results.
const ai = 'music.srfDissInfo.aiHistory'

function day(value: unknown) {
  const { year, month, day } = obj(value)
  if (![year, month, day].every(Number.isSafeInteger)) return
  const stamp = [year, month, day].map((v, i) => String(v).padStart(i ? 2 : 4, '0')).join('-')
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(stamp)) return
  const date = new Date(stamp + 'T00:00:00Z')
  if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === stamp) return stamp
}

export async function qqDaily(client: AccountClient, tracks: Songs, index?: number, date?: string): Promise<FeedResult> {
  if (index === undefined) {
    const data = await musicRpc(client, 'music.srfDissInfo.aiDissInfo', 'uniform_get_Dissinfo',
      { dirid: 202, optype: 3, tag: 1, userinfo: 0, pic_dpi: 300 })
    return tracks(data.songlist === null ? [] : data.songlist)
  }
  const request = (spec: Record<string, unknown>) =>
    musicRpc(client, ai, 'get_aiHistoryinfo', { tid: 0, dirid: 202, spec })
  const { items } = await request({})
  if (!Array.isArray(items) || items.length > 366) throw Error('invalid')
  const dates = Array.from(new Set(items.map(day).filter((d): d is string => !!d)))
  if (!dates.length && !index && !date && !items.length) return tracks([])
  const group = date || dates[index]
  if (!group || !dates.includes(group)) throw Error('changed')
  const [year, month, d] = group.split('-').map(Number)
  const result = await request({ year, month, day: d, bSet: true, optime: 0 })
  return { ...tracks(result.songlist === null ? [] : result.songlist), group,
    variants: dates.map(id => ({ id, name: id })), selectedVariant: date, more: !date && index + 1 < dates.length }
}

export async function qqRadio(client: AccountClient, tracks: Songs, variant?: string): Promise<FeedResult> {
  const modes = new Map<string, string>()
  try {
    const config = await musicRpc(client, 'music.startup.RadioConfig', 'GetRadioSceneConfigs', {})
    for (const list of [config.TopConfigList, config.ConfigList, config.RecConfigList]) {
      for (const entry of rowsOf(list).slice(0, 256)) {
        const id = obj(entry.Ext).pool_id
        const name = typeof entry.Name === 'string' && entry.Name.trim().slice(0, 80)
        if (name && typeof id === 'string' && /^[1-9]\d{0,9}$/.test(id) && !modes.has(id)) modes.set(id, name)
      }
    }
  } catch (error) {
    if (client.signal.aborted || (error instanceof Error && error.message === 'expired')) throw error
  }
  const selectedVariant = variant && modes.has(variant) ? variant : undefined
  const data = await musicRpc(client, 'music.radioProxy.MbTrackRadioSvr', 'get_radio_track',
    selectedVariant ? { id: 99, num: 5, ext: { scene_id: selectedVariant } } : { id: 99, firstplay: 1, num: 15 })
  return { ...tracks(data.tracks === null ? [] : data.tracks ?? data.songlist ?? data.vecTrack),
    variants: Array.from(modes, ([id, name]) => ({ id, name })), selectedVariant }
}

export async function qqRank(client: AccountClient, tracks: Songs, year: boolean): Promise<FeedResult> {
  const { rank } = await musicRpc(client, 'music.individuation.ListenReportSvr', 'GetRank',
    { type: year ? 4 : 2, uin: '', version: 'v2', token: '' })
  if (rank === null) return tracks([])
  if (!Array.isArray(rank) || rank.length > 500) throw Error('invalid')
  const plays = new Map<string, number>()
  const rows = rowsOf(rank).flatMap(({ track, listenCnt }) => {
    if (typeof listenCnt !== 'number' || !Number.isSafeInteger(listenCnt) || listenCnt < 0) return []
    const row = obj(track)
    const id = row.mid || row.songmid || row.id || row.songid
    if (!id) return []
    plays.set(String(id), listenCnt)
    return [row]
  })
  const result = tracks(rows)
  return { ...result, missing: rank.length - result.items.length, plays }
}

export async function qqCloud(client: AccountClient, user: Self, page: number, tracks: Songs) {
  const uin = qqNumber(user.id)
  if (!uin) throw Error('unavailable')
  const size = 100
  const data = await musicRpc(client, 'music.WeiyunMusic.WeiyunMusicRead', 'GetMatchAudio',
    { uin, file_id: '', page_no: page, page_size: size })
  const list = data.info_list === null ? [] : data.info_list
  if (!Array.isArray(list) || list.length > size) throw Error('invalid')
  const result = tracks(rowsOf(list).flatMap(entry => {
    const song = obj(entry.song_info)
    return Number(entry.matched) !== 2 && typeof song.mid === 'string' && song.mid.trim() ? [song] : []
  }))
  return { ...result, missing: list.length - result.items.length,
    more: !!list.length && (data.has_more === 1 || page * size < Number(data.total)) }
}
