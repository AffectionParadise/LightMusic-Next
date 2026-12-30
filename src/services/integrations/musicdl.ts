import { resolverReady, resolverFailed } from './resolverBackoff'
import { createHash } from 'node:crypto'
import type { Local } from '../../shared/model'
import { playbackRestricted, explicitDownload } from '../../shared/access'
import { blockedAudio, blockedQQ, matchesDuration, matchesQQ, vkeysLevel } from './guestAudio'
import { netEaseLevel, qualityTiming, type MediaQuality } from '../../shared/quality'
import { checkAccess, mediaHost, validatedUrl, type Purpose } from '../media/mediaSources'
import { body, json, obj, responseBytes } from '../media/remote'

// 按 docs/guides/musicdl.md 中基于 ID 的协议分别适配 HTTP，禁止向解析器发送搜索词、文件路径、浏览器会话或媒体区间。
type Info = Record<string, unknown>
type Request = {
  url: string
  mode?: 'text' | 'redirect' | 'vkeys'
  form?: URLSearchParams
  afterMediaFailure?: boolean
}
type Recording = { source: 'NC' | 'KG' | 'KW' | 'QQ' | 'FS'; id: string; rendition?: boolean }
const vkeysV2 = 'api.vkeys.cn/v2/music/tencent'

function recording(t: Local, external: boolean, quality: MediaQuality): Recording | undefined {
  const meta = t.remote
  if (
    !meta ||
    t.video ||
    t.path ||
    playbackRestricted(t) ||
    t.suggestion ||
    meta.suggestion ||
    t.programId ||
    meta.programId
  )
    return
  const source = t.source
  if (source !== 'KG' && source !== 'FS' && !external) return
  const id = String(meta.id || '')
  if (source === 'KG') {
    const hash = String(meta.hash || id)
    const valid = (value: unknown): value is string =>
      typeof value === 'string' && /^[a-f0-9]{32}$/i.test(value) && !/^0+$/.test(value)
    if (!valid(hash)) return
    // 旧版跟踪服务不接收音质参数。只提交该录音已关联的版本哈希，并由平台重新判断本次用途。
    const choices =
      typeof quality === 'string'
        ? [meta.hrHash, meta.sqHash, meta.hqHash]
        : quality >= 999000
          ? [meta.sqHash, meta.hqHash]
          : quality >= 192000
            ? [meta.hqHash]
            : []
    const tier = choices.find(valid)
    if (
      valid(tier) &&
      tier.toLowerCase() !== hash.toLowerCase() &&
      Number.isFinite(t.duration) &&
      t.duration > 0
    )
      return { source, id: tier, rendition: true }
    return { source, id: hash }
  }
  if (source === 'FS' && /^(?:yc|fc|bz)_\d{1,22}$/.test(id)) return { source, id }
  if (source === 'QQ' && /^[A-Za-z0-9]{1,64}$/.test(id)) return { source, id }
  if ((source === 'NC' || source === 'KW') && /^[1-9]\d{0,21}$/.test(id)) return { source, id }
}

// 5sing 还在歌曲页逐首提供当前下载资格。
async function fiveSingDownload(id: string, signal: AbortSignal) {
  const [kind, key] = id.split('_')
  const page = await body('https://5sing.kugou.com/' + kind + '/' + key + '.html', signal)
  return /<em>\s*下载设置[：:]\s*<\/em>\s*免费下载\s*<\/li>/i.test(page)
}

