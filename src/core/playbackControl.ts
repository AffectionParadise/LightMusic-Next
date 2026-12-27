import type { Prefs, Track } from '../shared/model'
import type { PlaybackNotes } from '../shared/playbackTools'
import { tagGain } from './discovery'
import { targetGain } from './loudness'

export function playbackGain(p: Prefs, track?: Track, notes?: PlaybackNotes) {
  const album = notes?.albumAnalysis
  const measured = notes?.measurement
  // User corrections on a recording take priority even with the effect rack bypassed.
  if (album?.target) return { db: targetGain(album, album.target), source: 'albumTarget' }
  if (notes?.target && measured) return { db: targetGain(measured, notes.target), source: 'trackTarget' }
  if (!p.effectsOn || !p.replay) return { db: 0, source: 'off' }
  if (p.smartGain && measured && Number.isFinite(measured.lufs) && Number.isFinite(measured.peak))
    return { db: Math.min(0, targetGain(measured, p.smartTarget)), source: 'measured' }
  const albumTag = Number.isFinite(track?.albumGain) &&
    (p.smartGain ? !Number.isFinite(track?.replayGain) : p.albumGain)
  if(p.smartGain && !albumTag && !Number.isFinite(track?.replayGain) && album &&
    Number.isFinite(album.lufs) && Number.isFinite(album.peak))
    return { db: Math.min(0, targetGain(album,p.smartTarget)), source:'albumAnalysis' }
  if (!albumTag && !Number.isFinite(track?.replayGain)) return { db: 0, source: 'missing' }
  const db = tagGain(track, albumTag)
  return { db: p.smartGain ? Math.min(0, db) : db, source: albumTag ? 'album' : 'track' }
}

// Choose whole four-beat bars of the outgoing track, in wall-clock seconds.
// This adapts overlap length only. Never stretch the audio or seek through an intro.
export function mixPlan(
  p: Pick<Prefs, 'transition' | 'adaptiveMix' | 'crossfadeSeconds' | 'speed'>,
  bpm?: number,
  nextBpm?: number
) {
  const max = p.crossfadeSeconds
  const fixed = { seconds: max, bars: 0 }
  if (
    !p.adaptiveMix ||
    p.transition !== 'crossfade' ||
    !bpm ||
    !nextBpm ||
    !Number.isFinite(bpm + nextBpm) ||
    bpm < 30 ||
    bpm > 300 ||
    nextBpm < 30 ||
    nextBpm > 300
  )
    return fixed
  const ratio = nextBpm / bpm
  const drift = Math.min(...[0.5, 1, 2].map((r) => Math.abs(ratio / r - 1)))
  const bar = 240 / (bpm * p.speed)
  const bars = Math.min(drift <= 0.04 ? 8 : drift <= 0.1 ? 2 : 1, Math.floor(max / bar))
  return bars > 0 ? { seconds: bars * bar, bars } : fixed
}
