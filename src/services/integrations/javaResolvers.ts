import { resolverReady, resolverFailed } from './resolverBackoff'
import { createDecipheriv, createHmac } from 'node:crypto'
import type { Local } from '../../shared/model'
import { netEaseLevel, qualityTiming, type MediaQuality } from '../../shared/quality'
import { explicitDownload, playbackRestricted } from '../../shared/access'
import { checkAccess, mediaHost, validatedUrl, type Purpose } from '../media/mediaSources'
import { json, obj, responseBytes, mediaItem, mediaRows } from '../media/remote'
import { blockedAudio, matchesQQ, qqMids, vkeysLevel } from './guestAudio'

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
  const referer = 'https://' + host + '/'
  const args = { url: id, level, type: 'json' }
  const post = (form: boolean) =>
    read(referer + 'Song_V1', signal, {
      method: 'POST',
      headers: {
        'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json',
        Referer: referer
      },
      body: form ? new URLSearchParams(args) : JSON.stringify(args)
    })
  const r = await post(false).catch((error) => {
    signal.throwIfAborted()
    // 仅在明确不支持 JSON 时改用表单，沿用本次超时预算，不重试权限拒绝或限流。
    if (host === 'dm.jfjt.cc' && error instanceof Error && error.message === 'HTTP 415') return post(true)
    throw error
  })
  if (Number(r.status) !== 200 || blockedAudio(r)) return
  // 两项服务均出现过对象和数组响应，存在多个版本时不得改选其他录音。
  const item = mediaItem(r.data, id)
  if (!item) return
  return { ...item, canDownload: explicitDownload(r, item) }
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
const vkeysV3 = 'api.vkeys.cn/music/tencent/song/link'
async function vkeys(
  id: string,
  quality: MediaQuality,
  signal: AbortSignal,
  report: JavaResolverReport,
  seconds: number
) {
  const r = await read(
    'https://' + vkeysV3 + '?mid=' + id + '&quality=' + vkeysLevel(quality),
    signal
  )
  const code = Number(r.code)
  // 状态码表以 0 表示成功，播放链接示例为 200。两者都必须核实录音，不能只凭 HTTP 状态取地址。
  if (r.code === 0 || r.code === '0' || r.code === 200 || r.code === '200') {
    const item = mediaRows(r.data).find((row) => qqMids(row).includes(id))
    if (!item || !matchesQQ(id, r, item, seconds)) return
    if (item.type != null && ![0, 1].includes(Number(item.type))) return
    if (code === 200 && (item.pay == null || item.interval == null || !(seconds > 0))) return
    return { ...item, canDownload: explicitDownload(r, item) }
  }
  // 服务端系统异常也会包在 HTTP 200 中。只暂停此接口，单曲没有指定音质时继续走平台。
  if ([1, 2, 4, 110000, 500, 502, 503, 504].includes(code))
    resolverFailed(vkeysV3, Error(code === 4 ? 'HTTP 429' : 'HTTP 503'))
  if (Number.isSafeInteger(code)) report.vkeysCode = code
}

type ResolverInfo = Record<string, unknown> | undefined
type Reader = { host: string; route?: string; run: (signal: AbortSignal) => Promise<ResolverInfo> }

// 普通查询依次执行。短时切换和高档比较错开启动请求，最多同时等待两条线路。
async function* resolverResults(jobs: Reader[], signal: AbortSignal, timeout: number) {
  const stop = new AbortController()
  const budget = AbortSignal.any([signal, stop.signal])
  const compare = timeout >= qualityTiming.lookup
  let remaining = timeout
  const pending = new Map<number, Promise<{ index: number; info: ResolverInfo }>>()
  let next = 0
  function start() {
    const index = next++
    const attempt = AbortSignal.any([budget, AbortSignal.timeout(compare ? qualityTiming.request : 2000)])
    const { host, route, run } = jobs[index]
    pending.set(
      index,
      run(attempt)
        .catch((error) => {
          // 短时切换探测、已有成功结果或主动取消均可提前结束共享等待，不能据此判定主机故障。
          if (!budget.aborted) resolverFailed(host, error, route)
          return undefined
        })
        .then((info) => ({ index, info }))
    )
  }
  try {
    while (pending.size || next < jobs.length) {
      signal.throwIfAborted()
      if (budget.aborted || remaining <= 0) return
      // 交给调用方打开文件、核验原站的时间不消耗解析额度。外层取消信号始终有效。
      const started = Date.now()
      const expiry = setTimeout(() => stop.abort(), remaining)
      if (!pending.size) start()
      const replies = Promise.race(pending.values())
      let timer: ReturnType<typeof setTimeout> | undefined
      const result = (timeout < 2000 || compare) && pending.size < 2 && next < jobs.length
        ? await Promise.race([replies, new Promise<undefined>((resolve) => {
            timer = setTimeout(() => resolve(undefined), Math.min(400, timeout / jobs.length))
          })])
        : await replies
      clearTimeout(timer)
      clearTimeout(expiry)
      remaining -= Date.now() - started
      signal.throwIfAborted()
      if (budget.aborted) return
      if (!result) {
        start()
        continue
      }
      pending.delete(result.index)
      // 首条线路很快返回低档后，调用方可能长时间等待原站。让下一条线路在这段时间内并行解析。
      // 快速命中时生成器会立即关闭，取消尚未发出的请求。
      const nextLine = compare && result.info?.url && !pending.size && next < jobs.length
        ? setTimeout(() => { if (!budget.aborted) start() }, 400)
        : undefined
      try {
        yield result.info
      } finally {
        clearTimeout(nextLine)
      }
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
  if (t.source === 'QQ' && /^[a-zA-Z0-9]{1,64}$/.test(id) && resolverReady(vkeysV3))
    jobs.push({ host: 'api.vkeys.cn', route: vkeysV3, run: (s) => vkeys(id, quality, s, report, t.duration) })
  const available = jobs.filter(({ host }) => resolverReady(host))
  for await (const info of resolverResults(available, signal, timeout)) {
    let url: string
    delete report.netEaseFileId
    try {
      signal.throwIfAborted()
      if (!info?.url || blockedAudio(info)) continue
      if (t.source === 'NC' && info.id != null && String(info.id) !== id) continue
      if (fileId) {
        const length = Number(info.duration ?? info.time)
        const seconds = length > t.duration * 100 ? length / 1000 : length
        const full = Number.isFinite(seconds) && seconds > 0 && Math.abs(seconds - t.duration) <= 3
        const exact = full && String(info.id) === id
        if (!exact) continue
        // ID 和整曲时长只证明录音匹配，必须另有下载许可才能将缓存交给保存任务。
        if (explicitDownload(info)) report.netEaseFileId = fileId
        if (purpose === 'download' && !report.netEaseFileId) continue
      }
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