function requests({ source, id }: Recording, quality: MediaQuality, purpose: Purpose): Request[] {
  const level = netEaseLevel(quality)
  const rate = typeof quality === 'string' || quality >= 999000 ? 999 : quality >= 192000 ? 320 : 128
  const haitang = (name: string, tier: string) => ({
    url: 'https://musicapi.haitangw.net/music/' + name + '.php?id=' + id + '&level=' + tier + '&type=json'
  })
  switch (source) {
    case 'NC':
      return [
        haitang('wy', level),
        {
          url: 'https://metings.qjqq.cn/Song_V1',
          form: new URLSearchParams({ url: id, level, type: 'json' })
        },
        { url: 'https://api.bileizhen.top/api/netease?id=' + id + '&level=' + level, mode: 'redirect' },
        {
          url:
            'https://api.qijieya.cn/meting/?server=netease&type=url&id=' +
            id +
            '&br=' +
            (rate === 999 ? 400 : rate),
          mode: 'redirect'
        },
        {
          url:
            'https://metingapi.nanorocky.top/?server=netease&type=url&id=' +
            id +
            '&br=' +
            (rate === 999 ? 2000 : rate),
          mode: 'redirect'
        },
        { url: 'https://api.byfuns.top/1/?id=' + id + '&level=' + level, mode: 'text' }
      ]
    case 'QQ': {
      const options: Request[] = []
      // 落月支持按歌曲 MID 单独查询。无损档先尝试同一录音，不发送歌名或按搜索结果猜测版本。
      if (rate === 999 && !/^\d+$/.test(id))
        options.push({
          url: 'https://' + vkeysV2 + '?mid=' + id + '&quality=' + vkeysLevel(quality),
          mode: 'vkeys'
        })
      options.push({ url: 'https://api.xunhuisi.store/API/QQMusic/Song.php?mid=' + id + '&type=json' })
      return options
    }
    case 'KW': {
      const tier = rate === 999 ? 'lossless' : level
      return [
        haitang('kw', tier),
        { url: 'https://music.nxinxz.com/kw.php?id=' + id + '&level=' + tier + '&type=json' },
        // 较高音质偶尔指向短提示音，仅在对应 CDN 打开失败时请求标准音质。
        ...(tier === 'standard'
          ? []
          : [
              {
                url: 'https://music.nxinxz.com/kw.php?id=' + id + '&level=standard&type=json',
                afterMediaFailure: true
              }
            ])
      ]
    }
    case 'KG': {
      const key = createHash('md5')
        .update(id + 'kgcloudv2')
        .digest('hex')
      const query = new URLSearchParams({
        cdnBackup: '1',
        behavior: purpose === 'download' ? 'download' : 'play',
        pid: '1',
        cmd: '21',
        appid: '1001',
        hash: id,
        key
      })
      return [{ url: 'https://trackercdn.kugou.com/i/v2/?' + query }]
    }
    case 'FS': {
      const [songtype, songid] = id.split('_')
      // 与 fiveSingApi 一样使用固定的旧版主机，音频仅允许来自其 HTTPS CDN。
      return [
        {
          url:
            'http://mobileapi.5sing.kugou.com/song/getSongUrl?' + new URLSearchParams({ songid, songtype })
        }
      ]
    }
  }
}

async function read(request: Request, signal: AbortSignal): Promise<Info> {
  const { url, form, mode } = request
  const response = await fetch(url, {
    signal,
    credentials: 'omit',
    redirect: 'manual',
    ...(form ? { method: 'POST', body: form, headers: { Referer: new URL('/', url).href } } : {})
  })
  // Meting 可返回 302 或 JSON，禁止跟随任意 Location。
  if (mode === 'redirect' && [301, 302, 303, 307, 308].includes(response.status)) {
    await response.body?.cancel()
    return { url: response.headers.get('location') }
  }
  const body = (await responseBytes(response, 256 * 1024)).toString('utf8').trim()
  return mode === 'text' ? { url: body } : obj(json(body))
}

function matches({ source, id }: Recording, info: Info, t: Local, purpose: Purpose) {
  if (blockedAudio(info)) return false
  checkAccess(info, purpose)
  const mobileSuccess = source === 'FS' && Number(info.code) === 1000 && info.success === true
  if (info.code != null && !mobileSuccess && ![0, 200].includes(Number(info.code))) return false
  if (info.status != null && ![0, 1, 200].includes(Number(info.status))) return false
  if (source === 'QQ') return true
  if (!sameRecording(source, id, info)) return false
  if (source === 'KG')
    return [info.duration, info.timeLength, info.time_length, info.song_play_time].every(
      (value) => matchesDuration(value, t.duration)
    )
  const duration = String(info.duration ?? info.timeLength ?? info.song_play_time ?? '')
  const clock = /^(\d+)(?:分|:)(\d+)秒?$/.exec(duration)
  const length = clock ? Number(clock[1]) * 60 + Number(clock[2]) : Number(duration)
  const seconds = length >= 10000 ? length / 1000 : length
  return !(t.duration > 0 && seconds > 0 && Math.abs(t.duration - seconds) > Math.max(4, t.duration * 0.03))
}

