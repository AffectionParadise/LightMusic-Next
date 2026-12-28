import { body, field, json, obj, rowsOf, responseBytes } from './remote'
import { listener } from '../integrations/sourceAccount'
import { qqKey, qqNumber, verifyTrack, RecordingMismatch } from '../catalogue/qqTracks'
import { kgCatalogue } from '../catalogue/kgCatalogue'
import type { MediaQuality } from '../../shared/quality'
import { explicitDownload } from '../../shared/access'
import { checkAudioAccess, hasTrialMarker, NotAvailable, type Purpose } from './mediaPolicy'

// Android 跟踪服务按录音原始哈希选择请求的版本。
export async function kgTracker(
  hash: string,
  quality: MediaQuality,
  signal: AbortSignal,
  release?: { mix: string; album: string },
  behavior: 'play' | 'download' = 'play'
) {
  const tier =
    typeof quality === 'string'
      ? { hires: 'high', atmosphere: 'viper_atmos', master: 'viper_clear' }[quality]
      : quality >= 999000
        ? 'flac'
        : quality >= 192000
          ? '320'
          : '128'
  return kgCatalogue(
    '/v5/url',
    signal,
    {
      album_audio_id: release?.mix || '0',
      area_code: '1',
      hash,
      vipType: '0',
      vipToken: '0',
      behavior,
      pid: '2',
      cmd: '26',
      version: '11709',
      pidversion: '3001',
      IsFreePart: '0',
      album_id: release?.album || '0',
      ssa_flag: 'is_fromtrack',
      page_id: '151369488',
      quality: tier,
      ppage_id: '463467626,350369493,788954147',
      cdnBackup: '1',
      kcard: '0',
      module: 'collection'
    },
    undefined,
    'trackercdn.kugou.com'
  )
}

function qqNumericUser() {
  const id = listener('QQ')?.user.id
  return id && /^[1-9]\d+$/.test(id) ? id : '0'
}

async function qqMedia(payload: Record<string, unknown>, signal: AbortSignal, key = 'req') {
  const viewer = listener('QQ')
  const url = 'https://u.y.qq.com/cgi-bin/musicu.fcg'
  const r = obj(json(viewer
    ? (await responseBytes(await viewer.client.fetch(url, {
        signal, method:'POST',headers:{'Content-Type':'application/json',Referer:'https://y.qq.com/'},
        body: JSON.stringify({ ...payload, comm: { ...obj(payload.comm), uin:qqNumericUser() } })
      }))).toString('utf8')
    : await body(url, signal, payload)))
  const part = obj(r[key])
  if (Number(r.code) || Number(part.code)) throw Error('schema ' + (r.code || part.code))
  return obj(part.data)
}

export async function qqVideo(id: string, signal: AbortSignal) {
  return qqMedia(
    {
      getMvUrl: {
        module: 'gosrf.Stream.MvUrlProxy',
        method: 'GetMvUrls',
        param: { vids: [id], request_typet: 10001 }
      }
    },
    signal,
    'getMvUrl'
  )
}
export async function qqMediaId(mid: string, signal: AbortSignal, known?: unknown) {
  const data = await qqMedia(
    {
      comm: { ct: '19', cv: '1859', uin: '0' },
      req: {
        module: 'music.pf_song_detail_svr',
        method: 'get_song_detail_yqq',
        param: { song_type: 0, ...qqKey(mid) }
      }
    },
    signal
  )
  const track = verifyTrack(obj(data.track_info), mid, known)
  if (track.mid !== mid && !(qqNumber(track.id) && qqNumber(track.id) === qqNumber(known ?? mid)))
    throw new RecordingMismatch()
  const id = String(field(data, 'track_info', 'file', 'media_mid') || '')
  return /^[a-zA-Z0-9]{1,64}$/.test(id) ? id : ''
}

export function qqFile(mid: string, quality: MediaQuality) {
  if (!/^[a-zA-Z0-9]{1,64}$/.test(mid)) return ''
  const prefix =
    typeof quality === 'string'
      ? { hires: 'RS01', atmosphere: 'Q000', master: 'AI00' }[quality]
      : quality >= 999000
        ? 'F000'
        : quality >= 192000
          ? 'M800'
          : 'M500'
  return prefix + mid + (prefix.startsWith('M') ? '.mp3' : '.flac')
}
export async function qqVkey(id: string, name: string, signal: AbortSignal, purpose: Purpose = 'play') {
  const param = {
    ...(name ? { filename: [name] } : {}),
    guid: '0',
    songmid: [id],
    songtype: [0],
    uin: qqNumericUser(),
    loginflag: listener('QQ') ? 1 : 0,
    platform: '20'
  }
  const request = (module: string, method: string) =>
    qqMedia({ req: { module, method, param }, comm: { ct: '26', cv: '2010101', v: '2010101' } }, signal)
  const guest = !listener('QQ') && /^(F000|RS01)[a-z0-9]+\.flac$/i.test(name)
  const first = await request('vkey.GetVkeyServer', 'CgiGetVkey').catch((error) => {
    signal.throwIfAborted()
    if (!guest || !(error instanceof Error) || !/^HTTP (500|502|503|504)$/.test(error.message))
      throw error
  })
  signal.throwIfAborted()
  function checkGuest(data: Record<string, unknown>, item: Record<string, unknown>) {
    checkAudioAccess(purpose, data, item)
    for (const row of [data, item])
      if ([row.is_trial, row.is_pay, row.needLogin, row.loginRequired, row.playAuth].some(hasTrialMarker))
        throw new NotAvailable()
  }
  // 新版 RPC 只补同一个无损文件的空地址或网关错误，明确拒绝和设备限制由调用方照常处理。
  if (first) {
    if (!guest) return first
    const items = rowsOf(first.midurlinfo)
    const item = items[0]
    if (items.length === 1) checkGuest(first, item)
    if (
      items.length !== 1 ||
      item.songmid !== id ||
      item.purl ||
      !(item.result === 0 || item.result === '0') ||
      (item.filename && item.filename !== name) ||
      hasTrialMarker(item.errtype) ||
      (purpose === 'download' && !explicitDownload(item))
    )
      return first
  }
  if (listener('QQ')) throw Error('changed')
  const other = await request('music.vkey.GetVkey', 'UrlGetVkey').catch((error) => {
    signal.throwIfAborted()
    if (first && error instanceof Error && /^HTTP (500|502|503|504)$/.test(error.message)) return first
    throw error
  })
  signal.throwIfAborted()
  if (listener('QQ')) throw Error('changed')
  const items = rowsOf(other.midurlinfo)
  const item = items[0]
  if (items.length !== 1 || item.songmid !== id || (item.filename && item.filename !== name))
    throw new NotAvailable()
  checkGuest(other, item)
  return other
}

// 已保存曲目可能只有稳定录音 ID 或失效链接。
export async function radioTrack(id: string, signal: AbortSignal) {
  const { load } = await import('cheerio')
  const $ = load(await body('https://www.chatcyf.com/radio/', signal))
  const player = $('#aplayer1'),
    musicset = player.attr('data-songs'),
    nonce = player.attr('data-_nonce')
  if (!musicset || !nonce) return
  const params = new URLSearchParams({ action: 'hermit', musicset, _nonce: nonce })
  const catalog = json(await body('https://www.chatcyf.com/wp-admin/admin-ajax.php?' + params, signal))
  return rowsOf(field(catalog, 'msg', 'songs')).find((t) => String(t.id) === id)
}
