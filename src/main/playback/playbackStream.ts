import type { Local, Prefs, LxPlayback } from '../../shared/model'
import { sourceManifest } from '../../shared/sources'
import { preferredAudio } from '../../shared/quality'
import { lxStream } from '../integrations/lx'
import { listener } from '../../services/integrations/sourceAccount'
import { stream, preferLosslessStream } from '../../services/online'

export async function playbackStream(
  track: Local,
  range: string | null,
  signal: AbortSignal,
  prefs: Prefs,
  report?: (lx: LxPlayback) => void,
  probeOnly = false
) {
  if (track.source === 'LX') {
    // 插件自己的目录编号无法交给内置平台。切换或移除后也不得复用其他音源的同号曲目。
    const media = await lxStream(track, range, signal, preferredAudio(prefs), prefs.mediaTimeout * 1000, report, probeOnly)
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
      probeOnly ? 'probe' : true,
      prefs.javaResolvers
    )
  })
  if (listener(track.source)) return (await native(signal)).response
  let lx: LxPlayback | undefined
  const first = await lxStream(track, range, signal, level, prefs.mediaTimeout * 1000, (result) => {
    lx = result
  }, probeOnly)
  const { response } = first
    ? await preferLosslessStream({ response: first }, level, signal, native, track)
    : await native(signal).catch((error) => {
        if (lx) report?.(lx)
        throw error
      })
  if (lx) report?.({ ...lx, used: response === first })
  return response
}