function sameRecording(source: Exclude<Recording['source'], 'QQ'>, id: string, info: Info) {
  switch (source) {
    case 'KG':
      return [info.hash, info.fileHash, info.file_hash].every(
        (v) => v == null || String(v).toLowerCase() === id.toLowerCase()
      )
    case 'FS': {
      const [type, key] = id.split('_')
      return (
        (info.songtype == null || info.songtype === type) &&
        [info.songid, info.songId].every((v) => v == null || String(v) === key)
      )
    }
    default:
      return [info.id, info.rid, info.songId].every(
        (v) => v == null || String(v).replace(/^MUSIC_/, '') === id
      )
  }
}

export function fiveSingUrls(data: Info, quality: MediaQuality) {
  const tiers =
    typeof quality === 'string' || quality >= 320000
      ? ['sq', 'hq', 'lq']
      : quality >= 192000
        ? ['hq', 'lq']
        : ['lq']
  return tiers.flatMap((tier) => [data[tier + 'url'], data[tier + 'url_backup']])
}

function candidates(source: Recording['source'], data: Info, quality: MediaQuality) {
  switch (source) {
    case 'FS': {
      return fiveSingUrls(data, quality)
    }
    case 'KG':
      if (Number(data.status) !== 1 || (data.priv_status != null && Number(data.priv_status) <= 0))
        return []
      return [data.url, data.backupUrl, data.backup_url, data.mp3Url, data.backupMp3Url].flat()
    case 'QQ':
      return [data.music_url]
    default:
      return [data.url]
  }
}

export function musicdlMedia(source: string, u: URL) {
  return (
    mediaHost(source, u) &&
    u.pathname !== '/' &&
    !u.hash &&
    !/\/(?:L(?:400|500)|trial|preview|audition|trylisten|clip)|\/n2\/73\/84\/3759149332\.mp3|\/song\/media\/outer\/url|\.(?:m3u8|mgg\w*|mflac\w*|qmc\w*|kgm|html?)$/i.test(
      u.pathname
    )
  )
}

