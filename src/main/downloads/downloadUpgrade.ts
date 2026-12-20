import { sameRecording } from '../../core/match'
import { belowPreference } from '../../core/playbackChoice'
import {
  alternativeBatches,
  expectedDuration,
  preferLosslessStream,
  qualityLabel,
  stream
} from '../../services/online'
import type { Local, Prefs } from '../../shared/model'
import { deliveredLevel, type AudioLevel } from '../../shared/quality'

export type DownloadUpgrade = {
  reference: Local
  playing?: Local
  // A recovery or explicit alternate request already has an independent download candidate.
  candidate?: Local
  peers?: Local[]
  continueSearch?: boolean
  tried?: Set<string>
  used?: Local
}

// A lower bitrate estimate within one tier, or an intentionally lower download setting,
// is not evidence that we missed the requested quality.
export function missedPlayback(label: string | undefined, preference: AudioLevel, playback?: string) {
  const measured = deliveredLevel(playback)
  return measured !== undefined && belowPreference(label, preference) && belowPreference(label, measured)
}

export async function improveDownload(
  response: Response,
  plan: DownloadUpgrade,
  prefs: Prefs,
  signal: AbortSignal,
  refresh: () => void
) {
  const { playing } = plan
  // Some catalogues only supply the duration with the verified download link.
  const seconds = plan.reference.duration || expectedDuration(response)
  if (!seconds || seconds <= 0 || !Number.isFinite(seconds) || !plan.reference.album) return response
  const reference = plan.reference.duration ? plan.reference : { ...plan.reference, duration: seconds }
  const quality = prefs.downloadQuality
  let best = { response, track: reference }
  // Playback is only a hint about where to look. A queued song may never have played.
  const needsUpgrade = () => {
    const label = qualityLabel(reference, best.response)
    return (
      belowPreference(label, quality) ||
      ((typeof quality !== 'number' || quality >= 999000) && /^(?:MP3|AAC)$/.test(label))
    )
  }
  const check = async (track: Local) => {
    refresh()
    best = await preferLosslessStream(
      best,
      quality,
      signal,
      async (probe) => ({
        track,
        response: await stream(track, null, probe, quality, 'download', false, prefs.javaResolvers)
      }),
      reference
    )
  }
  if (!needsUpgrade()) return response
  if (playing) await check(playing)

  // A playable FLAC can be unavailable for download. Check only independently
  // downloadable copies of this release while keeping the original stream open.
  // An explicit alternate job may already have a list of peers from its own lookup.
  if (needsUpgrade()) {
    refresh()
    // An empty compound search must leave time for the title-only lookup.
    // Share one budget with the tier probes rather than waiting on each
    // provider for another full round.
    const search = AbortSignal.any([signal, AbortSignal.timeout(8500)])
    // A provider reporting milliseconds can rank behind multiple whole-second ties.
    // Budget lookup time, never discard an exact recording by its list position.
    const deadline = Date.now() + 8500
    try {
      // The first playable fallback is not necessarily the best available
      // upgrade. An explicit upgrade can still use title-only search results.
      async function* batches() {
        if (plan.peers) {
          yield plan.peers
          if (!plan.continueSearch) return
        }
        yield* alternativeBatches(reference, search, 'download')
      }
      const checked = new Set<string>()
      for await (const batch of batches()) {
        const candidates = batch.filter(
          (candidate) =>
            !plan.tried?.has(candidate.id) &&
            candidate.source !== plan.candidate?.source &&
            candidate.source !== playing?.source &&
            candidate.source !== reference.source &&
            sameRecording(reference, candidate)
        )
        for (const candidate of candidates) {
          if (Date.now() >= deadline) break
          signal.throwIfAborted()
          if (checked.has(candidate.id)) continue
          checked.add(candidate.id)
          await check(candidate)
          if (!needsUpgrade()) break
        }
        if (!needsUpgrade() || Date.now() >= deadline) break
      }
    } catch {
      // An unavailable directory must not discard the best usable response.
      signal.throwIfAborted()
    }
  }
  if (best.response !== response) plan.used = best.track
  return best.response
}
