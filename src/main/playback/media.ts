import { waitForStage } from './debugStage'
import { fitsCover } from '../coverSize'
import type { ArtworkRepair } from '../library/entityArtwork'
import { backgroundVideo } from './backgroundVideo'
import { requireSource } from '../../services/sources/registry'
import { isXmLive, replayId } from '../../shared/ximalaya'
import { sourceManifest } from '../../shared/sources'
import { responseBytes } from '../../services/media/remote'
import { artworkCandidates, avatarCandidates, rasterMime } from '../../shared/picture'
import { fetchArtwork } from '../fetchArtwork'
import { bufferBudget, fullLength, readAhead, type AudioCache } from './mediaBuffer'
import type { NextRendition, NextSource } from './nextSource'
import { openStream } from './openStream'
import { hasMediaPrefix, mp3PlaybackBody } from '../../services/media/mediaInspection'
import { lxStream } from '../integrations/lx'
import { fontPath } from '../preferences/fontLibrary'
import { fonts } from '../../shared/fonts'
import { preferredAudio, streamTier } from '../../shared/quality'
import { belowPreference } from '../../core/playbackChoice'
import { join, extname, basename } from 'node:path'
import { meHls } from '../../services/media/meAudio'
import { qiVideo } from '../../services/media/qiVideo'
import {biliStream} from './biliStream'
import { manifest, segment } from '../../services/media/hls'
import { Worker } from 'node:worker_threads'
import { mediaRuntime } from './mediaRuntime'
import { createReadStream } from 'node:fs'
import { Readable } from 'node:stream'
import { stat, rename, unlink } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { net, protocol, session } from 'electron'
import { displayPartition } from '../windows/displaySession'
import type { Local, Prefs, LxPlayback } from '../../shared/model'
import { biliDelivery, deliveredSource, qualityLabel, stream, preferLosslessStream } from '../../services/online'
import { listener } from '../../services/integrations/sourceAccount'
import catalog from '../../shared/catalog.json'
type ScanOptions = {
  pause?: SharedArrayBuffer
  audioOnly?: boolean
  progress?: (data: Pick<import('../../shared/localLibrary').ImportState,'scanned'|'current'|'failed'|'issues'>) => void
  folders?: Record<string, import('../../shared/localLibrary').FolderOptions>
  known?: Record<string, [number, number]>
  report?: (stats: Record<string, import('../../shared/localLibrary').ScanStats>) => void
  signal?: AbortSignal
}
export function scan(roots: string[], prefs: Prefs, dir: string, options: ScanOptions = {}): Promise<Local[]> {
  return new Promise((resolve, reject) => {
    const { folders, known, report, signal } = options
    signal?.throwIfAborted()
    const w = new Worker(new URL('./scan.js', import.meta.url), {
      workerData: { roots, recursive: prefs.recursive, minimum: prefs.minimum, dir, folders, known, detailed: true,
        pause: options.pause, audioOnly: options.audioOnly, progress: !!options.progress }
    })
    const abort = () => {
      void w.terminate()
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', abort, { once: true })
    w.on('message', ({ result, reports, progress }) => {
      if (progress) {
        if (!signal?.aborted) options.progress?.(progress)
        return
      }
      if (!signal?.aborted) report?.(reports)
      resolve(result)
    })
    w.once('error', reject)
    w.once('exit', (code) => {
      signal?.removeEventListener('abort', abort)
      if (code) reject(Error('导入失败'))
    })
  })
}
export async function playbackStream(
  track: Local,
  range: string | null,
  signal: AbortSignal,
  prefs: Prefs,
  report?: (lx: LxPlayback) => void
) {
  if (track.source === 'LX') {
    // 插件自己的目录编号无法交给内置平台。切换或移除后也不得复用其他音源的同号曲目。
    const media = await lxStream(track, range, signal, preferredAudio(prefs), prefs.mediaTimeout * 1000, report)
    if (!media) throw Error('Plugin track unavailable')
    return media
  }
  if (track.source && !sourceManifest(track.source)) throw Error('source')
  const level = preferredAudio(prefs)
  const native = async (probe: AbortSignal) => ({
    response: await stream(
      track,
      range,
      probe,
      track.video ? prefs.mvQuality : level,
      'play',
      true,
      prefs.javaResolvers
    )
  })
  if (listener(track.source)) return (await native(signal)).response
  let lx: LxPlayback | undefined
  const first = await lxStream(track, range, signal, level, prefs.mediaTimeout * 1000, (result) => {
    lx = result
  })
  const { response } = first
    ? await preferLosslessStream({ response: first }, level, signal, native, track)
    : await native(signal).catch((error) => {
        if (lx) report?.(lx)
        throw error
      })
  if (lx) report?.({ ...lx, used: response === first })
  return response
}

export function setupProtocol(
  root: string,
  cache: string,
  get: (id: string) => Local | undefined,
  art: (id: string) => string | { src: string; original?: string } | ArtworkRepair | undefined,
  prefs: (mediaId?: string) => Prefs,
  quality: (
    id: string,
    track: Local,
    label: string,
    via?: string,
    lx?: LxPlayback,
    session?: string | null,
    delivery?: import('../../shared/bili').BiliDelivery
  ) => void,
  watch?: (id: string, track: Local, session?: string | null, preview?: string | null) => (e?: unknown, timeout?: boolean) => void,
  audioCache?: AudioCache,
  profile?: string,
  observeMix?: (t: Local, response: Response, session: string | null, delivered: Local) => import('./mediaBuffer').Writer | undefined,
  prepareNext?: (t: Local, session: string | null) => NextSource | undefined,
  startupCheck?: (source: string) => Promise<void> | undefined,
  recoverArtwork?: (id: string, signal: AbortSignal) => Promise<ArtworkRepair | undefined> | undefined,
  serverAudio?: (id: string, req: Request) => Promise<Response>,
  tempoAccess?: (id: string, session: number, job: number) => 'online' | 'cached' | undefined
) {
  const displays = session.fromPartition(displayPartition)
  displays.setPermissionCheckHandler(() => false)
  displays.setPermissionRequestHandler((_web, _permission, reply) => reply(false))
  const renderAssets = new Set(['art', 'cover', 'theme', 'font', 'folia'])
  displays.protocol.handle('light', (req) =>
    renderAssets.has(new URL(req.url).host) ? handle(req) : new Response(null, { status: 403 })
  )
  // Ogg 等容器可在首包后再次读取缓存。同一次播放的后续范围请求保留解析回退提示。
  const fallback = new WeakMap<Local, { session: string; key: string; lx: LxPlayback }>()
  protocol.handle('light', handle)
  async function handle(req: Request) {
    const u = new URL(req.url),
      id = u.pathname.slice(1).split('/')[0]
    const headers = new Headers()
    const range = req.headers.get('range')
    if (range && /^bytes=\d*-\d*$/.test(range)) headers.set('Range', range)
    try {
      let file = ''
      if (u.host === 'backdrop' && req.method === 'GET' && u.pathname === '/' + id) {
        file = (await backgroundVideo.file(id)) || ''
        if (!file) return new Response(null, { status: 404 })
      }
      if (u.host === 'font') {
        const font = fonts.find((item) => item.key === id)
        const path = font
          ? join(root, 'fonts', font.file)
          : profile && /^[a-f0-9]{64}$/.test(id)
            ? fontPath(profile, id)
            : undefined
        if (!path || u.pathname !== '/' + id || req.method !== 'GET')
          return new Response(null, { status: 404 })
        const response = await net.fetch(pathToFileURL(path).href)
        return new Response(response.body, {
          headers: {
            'Content-Type': !font
              ? 'application/octet-stream'
              : font.file.endsWith('.otf')
                ? 'font/otf'
                : 'font/ttf',
            'Access-Control-Allow-Origin': '*',
            'Cache-Control': font ? 'public,max-age=86400' : 'no-store'
          }
        })
      }
      // 独立本地源隔离 Pixi、社区脚本和预加载桥，仅提供可视化构建生成的文件。
      if (u.host === 'folia') {
        if (
          req.method !== 'GET' ||
          !/^\/(?:index\.html|nebbia-strokes\.json|assets\/[\w.-]+\.(?:js|css|woff2?|png|jpg|svg|webp|wasm|fpx|glb))$/.test(
            u.pathname
          )
        )
          return new Response(null, { status: 404 })
        const dist = fileURLToPath(new URL('../folia/', import.meta.url))
        if (u.pathname === '/index.html') await waitForStage(dist)
        const response = await net.fetch(pathToFileURL(join(dist, u.pathname)).href)
        if (!response.ok) return new Response(null, { status: response.status || 404 })
        const headers = new Headers(response.headers)
        const extension = extname(u.pathname).toLowerCase()
        if (extension === '.css') headers.set('Content-Type', 'text/css; charset=utf-8')
        else if (extension === '.js') headers.set('Content-Type', 'text/javascript; charset=utf-8')
        else if (extension === '.html') headers.set('Content-Type', 'text/html; charset=utf-8')
        else if (extension === '.glb') headers.set('Content-Type', 'model/gltf-binary')
        headers.set('Access-Control-Allow-Origin', '*')
        headers.set(
          'Cache-Control',
          u.pathname.startsWith('/assets/') ? 'public,max-age=31536000,immutable' : 'no-store'
        )
        if (u.pathname !== '/index.html') return new Response(response.body, { headers })
        const policy = headers
        policy.set(
          'Content-Security-Policy',
          "default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: light://cover light://art; font-src 'self' light://font data: blob:; connect-src 'self' data: blob: light://cover light://art; frame-src 'self' blob:; worker-src 'self' blob:; base-uri 'self' about:"
        )
        return new Response(response.body, { headers: policy })
      }
      if (u.host === 'art') {
        const resource = art(id)
        const imageHeaders = new Headers({ 'Access-Control-Allow-Origin': '*' })
        if (id.startsWith('avatar-account-')) imageHeaders.set('Cache-Control', 'private, no-store')
        const avatar = id.startsWith('avatar-') || /^tile-(?:[A-Z]{2}-)?user-/.test(id)
        const large = u.searchParams.has('large')
        const serve = async (url: string, original?: string, repair?: ArtworkRepair) => {
          const candidates = avatar
            ? avatarCandidates(url, original, large)
            : artworkCandidates(url, large || (u.searchParams.has('tile') ? 'tile' : false))
          for (const candidate of candidates) {
            req.signal.throwIfAborted()
            const signal = AbortSignal.any([req.signal, AbortSignal.timeout(candidate === url ? 6000 : 3000)])
            const r = await fetchArtwork(candidate, signal).catch(() => undefined)
            if (!r) continue
            let mime = (r.headers.get('content-type') || '')
              .split(';')[0]
              .toLowerCase()
              .replace('image/jpg', 'image/jpeg')
            const upgraded = candidate !== url && !avatar
            if (
              r.ok &&
              (((repair || upgraded) && /^image\/(jpeg|png|webp)$/.test(mime)) ||
                mime === 'application/force-download' ||
                mime === 'application/octet-stream' ||
                mime === 'binary/octet-stream')
            ) {
              const bytes = await responseBytes(r).catch(() => undefined)
              // 少数 CDN 会以 200 状态返回微小占位内容或无效正文。
              if (!bytes || ((upgraded || repair) && !fitsCover(bytes, upgraded ? 64 : 16))) continue
              mime = rasterMime(bytes) || ''
              if (!mime) continue
              req.signal.throwIfAborted()
              repair?.accept()
              imageHeaders.set('Content-Type', mime)
              imageHeaders.set('X-Content-Type-Options', 'nosniff')
              return new Response(new Uint8Array(bytes), { headers: imageHeaders })
            }
            if (
              !r.ok ||
              (!/^image\/(jpeg|png|webp|avif)$/.test(mime) &&
                !(avatar && mime === 'image/gif')) ||
              Number(r.headers.get('content-length')) > 8388608
            ) {
              await r.body?.cancel()
              continue
            }
            imageHeaders.set('Content-Type', mime)
            return new Response(r.body, { headers: imageHeaders })
          }
        }
        if (resource) {
          const response = typeof resource === 'string'
            ? await serve(resource)
            : 'accept' in resource
              ? await serve(resource.src, undefined, resource)
              : await serve(resource.src, resource.original)
          if (response) return response
          if (typeof resource !== 'string' && 'accept' in resource && resource.fallback && resource.fallback !== resource.src) {
            const previous = await serve(resource.fallback)
            if (previous) return previous
          }
        }
        if (req.method === 'GET' && id.startsWith('tile-')) {
          const repair = await recoverArtwork?.(id, req.signal)
          if (repair) {
            const response = await serve(repair.src, undefined, repair)
            if (response) return response
          }
        }
        throw Error()
      }
      if (u.host === 'theme' && catalog.themes.some((t) => t.image === id))
        file = join(root, 'theme/images', id)
      if (u.host === 'theme' && /^[a-f0-9-]{36}\.png$/.test(id)) file = join(cache, '../themes', id)
      if (u.host === 'cover' && /^[a-f0-9]{64}\.(png|jpeg|webp|bmp|gif|avif)$/.test(id))
        file = join(cache, id)
      const t = get(id)
      if (t?.source && t.source !== 'LX' && !t.path && !sourceManifest(t.source)) return new Response(null, { status: 404 })
      if (u.host === 'hls' && t && (isXmLive(t) || (t.source === 'XM' && replayId.test(String(t.remote?.id)))) && req.method === 'GET') {
        const live = requireSource('XM').live
        if (!live) throw Error('source')
        const signal = AbortSignal.any([req.signal, AbortSignal.timeout(prefs(id).mediaTimeout * 1000)])
        return await live(t, u.pathname.split('/')[2], u.searchParams.get('session') || '', signal)
      }
      if(u.host==='hls'&&t?.source==='BI'&&t.video&&!t.path&&req.method==='GET'){
        const settings=prefs(id)
        const signal=AbortSignal.any([req.signal,AbortSignal.timeout(settings.mediaTimeout*1000)])
        const sessionId=u.searchParams.get('session')||''
        return await biliStream(t,u.pathname.split('/')[2],sessionId,settings.mvQuality,signal,
          delivery=>quality(id,t,'DASH',undefined,undefined,sessionId,delivery))
      }
      if (u.host === 'hls' && t?.source === 'ME' && !t.path && !t.video && req.method === 'GET') {
        const token = u.pathname.split('/')[2]
        const settings = prefs(id)
        const timeout = AbortSignal.timeout(settings.mediaTimeout * 1000)
        const signal = AbortSignal.any([req.signal, timeout])
        const level = preferredAudio(settings)
        const report = watch?.(id, t)
        try {
          const result = await meHls(
            t,
            token,
            typeof level === 'number' ? level : 999000,
            signal,
            settings.connectionRetries,
            settings
          )
          if (result.ok && token === 'index.m3u8') {
            report?.()
            const transport = result.headers.get('X-LightMusic-Transport') === 'DASH' ? 'DASH' : 'HLS'
            quality(id, t, transport, undefined, undefined, u.searchParams.get('session'))
          }
          return result
        } catch (e) {
          if (!req.signal.aborted) report?.(e, timeout.aborted)
          return new Response(null, { status: 422, headers: { 'Access-Control-Allow-Origin': '*' } })
        }
      }
      if (u.host === 'hls' && (t?.source === 'QI' || t?.source === 'MG') && t.video && !t.path && req.method === 'GET') {
        const token = u.pathname.split('/')[2]
        const signal = AbortSignal.any([req.signal, AbortSignal.timeout(prefs().mediaTimeout * 1000)])
        return await qiVideo(t, token, prefs().mvQuality, signal, headers.get('range'))
      }
      if (u.host === 'hls' && t?.path && t.format === 'M3U8') {
        const token = u.pathname.split('/')[2]
        file = token === 'index.m3u8' ? t.path : segment(id, token) || ''
        if (!file) throw Error()
        if (extname(file).toLowerCase() === '.m3u8')
          return new Response(await manifest(id, file), {
            headers: { 'Content-Type': 'application/vnd.apple.mpegurl', 'Access-Control-Allow-Origin': '*' }
          })
      }
      if (u.host === 'media' && t) {
        // 速度探测不启动第二个播放会话、不替换音质指示，也不触发故障转移。仅活动任务可读取。
        if (u.searchParams.has('tempo')) {
          const check = () => tempoAccess?.(id, Number(u.searchParams.get('session')), Number(u.searchParams.get('tempo')))
          if (req.method !== 'GET' || !check() || t.video || !t.duration || t.duration > 900 || isXmLive(t))
            return new Response(null, { status: 403 })
          if (!t.path) {
            const source = t.source
            if (!source || t.restricted) return new Response(null, { status: 403 })
            // 与主解码器共用启动账号检查。跳转保留任务，切换会话或账号则失效。
            const checking = startupCheck?.(source)
            if (checking) await checking
            const access = () => !req.signal.aborted && !listener(source) && check()
            if (!access()) return new Response(null, { status: 403 })
            const settings = prefs(id)
            const key = audioCache?.key(t, settings, true)
            const hit = key && await audioCache?.hit(key,null,true)
            if (hit) {
              if (access()) return hit.response
              await hit.response.body?.cancel()
            } else if (access() === 'online') {
              // 在协议错误处理范围内等待。仅收到响应头前且授权仍有效时重试传输错误。
              // 咪咕可能限制普通 GET，按播放器方式从零字节请求录音，严禁解码残缺范围。
              const range = source === 'MG' ? 'bytes=0-' : null
              const audio = await openStream(req.signal, settings.connectionRetries > 0,
                () => playbackStream(t,range,req.signal,settings), () => access() === 'online')
              if (audio.status === 206) {
                const size = fullLength(audio)
                if (!size || audio.headers.get('content-range')?.toLowerCase() !== 'bytes 0-' + (size - 1) + '/' + size) {
                  await audio.body?.cancel()
                  return new Response(null, { status: 502 })
                }
              }
              return audio
            }
            return new Response(null, { status: 403 })
          }
        }
        if (t.remote?.navidrome && t.remote.streaming && !t.path && !t.source)
          return serverAudio?.(id, req) ?? new Response(null, { status: 403 })
        if (t.path) file = t.path
        else {
          // 来源仍在认证已保存账号时，启动预缓冲不得选择访客缓存或解析器。
          const checking = t.source && startupCheck?.(t.source)
          if (checking) {
            await checking
            req.signal.throwIfAborted()
          }
          const session = u.searchParams.get('session')
          const next = prepareNext?.(t, session)
          const settings = prefs(id)
          const key = t.source === 'LX' || next?.selected || listener(t.source) ? '' : audioCache?.key(t, settings, true) || ''
          // 循环时即使 t 是替代录音也保留队列标识，缓存键已标识实际来源和请求档位。
          // 预备音质或升级探测另有标识，无会话。
          const reuseFallback = id === t.id || /^next-\d+$/.test(session ?? '')
          const cached = key && (await audioCache?.hit(key, headers.get('range'), reuseFallback))
          if (cached) {
            const saved = fallback.get(t)
            const lx = saved && saved.session === session && saved.key === key ? saved.lx : undefined
            quality(id, t, cached.label, cached.via, lx, session)
            return cached.response
          }
          const report = watch?.(id, t, session, u.searchParams.get('preview'))
          const deadline = new AbortController()
          const timer = setTimeout(() => deadline.abort(), prefs().mediaTimeout * 1000)
          // 首个响应后停止计时，正常流可能持续数小时。
          const signal = AbortSignal.any([req.signal, deadline.signal])
          const range = headers.get('range')
          let lx: LxPlayback | undefined
          const open = ({ track, request }: NextRendition) => {
            const options = request == null ? settings : { ...settings, playQuality: request, preferLossless: false }
            const owner = listener(track.source)
            lx = undefined
            return openStream(
              signal,
              !track.video && settings.connectionRetries > 0,
              () => playbackStream(track, range, signal, options, (result) => {
                lx = result
              }),
              () => listener(track.source) === owner
            )
          }
          const pending = next ? next.open(range, signal, preferredAudio(settings), open) : open({ track: t })
          const r = await pending
            .catch((e) => {
              if (!req.signal.aborted && lx)
                quality(id, t, '', undefined, lx, session)
              if (!req.signal.aborted) report?.(e, deadline.signal.aborted)
              throw e
            })
            .finally(() => clearTimeout(timer))
          report?.()
          const delivered = next?.selected?.track ?? t
          if (session && key && delivered === t && lx && !lx.used && !signal.aborted)
            fallback.set(t, { session, key, lx })
          const source = deliveredSource(delivered, r)
          const label = qualityLabel(delivered, r)
          // 签名范围重试获取的新链接可能无 ID3 或 STREAMINFO 依据，保留解码器最初实测的音质。
          if (delivered.video || lx?.used || hasMediaPrefix(r))
            quality(id, delivered, label, source === delivered.source ? undefined : source, lx, session, biliDelivery(r))
          const h = new Headers({
            'Access-Control-Allow-Origin': '*',
            'Content-Type': r.headers.get('content-type') || (t.video ? 'video/mp4' : 'audio/mpeg')
          })
          for (const k of ['content-range', 'content-length', 'accept-ranges'])
            if (r.headers.has(k)) h.set(k, r.headers.get(k)!)
          if (!r.body || !r.ok) return new Response(r.body, { headers: h, status: r.status })
          const budget = bufferBudget(settings, fullLength(r), delivered.duration, delivered.bitrate)
          // 自动升级保留实际返回的标签。较低版本仅可短暂复用，不用于预备手选或升级探测。
          const level = preferredAudio(settings)
          const cacheable = (typeof level === 'number' && level < 999000) || !!streamTier(label)
          const writer =
            delivered === t && key && !listener(t.source) && cacheable && !lx?.used && audioCache?.key(t, prefs(id), true) === key
              ? await audioCache.begin(
                  key, r, label, source === t.source ? undefined : source, belowPreference(label, level)
                )
              : undefined
          // 替代录音可供本次混音，不得进入原曲缓存。
          const observe = !writer || (!writer.memory && settings.mode === 101)
          const analyze = settings.transition === 'automix' || (settings.transition === 'crossfade' && settings.mode === 101)
          const observer = observe && !lx?.used && !t.video && analyze
            ? observeMix?.(t, r, session, delivered) : undefined
          const body = readAhead(r.body, budget, writer, audioCache?.measure(budget), observer)
          const repeat = settings.mode === 101 && analyze && !t.video && !lx?.used
          return new Response(repeat ? mp3PlaybackBody(r, body) : body, {
            headers: h,
            status: r.status
          })
        }
      }
      if (u.host === 'pcm' && t?.path && /^[a-f0-9]{64}$/.test(id)) file = join(cache, id + '.wav')
      if (file) {
        if (u.host === 'media' || u.host === 'pcm' || u.host === 'hls' || u.host === 'backdrop') {
          const { size } = await stat(file)
          const m = headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/)
          const start = m ? (m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))) : 0
          const end = m?.[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1
          if (start > end || end >= size)
            return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } })
          const mime: Record<string, string> = {
            wav: 'audio/wav',
            aiff: 'audio/aiff',
            aif: 'audio/aiff',
            mp3: 'audio/mpeg',
            flac: 'audio/flac',
            ogg: 'audio/ogg',
            opus: 'audio/ogg',
            m4a: 'audio/mp4',
            aac: 'audio/aac',
            mp4: 'video/mp4',
            m4v: 'video/mp4',
            webm: 'video/webm',
            ts: 'video/mp2t',
            m4s: 'video/mp4',
            vtt: 'text/vtt',
            mov: 'video/quicktime',
            mkv: 'video/x-matroska'
          }
          const scanned = u.host === 'media' && t?.path === file && !t.video ? t.format?.toLowerCase() : ''
          const type = scanned && Object.hasOwn(mime, scanned) ? scanned : extname(file).slice(1).toLowerCase()
          const h = new Headers({
            'Accept-Ranges': 'bytes',
            'Content-Length': String(end - start + 1),
            'Content-Type': mime[type] || 'application/octet-stream',
            'Access-Control-Allow-Origin': '*'
          })
          if (m) h.set('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
          return new Response(Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream, {
            headers: h,
            status: m ? 206 : 200
          })
        }
        const r = await net.fetch(pathToFileURL(file).href, { headers })
        const h = new Headers(r.headers)
        h.set('Access-Control-Allow-Origin', '*')
        return new Response(r.body, { status: r.status, headers: h })
      }
    } catch {
      return new Response(null, { status: 502 })
    }
    return new Response(null, { status: 404 })
  }
}
export async function convert(root: string, cache: string, t: Local) {
  if (!t?.path || t.format === 'M3U8' || !/^[a-f0-9]{64}$/.test(t.id)) throw Error('格式不可用')
  const file = join(cache, t.id + '.wav'),
    tmp = join(cache, crypto.randomUUID() + '.wav')
  const uri=pathToFileURL(t.path).href
  const {gstCommand,ffmpeg,env}=mediaRuntime(root,cache)
  const proc = spawn(
    gstCommand || ffmpeg!,
    !gstCommand
      ? [
          '-nostdin',
          '-v',
          'error',
          '-protocol_whitelist',
          'file,pipe',
          '-i',
          t.path,
          '-vn',
          '-ac',
          '2',
          '-ar',
          '44100',
          '-c:a',
          'pcm_s16le',
          basename(tmp)
        ]
      : [
          '-q',
          'uridecodebin',
          'uri=' + uri,
          '!',
          'audioconvert',
          '!',
          'audioresample',
          '!',
          'audio/x-raw,format=S16LE,layout=interleaved,channels=2,rate=44100',
          '!',
          'wavenc',
          '!',
          'filesink',
          'location=' + basename(tmp)
        ],
    {
      cwd: cache,
      detached: process.platform === 'win32',
      windowsHide: true,
      stdio: 'ignore',
      timeout: 60000,
      env
    }
  )
  const stop = () => proc.kill()
  process.once('exit', stop)
  try {
    await new Promise<void>((ok, fail) => {
      proc.on('error', fail)
      proc.on('exit', (code) => (code === 0 ? ok() : fail(Error('GStreamer 解码失败'))))
    })
    if ((await stat(tmp)).size < 45) throw Error('音频为空')
    await rename(tmp, file)
  } finally {
    process.removeListener('exit', stop)
    await unlink(tmp).catch(() => {})
  }
}
