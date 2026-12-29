import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { media } from '../../audio/audio'
import { streamInfo } from '../../audio/videoStream'
import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
type Audio = { label: string; language: string; enabled: boolean }
import type { Shared } from '../../lib/appContract'
type Option = { language?: string; label?: string; lang?: string; name?: string }
const identity = (v: Option, i: number) =>
  [v.language || v.lang || '', v.label || v.name || String(i)].join('|').slice(0, 150)

// 折叠时仍由 Tracks 同步媒体轨道，展开和收起只改变选择控件的呈现。
function TrackOptions({ label, quality, children }: { label: string; quality?: string; children: ReactNode }) {
  const [expanded, expand] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (!expanded) return
    const group = root.current!
    group.querySelector<HTMLElement>('select, [aria-pressed=true]')?.focus({ preventScroll: true })
    const outside = (e: Event) => {
      if (e.target instanceof Node && !group.contains(e.target)) expand(false)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside)
    }
  }, [expanded])
  return (
    <div className="video-track-options" ref={root} onKeyDown={e => {
      if (e.key !== 'Escape' || !expanded || e.defaultPrevented) return
      e.preventDefault()
      e.stopPropagation()
      expand(false)
      trigger.current?.focus({ preventScroll: true })
    }}>
      <button ref={trigger} className="btn" aria-expanded={expanded} aria-label={label}
        data-tip={label} onClick={() => expand(!expanded)}>
        {quality || <Icon name="more" />}
      </button>
      <Reveal mode="overlay" className="video-field-layer">
        {expanded && <div className="video-fields" role="group" aria-label={label}>{children}</div>}
      </Reveal>
    </div>
  )
}

export function Tracks({ s, send, compact, quality, children }: Pick<Shared, 's' | 'send'> & {
  compact: boolean
  quality?: string
  children: ReactNode
}) {
  const en = s.prefs.language === 'en'
  const [, redraw] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => redraw((n) => n + 1), 1200)
    return () => clearInterval(timer)
  }, [])
  const h = streamInfo(media)
  const audio = Array.from(
    (media as HTMLVideoElement & { audioTracks?: ArrayLike<Audio> }).audioTracks || []
  )
  const subs = Array.from(media.textTracks)
  const save = (action: 'audioLanguage' | 'captionLanguage', list: Option[], i: number) => {
    send({
      type: 'playbackTools',
      session: s.session,
      action,
      label: i === -1 ? 'off' : identity(list[i], i)
    })
    redraw((n) => n + 1)
  }
  const { audioLanguage, captionLanguage } = s.tools?.notes ?? {}
  const aList = h?.audioTracks.length ? h.audioTracks : audio
  const cList = h?.subtitleTracks.length ? h.subtitleTracks : subs
  const selectedAudio = h?.audioTracks.length ? h.audioTrack : audio.findIndex(t => t.enabled)
  const selectedSub = h?.subtitleTracks.length ? h.subtitleTrack : subs.findIndex(t => t.mode === 'showing')
  const hint = (label: string, item: Option | undefined, index: number) => {
    const name = item?.name || item?.label || item?.lang || item?.language || (index >= 0 ? String(index + 1) : '')
    return { 'aria-label': label, 'data-tip': name ? label + ' · ' + name : label }
  }
  const audioHint = hint(en ? 'Audio' : '音轨', aList[selectedAudio], selectedAudio)
  const subHint = hint(en ? 'Embedded subtitles' : '内嵌字幕', cList[selectedSub], selectedSub)
  const aIndex = aList.findIndex((v, i) => identity(v, i) === audioLanguage)
  const cIndex =
    captionLanguage === 'off' ? -1 : cList.findIndex((v, i) => identity(v, i) === captionLanguage)
  useEffect(() => {
    if (!audioLanguage || aIndex < 0) return
    if (h?.audioTracks.length) {
      if (h.audioTrack !== aIndex) h.audioTrack = aIndex
    } else
      audio.forEach((track, i) => {
        track.enabled = i === aIndex
      })
  }, [s.session, h, aIndex, aList.length, audioLanguage])
  useEffect(() => {
    if (!captionLanguage || !cList.length || (cIndex < 0 && captionLanguage !== 'off')) return
    if (h?.subtitleTracks.length) {
      if (h.subtitleTrack !== cIndex) h.subtitleTrack = cIndex
    } else
      subs.forEach((track, i) => {
        track.mode = i === cIndex ? 'showing' : 'disabled'
      })
  }, [s.session, h, cIndex, cList.length, captionLanguage])
  const fields = (
    <>
      {h && h.levels.length > 1 && (
        <select
          aria-label={en ? 'Resolution' : '分辨率'}
          value={h.manualLevel}
          onChange={(e) => {
            h.nextLevel = +e.target.value
          }}
        >
          <option value={-1}>{en ? 'Auto' : '自动'}</option>
          {h.levels.map((v, i) => (
            <option key={i} value={i}>
              {v.height}p
            </option>
          ))}
        </select>
      )}
      {h && h.audioTracks.length > 1 ? (
        <select
          {...audioHint}
          value={h.audioTrack}
          onChange={(e) => {
            h.audioTrack = +e.target.value
            save('audioLanguage', h.audioTracks, +e.target.value)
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
            {...audioHint}
            value={selectedAudio}
            onChange={(e) => {
              save('audioLanguage', audio, +e.target.value)
              audio.forEach((t, i) => {
                t.enabled = i === +e.target.value
              })
            }}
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
          {...subHint}
          value={h.subtitleTrack}
          onChange={(e) => {
            h.subtitleTrack = +e.target.value
            save('captionLanguage', h.subtitleTracks, +e.target.value)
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
            {...subHint}
            value={selectedSub}
            onChange={(e) => {
              save('captionLanguage', subs, +e.target.value)
              subs.forEach((t, i) => {
                t.mode = i === +e.target.value ? 'showing' : 'disabled'
              })
            }}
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
      {children}
    </>
  )
  if (!compact) return fields
  if (!children && !cList.length && aList.length < 2 && (h?.levels.length ?? 0) < 2) return null
  return (
    <TrackOptions
      label={en ? 'Quality, audio and subtitles' : '画质、音轨与字幕'}
      quality={quality}
    >
      {fields}
    </TrackOptions>
  )
}
