import { useMotion } from '../../lib/useMotion'
import { watchFrameRegions } from './frameHintRegions'
import { tuneColors } from '../../../../shared/tune'
import { largeCover } from '../../../../shared/picture'
import { lyricFamily } from '../../../../shared/fonts'
import { useEffect, useMemo, useRef, useState } from 'react'
import { timeline } from '../../../../core/lyrics'
import type { Theme } from '../../../../core/theme'
import { active, type Clock, type State } from '../../../../shared/model'
import { engine } from '../../audio/dsp'
import cover from '../../../../../resources/icon/brand/cover.svg?inline'

function levels(bins: Uint8Array) {
  const hz = (engine.sampleRate || 44100) / (2 * bins.length)
  function band(from: number, to: number) {
    const start = Math.floor(from / hz)
    const end = Math.min(bins.length, Math.floor(to / hz) + 1)
    let sum = 0
    for (let i = start; i < end; i++) sum += bins[i]
    return sum / Math.max(1, end - start)
  }
  return {
    bass: band(20, 150),
    lowMid: band(150, 400),
    mid: band(400, 1200),
    vocal: band(1000, 3500),
    treble: band(3500, 12000)
  }
}

type Props = {
  coverColor: string
  s: State
  theme: Theme
  clock: Clock
  time: number
  duration: number
  preview: boolean
  studio?: boolean
  wallpaper?: boolean
}

// The sandbox owns the WebGL contexts. Only its private port receives the
// selected song, lyric timeline and audio samples, never the player API.
export function Folia({ s, coverColor, theme, clock, time, duration, preview, studio, wallpaper }: Props) {
  const [port, setPort] = useState<MessagePort>()
  const stageFrame = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    if (port && stageFrame.current) return watchFrameRegions(stageFrame.current, port)
  }, [port])
  const p = s.prefs
  const relayActivity = !wallpaper && !studio && p.foliaAutoHide
  useEffect(() => {
    if (!port || !relayActivity) return
    const wake = (e: MessageEvent) => {
      if (e.data?.activity === true) window.dispatchEvent(new Event('folia-activity'))
    }
    port.addEventListener('message', wake)
    port.start()
    return () => port.removeEventListener('message', wake)
  }, [port, relayActivity])
  const { lyrics: still, fps } = useMotion(p)
  const song = active(s)
  const paused = !s.playing || preview
  const previewDuration = studio ? duration : undefined
  const profile = p.foliaProfiles?.[p.style]
  const { scale, tuning, params, section } = profile ?? {}
  // Keep opacity-only drags out of the renderer and Folium's parameter store.
  const previewProfile = useMemo(
    () => ({ scale, tuning, params, section }),
    [scale, tuning, params, section]
  )
  const stageProfile = studio ? previewProfile : profile
  const roman = p.romaji && !p.translation && !(p.furigana && s.lines.some((line) => line.furigana?.length))
  const lines = useMemo(
    () => timeline(s.lines, duration, p.translation, roman).lines,
    [s.lines, duration, p.translation, roman]
  )
  // Folium uses the lyric array as part of its mount key. A structured clone
  // on every adjustment would recreate the preview and interrupt text entry.
  const sent = useRef<{ port: MessagePort; lines: typeof lines } | null>(null)
  useEffect(() => () => port?.close(), [port])
  useEffect(() => {
    if (!port) return
    const original = p.foliaColor === 'original'
    const track = roman ? 'romanization' : 'translation'
    port.postMessage({
      config: {
        fontKey: p.lyricFont === 'inherit' ? p.uiFont : p.lyricFont,
        mode: p.style,
        wallpaper,
        relayActivity,
        staticMode: still,
        frameLimit: fps,
        renderScale: p.lyricRenderScale,
        antialias: p.lyricAntialias,
        quantize:
          p.glowQuantize === 'on' || (p.glowQuantize === 'auto' && /linux/i.test(navigator.userAgent)),
        profile: stageProfile,
        visualizerTunings: {
          tune: { character: p.tuneCharacter, scene: p.tuneScene, keywordColors: p.tuneKeywordColors }
        },
        songTitle: song?.title,
        songArtist: song?.artist,
        songAlbum: song?.album,
        coverUrl: largeCover(song?.cover) || cover,
        seed: song?.id,
        lines: sent.current?.port === port && sent.current.lines === lines ? undefined : lines,
        paused,
        duration,
        language: p.language === 'en' ? 'en' : 'zh-CN',
        theme: {
          name: 'LightMusic',
          wordColors: p.style === 'tune' && p.tuneKeywordColors ? tuneColors(p.tuneKeywords) : undefined,
          backgroundColor: original ? '#14141c' : theme.background,
          primaryColor: original ? '#ffffff' : theme.colors.textPrimary,
          secondaryColor: original ? '#ffffff' : theme.colors.textPrimary,
          accentColor: original
            ? '#88bbff'
            : p.foliaColor === 'cover' && coverColor
              ? coverColor
              : theme.colors.accent,
          fontStyle: 'sans',
          fontFamily: lyricFamily(p) || 'Microsoft YaHei',
          animationIntensity: 'normal'
        },
        isDaylight: !original && theme.mode === 'LIGHT',
        subtitleContentMode: track,
        subtitleOverlayLayout: lines.some((l) => l[track]) ? track + '|only' : track,
        background: { transparent: true }
      }
    })
    sent.current = { port, lines }
  }, [
    port,
    p.style,
    wallpaper,
    relayActivity,
    still,
    fps,
    p.lyricRenderScale,
    p.lyricAntialias,
    p.glowQuantize,
    p.language,
    p.uiFont,
    p.lyricFont,
    p.foliaColor,
    stageProfile,
    p.tuneCharacter,
    p.tuneScene,
    p.tuneKeywordColors,
    p.tuneKeywords,
    coverColor,
    theme,
    song,
    lines,
    paused,
    duration,
    roman
  ])
  // Send an anchor immediately after a style change, even with a paused clock.
  useEffect(() => {
    if (!port) return
    const bins = !still && clock.session === s.session ? Uint8Array.from(clock.bins) : new Uint8Array(0)
    port.postMessage(
      {
        session: s.session,
        buffering: clock.session !== s.session || !!clock.buffering,
        time: time + p.offset,
        speed: p.speed,
        paused,
        sent: Date.now(),
        bins,
        bands: levels(bins),
        ...(previewDuration ? { previewDuration } : {})
      },
      [bins.buffer]
    )
  }, [port, clock, s.session, time, p.style, p.offset, p.speed, paused, still, previewDuration])
  return (
    <iframe
      ref={stageFrame}
      className="folia"
      style={{ opacity: profile?.opacity ?? 1 }}
      src="light://folia/index.html"
      aria-label="Folia"
      tabIndex={-1}
      sandbox="allow-scripts allow-same-origin"
      onLoad={(e) => {
        const { port1, port2 } = new MessageChannel()
        e.currentTarget.contentWindow?.postMessage('lightmusic-stage', 'light://folia', [port2])
        setPort(port1)
      }}
    />
  )
}