// 按固定 API 主机记录失效状态，避免每首后续曲目重复等待。
const next = { play: new WeakMap<Local, number>(), download: new WeakMap<Local, number>() }
export async function* musicdlLinks(
  track: Local,
  quality: MediaQuality,
  purpose: Purpose,
  signal: AbortSignal,
  external: boolean,
  matched = false,
  report?: { fileChecksum?: string }
) {
  signal.throwIfAborted()
  const r = recording(track, external, quality)
  if (!r || (purpose === 'download' && track.noDownload)) return
  const seen = new Set<string>()
  let count = 0
  if (purpose === 'download' && r.source === 'FS') {
    try {
      // 作者授权和媒体解析先后请求，慢页面不能耗尽新地址的查询时间。
      const page = AbortSignal.any([signal, AbortSignal.timeout(5000)])
      if (!(await fiveSingDownload(r.id, page)) || page.aborted) return
    } catch {
      signal.throwIfAborted()
      return
    }
  }
  const high = typeof quality === 'string' || quality >= 320000
  const lookup = r.source === 'QQ' ? 8000 : high ? qualityTiming.lookup : 3200
  const budget = AbortSignal.any([signal, AbortSignal.timeout(lookup)])
  const options = requests(r, quality, purpose)
  const cursor = next[purpose]
  const start = (cursor.get(track) || 0) % options.length
  let failedHost = ''
  for (let i = 0; i < options.length; i++) {
    const index = (start + i) % options.length
    const request = options[index]
    const v2 = request.mode === 'vkeys'
    if (v2 && (!(track.duration > 0) || !Number.isFinite(track.duration) || Number(track.remote?.songType)))
      continue
    signal.throwIfAborted()
    // 匹配结果短时有效，下次点击无法续用，仅在共享时限允许时尝试剩余地址。
    if (budget.aborted || (!matched && count >= 3)) return
    const host = new URL(request.url).host
    if (
      !resolverReady(host) ||
      (v2 && !resolverReady(vkeysV2)) ||
      (request.afterMediaFailure && host !== failedHost)
    )
      continue
    count++
    cursor.set(track, (index + 1) % options.length)
    let reply: Info
    try {
      const ordinary = request.mode === 'text' ? 3000 : 2200
      const limit = !v2 && r.source === 'QQ' ? 8000 : high ? qualityTiming.request : ordinary
      reply = await read(request, AbortSignal.any([budget, AbortSignal.timeout(limit)]))
    } catch (error) {
      signal.throwIfAborted()
      const route = v2 ? vkeysV2 : host
      if (!budget.aborted) resolverFailed(host, error, route)
      // QQ 各查询共享 8 秒。共享计时先到期也算超时，调用者取消除外。
      else if (r.source === 'QQ' && budget.reason?.name === 'TimeoutError')
        resolverFailed(host, budget.reason, route)
      continue
    }
    signal.throwIfAborted()
    if (budget.aborted) return
    const data = reply.data != null ? obj(reply.data) : reply
    // 指定档位时不能接受缺少哈希或整曲时长的另一份文件，校验值也以本次跟踪响应为准。
    if (
      r.rendition &&
      (typeof data.hash !== 'string' ||
        data.hash.toLowerCase() !== r.id.toLowerCase() ||
        !(Number(data.timeLength ?? data.time_length ?? data.duration) > 0))
    )
      continue
    if (v2) {
      // 落月也会用 HTTP 200 包装服务故障。只暂停出错的版本，不连带停用仍然可用的 V3。
      if ([500, 502, 503, 504].includes(Number(reply.code))) {
        resolverFailed(vkeysV2, Error('HTTP ' + Number(reply.code)))
        continue
      }
      if (
        Number(reply.code) !== 200 ||
        data.mid !== r.id ||
        data.interval == null ||
        (data.type != null && Number(data.type) !== 0)
      )
        continue
      if (blockedQQ(reply) || blockedQQ(data)) return
      if (data.pay == null) continue
    }
    if (!matches(r, reply, track, purpose) || (data !== reply && !matches(r, data, track, purpose)))
      continue
    if (r.source === 'QQ' && !matchesQQ(r.id, reply, data, track.duration)) continue
    // 酷狗明确请求下载模式，通用播放解析器须在自己的响应中确认下载资格。
    if (
      purpose === 'download' &&
      r.source !== 'KG' &&
      r.source !== 'FS' &&
      !explicitDownload(reply, data)
    )
      continue
    for (const raw of v2 ? [data.url] : candidates(r.source, data, quality)) {
      if (typeof raw !== 'string' || !raw || raw.length > 8192) continue
      let url: string
      try {
        url = validatedUrl(raw)
      } catch {
        continue
      }
      if (seen.has(url) || !musicdlMedia(r.source, new URL(url))) continue
      seen.add(url)
      // 后续优先使用成功的接口，若因 CDN 中断而恢复则跳到下一地址。
      cursor.set(track, index)
      if (report) {
        delete report.fileChecksum
        if (
          r.source === 'KG' &&
          purpose === 'download' &&
          typeof data.hash === 'string' &&
          data.hash.toLowerCase() === r.id.toLowerCase()
        )
          report.fileChecksum = data.hash.toLowerCase()
      }
      yield url
      failedHost = host
      cursor.set(track, (index + 1) % options.length)
      signal.throwIfAborted()
      if (seen.size >= 3) return
    }
  }
}
