import { ncEapi, ncWeapi } from '../../integrations/neteaseApi'
import { listener } from '../../integrations/sourceAccount'
import {
  checkAudioAccess,
  hasTrialMarker,
  mediaHost,
  NotAvailable,
  validatedUrl,
  type Purpose
} from '../../media/mediaPolicy'
import { mediaRows, obj } from '../../media/remote'

function connectionFailure(error: unknown) {
  if (!(error instanceof Error)) return false
  const code = (error.cause as { code?: string } | undefined)?.code ?? ''
  return (
    /^HTTP (500|502|503|504)$/.test(error.message) ||
    /^(ECONNRESET|ETIMEDOUT|EAI_AGAIN|UND_ERR_(CONNECT_TIMEOUT|SOCKET|HEADERS_TIMEOUT))$/.test(code)
  )
}

// 网页端只用来恢复已授权的播放档。超时预算与旧版共用，登录要求和下载拒绝均不能转到此处。
async function authorizedPlayer(id: string, signal: AbortSignal) {
  const ids = '[' + id + ']'
  const previous = await ncWeapi('song/enhance/player/url', { ids, br: 999000 }, signal).catch((error) => {
    signal.throwIfAborted()
    if (!connectionFailure(error)) throw error
  })
  signal.throwIfAborted()
  if (previous) {
    const files = mediaRows(previous.data)
    const row = files[0]
    if (
      previous.code !== 200 ||
      files.length !== 1 ||
      String(row.id) !== id ||
      row.code !== 200 ||
      row.fee !== 0 ||
      [row.needLogin, row.loginRequired, row.is_pay, row.playAuth].some(hasTrialMarker)
    )
      return previous
    checkAudioAccess('play', previous, row)
    if (row.url && !/^(mp3|m4a|aac)$/i.test(String(row.type))) return previous
  }
  if (listener('NC')) throw Error('changed')
  return ncWeapi('song/enhance/player/url/v1', { ids, level: 'lossless', encodeType: 'flac' }, signal)
}

// 只用来自同一轮详情的库存和权限。旧歌单的 SQ 图标、文件扩展名、fee=0 均不能证明该档可用。
export async function restoreLossless(id: string, duration: number, purpose: Purpose, signal: AbortSignal) {
  const probe = AbortSignal.any([signal, AbortSignal.timeout(2400)])
  const download = purpose === 'download'
  const one = (data: unknown) => {
    const rows = mediaRows(data)
    return rows.length === 1 && String(rows[0].id) === id ? rows[0] : undefined
  }
  try {
    const detail = await ncWeapi('v3/song/detail', { c: JSON.stringify([{ id }]) }, probe)
    probe.throwIfAborted()
    if (listener('NC') || detail.code !== 200) return
    const track = one(detail.songs)
    const grant = one(detail.privileges)
    if (!grant || !track) return
    checkAudioAccess(purpose, grant, track)
    const cap = download ? grant.dl : grant.pl
    if (download && (cap === 0 || cap === '0' || Number(grant.st) < 0))
      throw new NotAvailable('audio-download')
    if (grant.st !== 0 || grant.fee !== 0) return
    const size = Number(obj(track.sq).size)
    const seconds = Number(track.dt) / 1000
    const level = download ? grant.dlLevel : grant.plLevel
    if (
      !(Number(cap) >= 999000) ||
      (level != null &&
        !['lossless', 'hires', 'sky', 'jyeffect', 'jymaster', 'dolby'].includes(String(level))) ||
      !Number.isSafeInteger(size) ||
      size <= 42 ||
      !Number.isFinite(seconds) ||
      Math.abs(seconds - duration) > 3
    )
      return

    // 播放按码率复核，下载单独申请下载地址。平台仍然降档时保留原先已获权的完整版本。
    const reply = download
      ? await ncEapi('/api/song/enhance/download/url/v1', { id, level: 'lossless' }, probe)
      : await authorizedPlayer(id, probe)
    probe.throwIfAborted()
    const file = one(reply.data)
    if (listener('NC') || reply.code !== 200 || !file) return
    checkAudioAccess(purpose, reply, file)
    if (download && Number(file.code) === -110) throw new NotAvailable('audio-download')
    if (
      file.code !== 200 ||
      file.fee !== 0 ||
      [file.is_pay, file.needLogin, file.loginRequired].some(hasTrialMarker) ||
      String(file.type).toLowerCase() !== 'flac' ||
      Number(file.size) !== size ||
      (file.time != null && !(Math.abs(Number(file.time) / 1000 - duration) <= 3)) ||
      !file.url
    )
      return
    const url = validatedUrl(file.url)
    if (mediaHost('NC', new URL(url))) return { url, md5: file.md5 }
  } catch (error) {
    signal.throwIfAborted()
    // 下载接口可能在详情标注无损可用后仍要求登录，不能把播放地址当作下载许可。
    if (download && error instanceof Error && /^(restricted|HTTP (401|403|451))$/.test(error.message))
      throw new NotAvailable('audio-download')
    if (error instanceof NotAvailable && download && error.detail === 'audio-download') throw error
    // 可选复核超时或所选档位不可用时不丢弃首次获权的其他版本。
  }
}
