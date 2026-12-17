import { createDecipheriv, createHmac } from 'node:crypto'
import type { Local } from '../../shared/model'
import { netEaseLevel, type MediaQuality } from '../../shared/quality'
import {
  canVerifyPlayback,
  deniesDownload,
  explicitDownload,
  hasPlaybackBlock,
  onFlag,
  playbackRestricted
} from '../../shared/access'
import { checkAccess, mediaHost, validatedUrl, type Purpose } from '../media/mediaSources'
import { json, obj, responseBytes, mediaItem, mediaRows } from '../media/remote'

// These optional services receive a public recording ID or hash, never search
// text, account cookies, local filenames, credentials or the playback range.
async function read(url: string, signal: AbortSignal, init: RequestInit = {}) {
  const r = await fetch(url, { ...init, signal, redirect: 'error', credentials: 'omit' })
  return obj(json((await responseBytes(r)).toString('utf8')))
}
async function songV1(
  host: 'ncm.kangqiovo.com' | 'dm.jfjt.cc',
  id: string,
  level: string,
  signal: AbortSignal
) {
  const r = await read('https://' + host + '/Song_V1', signal, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Referer: 'https://' + host + '/' },
    body: JSON.stringify({ url: id, level, type: 'json' })
  })
  if (Number(r.status) !== 200) return
  // Both services have shipped object and array envelopes. Do not select
  // a different recording when a response contains several versions.
  const item = mediaItem(r.data, id)
  if (!item) return
  // Keep envelope-level restrictions even when the item itself omits them.
  if (r.trialInfo || r.freeTrialInfo || hasPlaybackBlock(r)) return
  return permitsFile(r) ? item : { ...item, noDownload: true }
}
async function znnu(id: string, level: string, signal: AbortSignal) {
  const domain = 'music.znnu.com',
    base = 'https://' + domain
  const auth = await read(base + '/api/key', signal)
  if (Number(auth.code) !== 200) return
  const { key, keyToken } = obj(auth.data)
  if (typeof key !== 'string' || typeof keyToken !== 'string' || keyToken.length > 2048) return
  const decoded = Buffer.from(key, 'base64')
  if (![16, 24, 32].includes(decoded.length)) return
  const timestamp = String(Math.floor(Date.now() / 1000))
  // Let the service obtain the network address from this connection.
  const args = new URLSearchParams({
    act: 'song',
    id,
    level,
    rawInput: 'https://music.163.com/#/song?id=' + id
  })
  const payload = Array.from(args, ([k, v]) => k + '=' + v).join('')
  const signature = createHmac('sha256', 'a09d0f3700a279584e1515354fbe08a7ee1c617f919543142fa625b82f1b5ad0')
    .update(timestamp + domain + payload)
    .digest('hex')
  args.set('timestamp', timestamp)
  args.set('domain', domain)
  args.set('signature', signature)
  const r = await read(base + '/api/song', signal, {
    method: 'POST',
    headers: { Referer: base + '/', 'X-Key-Token': keyToken, 'X-Referer': 'musicParser' },
    body: args
  })
  if (Number(r.code) !== 200) return
  const block = obj(r.data)
  const bytes = (name: string) => Buffer.from(String(block[name] || ''), 'base64')
  const algorithm = ({ 16: 'aes-128-gcm', 24: 'aes-192-gcm', 32: 'aes-256-gcm' } as const)[
    decoded.length as 16 | 24 | 32
  ]
  const aes = createDecipheriv(algorithm, decoded, bytes('iv'), { authTagLength: 16 })
  aes.setAuthTag(bytes('tag'))
  return obj(json(Buffer.concat([aes.update(bytes('ciphertext')), aes.final()]).toString('utf8')))
}
async function chksz(hash: string, quality: MediaQuality, signal: AbortSignal) {
  const size =
    typeof quality === 'string'
      ? quality === 'hires'
        ? 'hires'
        : 'master'
      : quality >= 999000
        ? 'flac'
        : quality >= 192000
          ? '320k'
          : '128k'
  const r = await read(
    'https://api.chksz.com/api/kugou_music?' + new URLSearchParams({ id: hash, size }),
    signal,
    { headers: { Referer: 'https://cp.chksz.top/' } }
  )
  if (Number(r.code) !== 200) return
  const list = mediaRows(r.data)
  const nested =
    list.find((item) => String(item.hash).toLowerCase() === hash.toLowerCase()) ??
    (list.length === 1 ? list[0] : undefined)
  return r.url ? r : nested ? { ...r, ...nested } : undefined
}
// A NetEase catalogue tier is not specific to an encoding. Java resolves the
// requested level for both uses. Only a verified full file can cross from a
// playback probe to a download. Explicit restrictions apply to both lookups.
function permitsFile(meta: Record<string, unknown>) {
  return (
    !deniesDownload(meta) &&
    [meta.canDownload, meta.can_download, meta.download, meta.allowDownload, meta.isDownload].every(
      (value) => value == null || onFlag(value)
    ) &&
    !hasPlaybackBlock(meta) &&
    !meta.trialInfo &&
    !meta.freeTrialInfo &&
    !Number(meta.is_pay) &&
    !Number(meta.payType) &&
    !Number(meta.payPlay)
  )
}

export function netEaseFileId(t: Local) {
  const m = t.remote
  if (
    t.source !== 'NC' ||
    !m ||
    t.video ||
    t.path ||
    t.noDownload ||
    t.suggestion ||
    m.suggestion ||
    t.programId ||
    m.programId ||
    playbackRestricted(t) ||
    Number(m.privilege) ||
    m.fee == null ||
    ![0, 1, 8].includes(Number(m.fee)) ||
    !Number.isFinite(t.duration) ||
    t.duration <= 0 ||
    !permitsFile(m)
  )
    return
  const id = String(m.id || '')
  if (/^[1-9]\d{0,21}$/.test(id)) return id
}

