import type { Entity } from './model'

const scales: Record<string, number> = { 万: 1e4, 萬: 1e4, 亿: 1e8, 億: 1e8, k: 1e3, m: 1e6, b: 1e9 }
export function playCount(raw: unknown): number | undefined {
  if (typeof raw === 'number') return Number.isSafeInteger(raw) && raw >= 0 ? raw : undefined
  if (typeof raw !== 'string' || raw.length > 50) return
  const match = raw
    .trim()
    .match(
      /^((?:\d{1,3}(?:[,，]\d{3})+|\d+)(?:\.\d+)?)\s*([万萬亿億kmb])?\s*(?:次播放|次收听|plays?|views?)?$/i
    )
  if (!match) return
  const n = Number(match[1].replace(/[,，]/g, '')) * (match[2] ? scales[match[2].toLowerCase()] : 1)
  return playCount(match[2] ? Math.round(n) : n)
}

const names = [
  'playCount',
  'plays',
  'playcount',
  'PlayCount',
  'play_cnt',
  'playCnt',
  'playcnt',
  'play_count',
  'playnum',
  'playNum',
  'play_num',
  'play_times',
  'total_play_count',
  'listenCount',
  'listennum',
  'listenNum',
  'listen_num',
  'listencnt',
  'view_count',
  'viewCount',
  'views',
  'fmplaycnt',
  'read_num',
  'view_count_formatted',
  'playTimes',
  'playTimesCount',
  'PlayCnt',
  'PlayNum',
  'ListenCount',
  'listen_count',
  'listenTimes',
  'listen_times',
  'totalPlayCount',
  'totalPlayNum',
  'total_play_num',
  'playVolume',
  'play_volume',
  'auditionCount',
  'audition_count',
  'play_count_str'
]
function nested(value: unknown, key: string) {
  return value && typeof value === 'object' ? Reflect.get(value, key) : undefined
}
// Search and metadata endpoints sometimes expose both a period counter and
// the lifetime total. Only apply these preferences to the corresponding entity.
export function entityPlays(source: string, kind: Entity['kind'], row: Record<string, unknown>) {
  // Station lists often contain an empty period counter in front of the
  // lifetime total. Never substitute subscribers, episode counts or duration.
  if (kind === 'radio') {
    for (const value of [
      row.totalPlayCount,
      row.total_play_count,
      row.totalPlayNum,
      row.total_play_num,
      row.totalListenCount,
      row.total_listen_count,
      row.playCountAll,
      source === 'NC' ? row.playTimeCount : undefined,
      source === 'XM' ? row.albumPlayCount : undefined,
      source === 'XM' ? row.play : undefined,
      source === 'ME' ? row.view_count : undefined
    ]) {
      const count = playCount(value)
      if (count) return count
    }
    return standardPlays(row, true) ?? (playCount(row.playCountStr) || undefined)
  }
  let preferred: unknown
  if (kind === 'playlist') {
    switch (source) {
      case 'KG':
        // /v1/search/special has both fields. /v3/special/info calls the total playcount.
        preferred = playCount(row.total_play_count) ?? row.playcount
        break
      case 'QQ':
        preferred = row.listennum
        break
      case 'KW':
        preferred = row.playnum
        break
      case 'MG':
        preferred = nested(row.opNumItem, 'playNum')
        break
      case 'BI':
        preferred = nested(row.statistic, 'play')
        break
      case 'QS': {
        const playlist = nested(row.entity, 'playlist') ?? row.playlist ?? row
        preferred = nested(nested(playlist, 'stats'), 'count_visible')
        break
      }
    }
  }
  if (source === 'ME' && kind === 'playlist') preferred = row.view_count
  // KG's album search and v3 detail supply zero placeholders even on older
  // catalogue releases. Prefer a positive total and omit an unknown count.
  if (kind === 'album') {
    // QQ's singer directory mixes missing listen_count=0 with real totals.
    // A missing value on one endpoint must not mask a positive album counter.
    const primary = source === 'KG' ? row.play_count : source === 'QQ' ? row.listen_count : undefined
    for (const value of [primary, row.totalPlayCount, row.total_play_count, row.totalPlayNum,
      row.albumPlayCount, row.album_play_count, row.listen_count, row.listenCount, row.play_count, row.play_times]) {
      const count = playCount(value)
      if (count) return count
    }
    const positive = standardPlays(row, true) || playCount(row.playCountStr)
    return source === 'KG' || source === 'QQ' ? positive || undefined : positive ?? providerPlays(row)
  }
  const count = playCount(preferred)
  if (count != null) return count
  return standardPlays(row, true) ?? providerPlays(row)
}

export function kugouVideoPlays(row: Record<string, unknown>) {
  return playCount(row.history_heat) ?? playCount(row.historyheat) ?? playCount(row.HistoryHeat)
}

const nestedCounts = [
  ['opNumItem', 'playNum'],
  ['statistics', 'play_count'],
  ['statistics', 'playCount'],
  ['stats', 'play_count'],
  ['stats', 'count_play'],
  ['stat', 'play_count'],
  ['statistic', 'play']
] as const
function standardPlays(row: Record<string, unknown>, positiveOnly = false) {
  for (const key of names) {
    const n = playCount(row[key])
    if (n !== undefined && (!positiveOnly || n > 0)) return n
  }
  for (const [group, key] of nestedCounts) {
    const n = playCount(nested(row[group], key))
    if (n !== undefined && (!positiveOnly || n > 0)) return n
  }
}
export function providerPlays(row: Record<string, unknown>, video = false) {
  const n = standardPlays(row)
  if (n !== undefined || !video) return n
  return (
    playCount(row.mvPlayCnt) ??
    playCount(nested(row.stat, 'view')) ??
    kugouVideoPlays(row) ??
    playCount(row.play)
  )
}
// NetEase's djradio/v2/get can send a placeholder 0 even when both the
// search and toplist endpoints report a positive playCount for this station.
export function detailPlays(item: Pick<Entity, 'source' | 'kind'>, detail?: number, card?: number) {
  if ((item.source ?? 'NC') === 'NC' && item.kind === 'radio' && detail === 0 && card != null && card > 0)
    return card
  if (item.kind === 'album' && (item.source === 'KG' || item.source === 'QQ')) return detail || card || undefined
  return detail ?? card
}

const compact = ['zh-CN', 'en-US'].map(
  (locale) => new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 })
)
export function localizedCount(n: number, en: boolean) {
  return n < (en ? 1000 : 10000) ? n.toLocaleString(en ? 'en-US' : 'zh-CN') : compact[Number(en)].format(n)
}
