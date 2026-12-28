import { kgCatalogue, kgClient } from '../../catalogue/kgCatalogue'
import { obj, rowsOf } from '../../media/remote'
import { deniesDownload, hasPlaybackBlock, offFlag } from '../../../shared/access'
import { fileHash, numeric } from './records'
import type { Purpose } from '../../media/mediaPolicy'
import { hasTrialMarker } from '../../media/mediaPolicy'

// 分档清单只能定位录音，真正的地址和播放、下载资格仍由跟踪接口分别确认。
async function releaseTiers(
  mix: string,
  album: string,
  hash: string,
  signal: AbortSignal,
  behavior: Purpose
) {
  const { appid, clientver } = kgClient()
  const data = await kgCatalogue(
    '/v2/get_res_privilege/lite',
    signal,
    {},
    {
      appid,
      area_code: 1,
      behavior,
      clientver,
      need_hash_offset: 1,
      relate: 1,
      support_verify: 1,
      resource: [{ type: 'audio', page_id: 0, hash: hash.toLowerCase(), album_id: album }],
      qualities: ['128', '320', 'flac', 'high']
    },
    'media.store.kugou.com'
  )
  const rows = rowsOf(data.list)
  const row = rows[0]
  if (
    rows.length !== 1 ||
    !mix ||
    !album ||
    !hash ||
    numeric(row.album_audio_id) !== mix ||
    numeric(row.album_id) !== album ||
    fileHash(row.hash).toLowerCase() !== hash.toLowerCase() ||
    Number(row._errno) !== 0 ||
    Number(row.is_publish) !== 1 ||
    ![0, 1].includes(Number(row.status))
  )
    return
  return [row, ...rowsOf(row.relate_goods)].filter(
    (item) =>
      numeric(item.album_id) === album &&
      numeric(item.album_audio_id) === mix &&
      fileHash(item.hash) &&
      Number(item._errno) === 0 &&
      Number(item.is_publish) === 1 &&
      Number(item.status) === 1 &&
      offFlag(item.pay_type) &&
      Number(obj(item.info).filesize) > 0 &&
      (behavior !== 'download' || !deniesDownload(item)) &&
      !hasPlaybackBlock(item) &&
      ![item.trial_url, item.trialInfo, item.freeTrialInfo, item.needLogin, item.loginRequired].some(
        hasTrialMarker
      )
  )
}

export async function losslessTier(
  release: { mix: string; album: string },
  hash: string,
  seconds: number,
  hires: boolean,
  purpose: Purpose,
  signal: AbortSignal
) {
  const tiers = await releaseTiers(release.mix, release.album, hash, signal, purpose)
  if (!tiers || !(seconds > 0)) return
  for (const level of hires ? [6, 5] : [5]) {
    const versions = new Map<string, { hash: string; bytes: number; quality: 'hires' | 999000 }>()
    for (const item of tiers) {
      const info = obj(item.info)
      if (
        Number(item.level) !== level ||
        item.quality !== (level === 6 ? 'high' : 'flac') ||
        !offFlag(item.privilege) ||
        !offFlag(item.fail_process) ||
        String(info.extname).toLowerCase() !== 'flac' ||
        !(Math.abs(Number(info.duration) / 1000 - seconds) <= 2)
      )
        continue
      const version = fileHash(item.hash).toLowerCase()
      const bytes = Number(info.filesize)
      if (!Number.isSafeInteger(bytes) || bytes <= 42) continue
      versions.set(version + ':' + bytes, { hash: version, bytes, quality: level === 6 ? 'hires' : 999000 })
    }
    if (versions.size === 1) return versions.values().next().value
  }
}

export async function downloadTiers(mix: string, album: string, hash: string, signal: AbortSignal) {
  const tiers = await releaseTiers(mix, album, hash, signal, 'download')
  if (!tiers) return
  const levels = new Map([
    [2, '128 kbps'],
    [4, '320 kbps'],
    [5, 'FLAC'],
    [6, 'Hi-Res']
  ])
  const found = new Set<string>()
  for (const item of tiers) {
    const name = levels.get(Number(item.level))
    if (name) found.add(name)
  }
  return [...found]
}
