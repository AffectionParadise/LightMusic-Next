import { resolverReady, resolverFailed } from './resolverBackoff'
import { createDecipheriv, createHmac } from 'node:crypto'
import { clearTimeout, setTimeout } from 'node:timers'
import type { Local } from '../../shared/model'
import { netEaseLevel, type MediaQuality } from '../../shared/quality'
import {
  deniesDownload,
  explicitDownload,
  hasPlaybackBlock,
  onFlag,
  playbackRestricted
} from '../../shared/access'
import { checkAccess, mediaHost, validatedUrl, type Purpose } from '../media/mediaSources'
import { json, obj, responseBytes, mediaItem, mediaRows } from '../media/remote'

// 可选服务只接收公开录音 ID 或哈希，禁止发送搜索词、账号 Cookie、本地文件名、凭据或播放区间。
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
  // 两项服务均出现过对象和数组响应，存在多个版本时不得改选其他录音。
  const item = mediaItem(r.data, id)
  if (!item) return
  // 条目缺少限制字段时仍保留外层响应的限制。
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
  // 由服务从当前连接取得网络地址。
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
// 仅适用于本次解析响应及返回的文件，搜索命中项不适用。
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
    !Number.isFinite(t.duration) ||
    t.duration <= 0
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

type ResolverInfo = Record<string, unknown> | undefined
type Reader = { host: string; run: (signal: AbortSignal) => Promise<ResolverInfo> }

// 普通查询依次执行。切换探测比单个解析超时更短，在同一时限内错开启动请求，防止首个慢响应阻塞后续请求或被提前丢弃。
async function* resolverResults(jobs: Reader[], signal: AbortSignal, timeout: number) {
  const stop = new AbortController()
  const budget = AbortSignal.any([signal, stop.signal, AbortSignal.timeout(timeout)])
  const pending = new Map<number, Promise<{ index: number; info: ResolverInfo }>>()
  let next = 0
  function start() {
    const index = next++
    const attempt = AbortSignal.any([budget, AbortSignal.timeout(2000)])
    const { host, run } = jobs[index]
    pending.set(
      index,
      run(attempt)
        .catch((error) => {
          // 短时切换探测、已有成功结果或主动取消均可提前结束共享等待，不能据此判定主机故障。
          if (!budget.aborted) resolverFailed(host, error)
          return undefined
        })
        .then((info) => ({ index, info }))
    )
  }
  try {
    while (pending.size || next < jobs.length) {
      signal.throwIfAborted()
      if (budget.aborted) return
      if (!pending.size) start()
      const replies = Promise.race(pending.values())
      let timer: ReturnType<typeof setTimeout> | undefined
      const result = timeout < 2000 && next < jobs.length
        ? await Promise.race([replies, new Promise<undefined>((resolve) => {
            timer = setTimeout(() => resolve(undefined), timeout / jobs.length)
          })])
        : await replies
      clearTimeout(timer)
      signal.throwIfAborted()
      if (budget.aborted) return
      if (!result) {
        start()
        continue
      }
      pending.delete(result.index)
      yield result.info
    }
  } finally {
    stop.abort()
  }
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
  if (
    !meta ||
    t.video ||
    t.path ||
    t.suggestion ||
    meta.suggestion ||
    t.programId ||
    meta.programId ||
    playbackRestricted(t)
  )
    return
  const fileId = netEaseFileId(t)
  // 旧酷狗解析器已要求 API 密钥，哈希仅发给来源自己的跟踪服务，匿名播放也一样。
  if (t.source !== 'NC' && t.source !== 'QQ') return
  if (purpose === 'download' && (t.noDownload || !(t.duration > 0) || (t.source === 'NC' && !fileId)))
    return
  const id = String(meta.id || '')
  const level = netEaseLevel(quality)
  const jobs: Reader[] = []
  if (t.source === 'NC' && /^\d{1,22}$/.test(id)) {
    for (const host of ['dm.jfjt.cc', 'ncm.kangqiovo.com'] as const)
      jobs.push({ host, run: (s) => songV1(host, id, level, s) })
    jobs.push({ host: 'music.znnu.com', run: (s) => znnu(id, level, s) })
  }
  if (t.source === 'QQ' && /^[a-zA-Z0-9]{1,64}$/.test(id))
    jobs.push({ host: 'api.vkeys.cn', run: (s) => vkeys(id, quality, s, report) })
  const available = jobs.filter(({ host }) => resolverReady(host))
  for await (const info of resolverResults(available, signal, timeout)) {
    let url: string
    delete report.netEaseFileId
    try {
      signal.throwIfAborted()
      if (!info?.url || info.freeTrialInfo || info.trialInfo || Number(info.fee) || Number(info.is_pay))
        continue
      if ([info.canPlay, info.playable].some((v) => v === false || v === 'false' || v === 0 || v === '0'))
        continue
      if (t.source === 'NC' && info.id != null && String(info.id) !== id) continue
      if (fileId) {
        const length = Number(info.duration ?? info.time)
        const seconds = length > t.duration * 100 ? length / 1000 : length
        const full = Number.isFinite(seconds) && seconds > 0 && Math.abs(seconds - t.duration) <= 3
        const exact = full && String(info.id) === id
        if (!exact) continue
        if (permitsFile(info)) report.netEaseFileId = fileId
        if (purpose === 'download' && !report.netEaseFileId) continue
      }
      if (t.source === 'QQ' && [info.mid, info.songmid].some((v) => v != null && v !== id)) continue
      if (t.source === 'QQ' && (Number(info.quality) === 0 || (info.mid == null && info.songmid !== id)))
        continue
      if (purpose === 'download' && !fileId && !explicitDownload(info)) continue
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
