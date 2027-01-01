import type { Prefs, Track } from '../shared/model'

const normalized = (raw?: string) => (raw || '').normalize('NFKC').toLowerCase().replace(/\s+/gu, '').trim()
export function discovery(seed: Track, library: Track[], history: string[], en: boolean,
  repeat: Prefs['discoveryRepeat'] = 'standard') {
  const recent = new Set(repeat === 'ignore' ? [] : history.slice(0, 30))
  const cn = (a: string, b: string) => (en ? b : a)
  const title = normalized(seed.tagTitle || seed.title),
    artist = normalized(seed.artist)
  const album = normalized(seed.album),
    genre = normalized(seed.genre),
    key = normalized(seed.musicalKey)
  return library
    .flatMap((t) => {
      if (t.video || t.source || t.missing || t.id === seed.id) return []
      const reasons: string[] = []
      const sameArtist = !!artist && artist === normalized(t.artist)
      const version =
        !!title &&
        title === normalized(t.tagTitle || t.title) &&
        (sameArtist ||
          (!artist && !t.artist && seed.duration > 0 && Math.abs(seed.duration - t.duration) < 2))
      let score = version ? 100 : 0
      if (version) reasons.push(cn('可能是同曲版本', 'Possible version'))
      if (sameArtist) {
        score += 2
        reasons.push(cn('同歌手', 'Artist'))
      }
      if (album && album === normalized(t.album)) {
        score += 3
        reasons.push(cn('同专辑', 'Album'))
      }
      if (genre && genre === normalized(t.genre)) {
        score += 1
        reasons.push(t.genre!)
      }
      if (key && key === normalized(t.musicalKey)) {
        score += 3
        reasons.push(t.musicalKey!)
      }
      if (seed.bpm && t.bpm && Math.abs(t.bpm / seed.bpm - 1) <= 0.08) {
        score += 3
        reasons.push(t.bpm + ' BPM')
      }
      if (seed.energy != null && t.energy != null && Math.abs(seed.energy - t.energy) < 2) {
        score += 2
        reasons.push(t.energy + ' LUFS')
      }
      if (!score) return []
      if (recent.has(t.id)) {
        score -= repeat === 'less' ? 6 : 2
        reasons.push(cn('最近听过', 'Recent'))
      }
      return [{ track: t, version, reasons, score }]
    })
    .sort((a, b) => b.score - a.score || a.track.title.localeCompare(b.track.title))
    .slice(0, 40)
}

export function tagGain(t: Track | undefined, album: boolean) {
  const useAlbum = album && Number.isFinite(t?.albumGain)
  const db = useAlbum ? t!.albumGain : t?.replayGain
  if (db == null || !Number.isFinite(db)) return 0
  const peak = useAlbum ? t?.albumPeak : t?.trackPeak
  const limit = peak && Number.isFinite(peak) && peak > 0 ? -20 * Math.log10(peak) : 18
  return Math.max(-36, Math.min(18, db, limit)) || 0
}