export type JavaResolverReport = { vkeysCode?: number; netEaseFileId?: string }
async function vkeys(id: string, quality: MediaQuality, signal: AbortSignal, report: JavaResolverReport) {
  const level =
    typeof quality === 'string'
      ? { hires: 11, atmosphere: 13, master: 14 }[quality]
      : quality >= 999000
        ? 10
        : quality >= 192000
          ? 8
          : 4
  const r = await read(
    'https://api.vkeys.cn/music/tencent/song/link?mid=' + id + '&quality=' + level,
    signal
  )
  const code = Number(r.code)
  if (code === 0) {
    const list = mediaRows(r.data)
    return (
      list.find((item) => (item.mid ?? item.songmid) === id) ?? (list.length === 1 ? list[0] : undefined)
    )
  }
  if (Number.isSafeInteger(code)) report.vkeysCode = code
}

export async function* javaLinks(
  t: Local,
  quality: MediaQuality,
  purpose: Purpose,
  signal: AbortSignal,
  report: JavaResolverReport = {},
  timeout = 4200
) {
  const meta = t.remote
  const fileId = netEaseFileId(t)
  const verifyNC =
    t.source === 'NC' &&
    (purpose === 'play' || !!fileId) &&
    !t.path &&
    !!meta &&
    [1, 8].includes(Number(meta.fee)) &&
    t.duration > 0 &&
    !meta.trialInfo &&
    !Number(meta.is_pay) &&
    !Number(meta.payType)
  const verifyKG =
    purpose === 'play' &&
    t.source === 'KG' &&
    !t.path &&
    !!meta?.hash &&
    Number(meta.privilege) > 0 &&
    t.duration > 0
  const verify = purpose === 'play' && t.source === 'QQ' && canVerifyPlayback(t)
  if (
    !meta ||
    t.video ||
    (!verify && (playbackRestricted(t) || Number(meta.payPlay))) ||
    meta.suggestion ||
    (Number(meta.fee) && !verifyNC) ||
    (Number(meta.privilege) && !verifyKG) ||
    Number(meta.is_trial) ||
    Number(meta.is_pay) ||
    Number(meta.payType) ||
    meta.trialInfo ||
    meta.freeTrialInfo
  )
    return
  if (purpose === 'download' && !fileId && !explicitDownload(meta)) return
  checkAccess(meta, purpose)
  const id = String(meta.id || ''),
    hash = String(meta.hash || id)
  const level = netEaseLevel(quality)
  type Reader = (signal: AbortSignal) => Promise<Record<string, unknown> | undefined>
  const jobs: Reader[] = []
  if (t.source === 'NC' && /^\d{1,22}$/.test(id))
    jobs.push(
      (s) => songV1('ncm.kangqiovo.com', id, level, s),
      (s) => songV1('dm.jfjt.cc', id, level, s),
      (s) => znnu(id, level, s)
    )
  if (t.source === 'KG' && /^[a-f0-9]{32}$/i.test(hash)) jobs.push((s) => chksz(hash, quality, s))
  if (t.source === 'QQ' && /^[a-zA-Z0-9]{1,64}$/.test(id)) jobs.push((s) => vkeys(id, quality, s, report))
  const budget = AbortSignal.any([signal, AbortSignal.timeout(timeout)])
  for (const read of jobs) {
    signal.throwIfAborted()
    if (budget.aborted) return
    let url: string
    delete report.netEaseFileId
    try {
      const info = await read(AbortSignal.any([budget, AbortSignal.timeout(2000)]))
      signal.throwIfAborted()
      if (!info?.url || info.freeTrialInfo || info.trialInfo || Number(info.fee) || Number(info.is_pay))
        continue
      if ([info.canPlay, info.playable].some((v) => v === false || v === 'false' || v === 0 || v === '0'))
        continue
      if (verifyKG && String(info.hash).toLowerCase() !== hash.toLowerCase()) continue
      if (t.source === 'NC' && info.id != null && String(info.id) !== id) continue
      if (verifyNC || verifyKG || fileId) {
        const length = Number(info.duration ?? (verifyKG ? info.timeLength : info.time))
        const seconds = length > t.duration * 100 ? length / 1000 : length
        const full = Number.isFinite(seconds) && seconds > 0 && Math.abs(seconds - t.duration) <= 3
        const exact = full && String(info.id) === id
        if ((verifyNC && !exact) || (verifyKG && !full)) continue
        if (fileId && exact && permitsFile(info)) report.netEaseFileId = fileId
        if (purpose === 'download' && fileId && !report.netEaseFileId) continue
      }
      if (t.source === 'QQ' && [info.mid, info.songmid].some((v) => v != null && v !== id)) continue
      if (verify && (Number(info.quality) === 0 || (info.mid == null && info.songmid !== id))) continue
      if (t.source === 'KG' && info.hash != null && String(info.hash).toLowerCase() !== hash.toLowerCase())
        continue
      checkAccess(info, purpose)
      url = validatedUrl(info.url)
      const u = new URL(url)
      if (!mediaHost(t.source || '', u) || u.pathname === '/' || /^\/L(?:400|500)/i.test(u.pathname))
        continue
    } catch {
      signal.throwIfAborted()
      continue
    }
    yield url
  }
}
