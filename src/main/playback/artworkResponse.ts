import { fitsCover } from '../coverSize'
import type { ArtworkRepair } from '../library/entityArtwork'
import { responseBytes } from '../../services/media/remote'
import { artworkCandidates, avatarCandidates, rasterMime } from '../../shared/picture'
import { fetchArtwork } from '../fetchArtwork'

export type ArtworkSource = (id: string) => string | { src: string; original?: string } | ArtworkRepair | undefined
export type ArtworkRecovery = (id: string, signal: AbortSignal) => Promise<ArtworkRepair | undefined> | undefined

export async function artworkResponse(
  req: Request, u: URL, id: string, art: ArtworkSource, recoverArtwork?: ArtworkRecovery
) {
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
