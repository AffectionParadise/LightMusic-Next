import { useEffect, useState } from 'react'
import { media } from './audio'
import { streamInfo } from './movie'
type Audio = { label: string; language: string; enabled: boolean }
export function Tracks() {
  const [, redraw] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => redraw((n) => n + 1), 1200)
    return () => clearInterval(timer)
  }, [])
  const h = streamInfo()
  const audio = Array.from(
    (media as HTMLVideoElement & { audioTracks?: ArrayLike<Audio> }).audioTracks || []
  )
  const subs = Array.from(media.textTracks)
  return (
    <>
      {h && h.levels.length > 1 && (
        <select
          aria-label="Resolution"
          value={h.manualLevel}
          onChange={(e) => {
            h.currentLevel = +e.target.value
          }}
        >
          <option value={-1}>Auto</option>
          {h.levels.map((v, i) => (
            <option key={i} value={i}>
              {v.height}p
            </option>
          ))}
        </select>
      )}
      {h && h.audioTracks.length > 1 ? (
        <select
          aria-label="Audio"
          value={h.audioTrack}
          onChange={(e) => {
            h.audioTrack = +e.target.value
          }}
        >
          {h.audioTracks.map((v, i) => (
            <option key={i} value={i}>
              {v.name || v.lang || i + 1}
            </option>
          ))}
        </select>
      ) : (
        audio.length > 1 && (
          <select
            aria-label="Audio"
            value={audio.findIndex((t) => t.enabled)}
            onChange={(e) =>
              audio.forEach((t, i) => {
                t.enabled = i === +e.target.value
              })
            }
          >
            {audio.map((a, i) => (
              <option key={i} value={i}>
                {a.label || a.language || i + 1}
              </option>
            ))}
          </select>
        )
      )}
      {h && h.subtitleTracks.length ? (
        <select
          aria-label="Embedded subtitles"
          value={h.subtitleTrack}
          onChange={(e) => {
            h.subtitleTrack = +e.target.value
          }}
        >
          <option value={-1}>CC —</option>
          {h.subtitleTracks.map((v, i) => (
            <option key={i} value={i}>
              {v.name || v.lang || i + 1}
            </option>
          ))}
        </select>
      ) : (
        subs.length > 0 && (
          <select
            aria-label="Embedded subtitles"
            value={subs.findIndex((t) => t.mode === 'showing')}
            onChange={(e) =>
              subs.forEach((t, i) => {
                t.mode = i === +e.target.value ? 'showing' : 'disabled'
              })
            }
          >
            <option value={-1}>CC —</option>
            {subs.map((t, i) => (
              <option value={i} key={i}>
                {t.label || t.language || i + 1}
              </option>
            ))}
          </select>
        )
      )}
    </>
  )
}
