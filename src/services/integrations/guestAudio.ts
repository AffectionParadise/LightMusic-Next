import { hasPlaybackBlock, offFlag, setFlag } from '../../shared/access'
import type { MediaQuality } from '../../shared/quality'
import { hasTrialMarker } from '../media/mediaPolicy'

type Info = Record<string, unknown>

// 只检查当前解析响应。旧曲库中的价格与试听标记不能为新请求授予权限。
export function blockedAudio(info: Info) {
  return (
    hasPlaybackBlock(info) ||
    [info.canPlay, info.playable, info.success].some(offFlag) ||
    [info.freeTrialInfo, info.trialInfo, info.trial_url, info.playAuth].some(hasTrialMarker) ||
    [
      info.fee,
      info.privilege,
      info.is_pay,
      info.isvip,
      info.ispay,
      info.pay,
      info.isPayPlay,
      info.pay_type,
      info.payType,
      info.payPlay,
      info.isPaid,
      info.preview,
      info.vipType,
      info.needLogin,
      info.loginRequired
    ].some(setFlag)
  )
}

export function vkeysLevel(quality: MediaQuality) {
  if (typeof quality === 'string') return { hires: 11, atmosphere: 13, master: 14 }[quality]
  return quality >= 999000 ? 10 : quality >= 192000 ? 8 : 4
}

// 落月 V2 的 interval 为“分秒”文本，time 是发行日期。其他解析器也可能给秒或毫秒。
export function matchesDuration(value: unknown, expected: number) {
  if (value == null) return true
  if (typeof value !== 'string' && typeof value !== 'number') return false
  const raw = String(value).trim()
  const clock = /^(\d{1,5})(?:分|:)([0-5]?\d)秒?$/.exec(raw)
  const length = clock ? Number(clock[1]) * 60 + Number(clock[2]) : Number(raw)
  if (!Number.isFinite(length) || length <= 0) return false
  const seconds = !clock && length > expected * 100 ? length / 1000 : length
  return !(expected > 0) || Math.abs(seconds - expected) <= Math.max(3, expected * 0.02)
}

export function blockedQQ(row: Info) {
  return (
    blockedAudio(row) ||
    (row.pay != null && row.pay !== '免费' && !offFlag(row.pay)) ||
    Number(row.quality) === 0 ||
    /试听|preview|trial/i.test(String(row.quality))
  )
}

export function qqMids(row: Info) {
  return [row.mid, row.songmid, row.song_mid, row.songMid, row.songMID]
}

// V3 示例使用移动分享页。该地址仅作身份核对，参数不能覆盖请求的 MID，也不用于取流。
function qqDetailMatches(value: unknown, id: string) {
  const u = typeof value === 'string' && URL.parse(value)
  if (!u || u.username || u.password || u.hash) return false
  const mids = ['songmid', 'mid', 'songMid', 'songMID', 'song_mid'].flatMap((key) =>
    u.searchParams.getAll(key)
  )
  if (mids.some((mid) => mid !== id)) return false
  if (u.origin === 'https://i.y.qq.com' && u.pathname === '/v8/playsong.html') {
    return (
      u.searchParams.getAll('songmid').length === 1 &&
      u.searchParams.getAll('type').every((type) => type === '0' || type === '1')
    )
  }
  if (u.origin !== 'https://y.qq.com') return false
  const detail =
    /^\/n\/ryqq\/songDetail\/([a-z0-9]+)\/?$/i.exec(u.pathname) ??
    /^\/n\/yqq\/song\/([a-z0-9]+)\.html$/i.exec(u.pathname)
  return detail?.[1] === id
}

// 无效 MID 也可能返回 HTTP 200。所有提供的标识都应指向同一首录音，不能仅验证其中一项。
export function matchesQQ(id: string, reply: Info, data: Info, seconds: number) {
  let found = false
  for (const row of reply === data ? [reply] : [reply, data]) {
    if (
      blockedQQ(row) ||
      !matchesDuration(row.interval, seconds) ||
      !matchesDuration(row.duration, seconds) ||
      !matchesDuration(row.timeLength, seconds) ||
      !matchesDuration(row.song_play_time, seconds)
    )
      return false
    for (const mid of qqMids(row)) {
      if (mid == null) continue
      if (mid !== id) return false
      found = true
    }
    if (row.link == null || row.link === '') continue
    if (!qqDetailMatches(row.link, id)) return false
    found = true
  }
  return found
}
