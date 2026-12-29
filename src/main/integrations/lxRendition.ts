import type { Local } from '../../shared/model'
import type { AudioLevel } from '../../shared/quality'
import { lxAudio } from '../../services/integrations/lx'
import { selectAudioStream } from '../../services/media/audioFallback'
import { detectMedia, hasMediaPrefix, rememberDelivery } from '../../services/media/mediaInspection'
import { EmptyMediaLink } from '../../services/media/mediaPolicy'
import { validMediaRange } from '../../services/media/mediaResponse'

type Delivery = { script: object; url: string; level: AudioLevel; until: number }
type Request = { type: string; resolve: (signal: AbortSignal) => Promise<string | undefined> }
const recent = new WeakMap<Local, Map<AudioLevel, Delivery>>()

// 脚本的档位与内置平台无关。只比较同一录音和同一脚本声明的版本，菜单探测不改变播放选择。
export async function lxRendition(
  t: Local,
  range: string | null,
  signal: AbortSignal,
  quality: AudioLevel,
  timeoutMs: number,
  probeOnly: boolean,
  script: object,
  active: () => boolean,
  request: (level: AudioLevel) => Request | undefined
) {
  const cached = probeOnly ? undefined : recent.get(t)?.get(quality)
  const previous = cached?.script === script ? cached : undefined
  const saved = previous && previous.until > Date.now() ? previous : undefined
  const seek = !!range && !/^bytes=0-/.test(range)
  const until = Date.now() + timeoutMs
  const types = new Set<string>()
  const urls = new Set<string>()
  const open = async (level: AudioLevel, probe: AbortSignal) => {
    probe.throwIfAborted()
    if (!active()) throw Error('Plugin changed')
    const candidate = request(level)
    if (!candidate || types.has(candidate.type)) throw new EmptyMediaLink()
    types.add(candidate.type)
    // 各次探测共用总预算、单独计时，不能让新候选超时连带关闭已经选好的响应。
    const remaining = until - Date.now()
    if (remaining <= 0) throw Error('Plugin timeout')
    const limit = new AbortController()
    const timer = setTimeout(() => limit.abort(), remaining)
    const deadline = AbortSignal.any([probe, limit.signal])
    try {
      const url = saved?.url ?? (await candidate.resolve(deadline))
      deadline.throwIfAborted()
      if (!active()) throw Error('Plugin changed')
      if (!url || urls.has(url)) throw new EmptyMediaLink()
      urls.add(url)
      const read = (part: string | null) => lxAudio(url, part, deadline, t.source)
      const raw = await read(range)
      if (!validMediaRange(raw, range)) {
        await raw.body?.cancel()
        throw Error('incomplete')
      }
      const link = saved ?? { url, script, level, until: Date.now() + 45000 }
      const response = rememberDelivery(
        hasMediaPrefix(raw) ? await detectMedia(raw, false, true, t, read) : raw,
        link
      )
      // 二进制响应必须经首部探明格式。跳转时只承认同一链接、相同总长度下已核验的类型。
      if (!/^audio\//i.test(response.headers.get('content-type') || '') || deadline.aborted || !active()) {
        await response.body?.cancel().catch(() => {})
        throw Error('Invalid audio response')
      }
      return { response, link }
    } finally {
      clearTimeout(timer)
    }
  }
  try {
    const compare = !probeOnly && !saved && !seek && (typeof quality === 'string' || quality === 999000)
    const { response, link } = compare
      ? await selectAudioStream(t, quality, signal, open, [
          ...new Set([quality, 999000, 320000, 192000, 128000] as const)
        ])
      : await open(seek && previous ? previous.level : quality, signal)
    if (signal.aborted || !active()) {
      await response.body?.cancel().catch(() => {})
      signal.throwIfAborted()
      throw Error('Plugin changed')
    }
    if (!probeOnly) {
      const links = recent.get(t) ?? new Map()
      links.set(quality, link)
      recent.set(t, links)
    }
    return response
  } catch (error) {
    if (cached && recent.get(t)?.get(quality) === cached) recent.get(t)?.delete(quality)
    throw error
  }
}
