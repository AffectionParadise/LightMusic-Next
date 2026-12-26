import { videoPart } from './related'

// Report only the rendition attached to the response accepted by the active player.
export type BiliDelivery = {
  transport?: 'DASH'
  requested: number
  returned?: number
  available: number[]
  sourceSize?: [number, number]
}
const videoLevels: Record<number, number> = {
  6: 240,
  16: 360,
  32: 480,
  64: 720,
  74: 720,
  80: 1080,
  112: 1080,
  116: 1080,
  120: 2160,
  125: 2160,
  126: 2160,
  127: 4320
}
export function biliQn(limit: number) {
  return limit >= 2160 ? 120 : limit >= 1080 ? 80 : limit >= 720 ? 64 : limit >= 480 ? 32 : 16
}
export function dashHeight(qn: number) {
  return videoLevels[qn] || 0
}
// Multiple source tiers share a height. Preserve the preferred frame-rate
// tier when switching within a single authorized response.
export function dashTier(available: number[], limit: number) {
  const height = dashHeight(biliQn(limit))
  return available.filter((qn) => dashHeight(qn) === height).sort((a, b) => b - a)[0]
}
export function biliLevel(qn: number) {
  if (qn === 74) return '720p60'
  if (qn === 116) return '1080p60'
  if (qn === 112) return '1080p+'
  const level = videoLevels[qn]
  return level ? level + 'p' : 'QN ' + qn
}

export function biliQualityNote(
  info: BiliDelivery,
  limit: number,
  width: number,
  height: number,
  en: boolean
) {
  if (!width || !height) return ''
  // Use the short edge for portrait uploads. Allow a small rounding difference in the encoder.
  const actual = Math.min(width, height)
  const original = info.sourceSize && Math.min(...info.sourceSize)
  if (original && original + 4 < limit && actual + 4 >= original)
    return en ? 'Source resolution reached' : '已达片源尺寸'
  if (info.transport === 'DASH' && actual > limit + 4 && limit < 360)
    return en ? 'Lowest DASH tier' : '最低 DASH 档'
  if (actual > limit + 4 && limit < 360 && info.returned === 16)
    return en ? 'Lowest MP4 tier' : '最低 MP4 档'
  if (actual + 4 >= limit) return ''
  if (!info.transport && limit > 1080 && info.returned === 80) return en ? 'MP4 limit' : 'MP4 档位上限'
  if (info.returned && videoLevels[info.returned] < videoLevels[info.requested]) {
    if (info.available.length && !info.available.includes(info.requested))
      return en ? 'Requested tier unavailable' : '目标档位不可用'
    return en ? 'Lower tier returned' : '来源返回较低档位'
  }
  return en ? 'Below selected limit' : '实际尺寸低于上限'
}

// Display-only data. Never use a chart MA number as an AU playback identifier.
export type BiliRankEntry = {
  musicId: string
  rank: number
  title: string
  singer: string
  album: string
  heat?: number
  mv?: string
  creation?: string
}
export type BiliDetails = {
  description?: string
  tags?: string[]
  credits?: { role: number; names: string[] }[]
  bgm?: string
  subtitles?: string[]
  chapters?: { title: string; seconds: number }[]
  plays?: number
  likes?: number
  saves?: number
  replies?: number
  chart?: BiliRankEntry[]
  episodes?: { id: string; title: string; cover?: string }[]
  preview?: { images: string[]; times: number[]; columns: number; rows: number; ratio: number }
  partial?:
    | 'incomplete'
    | 'archive'
    | 'archiveFiltered'
    | 'snapshot'
    | 'seasonPreview'
    | 'excerpt'
    | 'missing'
    | 'filtered'
    | 'ranking'
    | 'recent'
    | 'unavailable'
}

export function biliVideoId(key: string) {
  const part = videoPart(key)
  if (part) return part
  const match = /^(BV[a-zA-Z0-9]{1,40}|av[1-9]\d{0,22})(?:_p([1-9]\d{0,4}))?$/.exec(key)
  if (match) return { bvid: match[1], page: Number(match[2] || 0), cid: undefined }
}

export function isBiliDetailTerm(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 80 &&
    (/^[1-9]\d{0,22}$/.test(value) || !!biliVideoId(value))
}

// Parse the resource only. Pasted URLs are never followed by the provider.
export function biliInput(value: string) {
  let raw = value.trim(),
    page = ''
  if (/^https?:\/\//i.test(raw)) {
    const url = URL.parse(raw)
    if (
      !url ||
      !['www.bilibili.com', 'm.bilibili.com', 'bilibili.com'].includes(url.hostname) ||
      url.username ||
      url.password ||
      url.port
    )
      return
    raw =
      url.pathname
        .match(/^\/(?:audio\/(au\d+)|video\/((?:BV[a-zA-Z0-9]+|av\d+)))\/?$/)
        ?.slice(1)
        .find(Boolean) || ''
    page = url.searchParams.get('p') || ''
  }
  if (/^au[1-9]\d{0,22}$/.test(raw) && !page) return { source: 'BI', id: raw.slice(2) }
  if (/^(?:BV[a-zA-Z0-9]{1,40}|av[1-9]\d{0,22})$/.test(raw) && (!page || /^[1-9]\d{0,4}$/.test(page)))
    return { source: 'BI', id: raw + (page ? '_p' + page : '') }
}
