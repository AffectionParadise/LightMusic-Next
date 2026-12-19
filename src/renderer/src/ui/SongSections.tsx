import { memo } from 'react'
import { timestamp } from '../../../shared/model'
import type { SongSection } from '../../../shared/songSections'
import './songSections.css'

const labels = {
  chorus: ['副歌', 'Chorus'],
  climax: ['高潮', 'Highlight'],
  vocal: ['开唱', 'Vocals']
}
const estimates = {
  lyrics: ['推测副歌 · 歌词', 'Chorus · lyrics estimate'],
  combined: ['推测副歌 · 综合', 'Chorus · combined estimate'],
  audio: ['推测副歌 · 音频', 'Chorus · audio estimate']
}
export function sectionLabel(part: SongSection, en: boolean) {
  return (
    (part.estimate ? estimates[part.estimate] : labels[part.kind])[en ? 1 : 0] +
    ' ' +
    timestamp(part.start) +
    (part.end != null ? '–' + timestamp(part.end) : '')
  )
}

// Point markers need a small pointer target at every zoom. Only the preview
// uses this tolerance, never the value passed to the audio engine.
export function sectionAt(parts: SongSection[], time: number, tolerance: number) {
  let point: SongSection | undefined, band: SongSection | undefined
  for (const part of parts) {
    if (part.end != null && time >= part.start && time < part.end) band = part
    else if (part.end == null && Math.abs(part.start - time) <= tolerance) {
      point = part
      tolerance = Math.abs(part.start - time)
    }
  }
  return point ?? band
}

export const SongSections = memo(function SongSections({
  parts,
  total,
  focus
}: {
  parts: SongSection[]
  total: number
  focus?: SongSection
}) {
  if (!parts.length) return null
  return (
    <div className="song-sections" aria-hidden>
      {parts.map(({ kind, start, end }, i) => (
        <i
          key={kind + '-' + start}
          data-kind={kind}
          data-estimate={parts[i].estimate}
          data-point={end == null || undefined}
          data-active={focus === parts[i] || undefined}
          style={{
            left: (100 * start) / total + '%',
            width: end != null ? (100 * (end - start)) / total + '%' : undefined
          }}
        />
      ))}
    </div>
  )
})
