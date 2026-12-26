import { useMotion } from '../../lib/useMotion'
import { watchFrameRegions } from './frameHintRegions'
import { tuneColors } from '../../../../shared/tune'
import { largeCover } from '../../../../shared/picture'
import { lyricFamily } from '../../../../shared/fonts'
import { foliaContent, foliaPlaceholder } from '../../../../shared/folia'
import { useEffect, useMemo, useRef, useState } from 'react'
import { timeline } from '../../../../core/lyrics'
import { applyLyricSegments, lyricSegmentEntries, lyricTextDigest, segmentCuts } from '../../../../core/lyricSegmentation'
import type { Theme } from '../../../../core/theme'
import { active, type Clock, type Command, type State } from '../../../../shared/model'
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
  content?: ReturnType<typeof foliaContent>
  send?: (command: Command) => void
}

// The sandbox owns the WebGL contexts. Only its private port receives the
// selected song, lyric timeline and audio samples, never the player API.
export function Folia({ s, coverColor, theme, clock, time, duration, preview, studio, wallpaper, content, send }: Props) {
  const [port, setPort] = useState<MessagePort>()
  const [frameRevision, setFrameRevision] = useState(0)
  const [stageState, setStageState] = useState<'loading' | 'ready' | 'recovering' | 'error'>('loading')
  const stageFrame = useRef<HTMLIFrameElement>(null)
  const activePort = useRef<MessagePort | undefined>(undefined)
  const watchdog = useRef<number | undefined>(undefined)
  const recoveryAttempts = useRef(0)
  const stageReady = useRef(false)
  const requestedMode = useRef<string | undefined>(undefined)
  const retryStage = (candidate: MessagePort, reason: string) => {
    if (activePort.current !== candidate || stageReady.current) return
    if (recoveryAttempts.current >= 2) {
      setStageState('error')
      return
    }
    recoveryAttempts.current += 1
    window.clearTimeout(watchdog.current)
    candidate.close()
    activePort.current = undefined
    stageReady.current = false
    setPort(undefined)
    setStageState('recovering')
    setFrameRevision((value) => value + 1)
    console.warn('Folia stage recreated after initialization failure', reason)
  }
  useEffect(() => () => {
    window.clearTimeout(watchdog.current)
    activePort.current?.close()
  }, [])
  useEffect(() => {
    if (port && stageFrame.current) return watchFrameRegions(stageFrame.current, port)
  }, [port])
  const p = s.prefs
  const relayActivity = !wallpaper && !studio && (p.foliaAutoHide || p.cursorMode === 'idle')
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
  const autoAiKey = useRef('')
  useEffect(() => {
    if (!send || preview || studio || wallpaper || !s.playing || !song || !p.foliaAiEnabled) return
    const timedEntries = lyricSegmentEntries(s.lines)
    const task = p.foliaAiAutoSegmentation && timedEntries.length > 0 && !(p.lyricSegments?.[song.id]?.length)
      ? 'segmentation'
      : p.foliaAiAutoTheme && !p.songThemes?.[song.id]
        ? 'theme'
        : undefined
    if (!task) return
    const key = `${song.id}:${s.session}:${task}`
    if (autoAiKey.current === key) return
    autoAiKey.current = key
    const jobId = crypto.randomUUID()
    void window.light.send({ type: 'foliaAiGenerate', task, track: song.id, jobId }).then((raw) => {
      let value: import('../../../../shared/foliaAi').FoliaAiReply | undefined
      try { value = JSON.parse(raw) as import('../../../../shared/foliaAi').FoliaAiReply } catch { return }
      if (!value?.ok) return
      if (task === 'segmentation' && value.lines) {
        const rows = timedEntries.flatMap((entry, index) => {
          const cuts = segmentCuts(entry.line.text, value.lines?.[index] ?? [])
          return cuts ? [{
            startMs: Math.round(entry.line.time * 1000),
            textDigest: lyricTextDigest(entry.line.text),
            occurrence: entry.occurrence,
            voice: 'lead' as const,
            cuts,
            source: 'accepted-ai' as const
          }] : []
        })
        if (rows.length === timedEntries.length) {
          send({ type: 'settings', patch: { lyricSegments: { ...s.prefs.lyricSegments, [song.id]: rows } } })
        }
      } else if (task === 'theme' && value.theme) {
        send({ type: 'saveSongTheme', track: song.id, apply: false, theme: value.theme })
      }
    }).catch(() => undefined)
  }, [send, preview, studio, wallpaper, s.playing, s.session, s.lines, s.prefs.foliaAiEnabled, s.prefs.foliaAiAutoSegmentation, s.prefs.foliaAiAutoTheme, s.prefs.lyricSegments, s.prefs.songThemes, song])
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
  const kind = useMemo(() => studio ? 'timed' : content ?? foliaContent(s.lines), [s.lines, studio, content])
  const needsTitle = kind === 'empty' || kind === 'reading'
  const placeholder = useMemo(
    () => needsTitle ? foliaPlaceholder(song?.title, song?.artist, song?.album) : undefined,
    [needsTitle, song?.title, song?.artist, song?.album]
  )
  const stageDuration = placeholder?.duration ?? duration
  const stageTime = placeholder ? (still ? 2 : Math.max(0, time) % placeholder.duration) : time + p.offset
  const roman = !placeholder && p.romaji && !p.translation && !(p.furigana && s.lines.some((line) => line.furigana?.length))
  const segmented = useMemo(
    () => song?.id ? applyLyricSegments(s.lines, p.lyricSegments?.[song.id] ?? []) : s.lines,
    [s.lines, p.lyricSegments, song?.id]
  )
  const lines = useMemo(
    () => placeholder?.lines ?? timeline(segmented, duration, p.translation, roman).lines,
    [placeholder, segmented, duration, p.translation, roman]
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
        duration: stageDuration,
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
        subtitleOverlayLayout: placeholder || lines.some((l) => l[track]) ? track + '|only' : track,
        analysis: p.foliaBeatPulse && !preview && !studio && !wallpaper && s.autoMix?.session === s.session ? s.autoMix.analysis : undefined,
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
    placeholder,
    paused,
    stageDuration,
    roman,
    preview,
    studio,
    p.foliaBeatPulse,
    s.session,
    s.autoMix?.session,
    s.autoMix?.analysis
  ])
  // Send an anchor immediately after a style change, even with a paused clock.
  useEffect(() => {
    if (!port) return
    const bins = !still && clock.session === s.session ? Uint8Array.from(clock.bins) : new Uint8Array(0)
    port.postMessage(
      {
        session: s.session,
        buffering: clock.session !== s.session || !!clock.buffering,
        time: stageTime,
        mediaTime: time,
        speed: p.speed,
        paused,
        sent: Date.now(),
        bins,
        bands: levels(bins),
        ...(previewDuration ? { previewDuration } : {})
      },
      [bins.buffer]
    )
  }, [port, clock, s.session, time, stageTime, p.style, p.speed, paused, still, previewDuration])
  return (
    <iframe
      ref={stageFrame}
      className="folia"
      data-content={studio ? undefined : kind}
      data-stage-state={stageState}
      style={{ opacity: profile?.opacity ?? 1 }}
      key={frameRevision}
      src={`light://folia/index.html?frame=${frameRevision}`}
      aria-label="Folia"
      tabIndex={-1}
      sandbox="allow-scripts allow-same-origin"
      onLoad={(e) => {
        const { port1, port2 } = new MessageChannel()
        window.clearTimeout(watchdog.current)
        activePort.current?.close()
        activePort.current = port1
        stageReady.current = false
        setStageState('loading')
        port1.addEventListener('message', ({ data }) => {
          if (activePort.current !== port1) return
          if (data?.stageStatus === 'loading') {
            if (requestedMode.current === data.mode && stageReady.current) return
            requestedMode.current = data.mode
            stageReady.current = false
            setStageState('loading')
            window.clearTimeout(watchdog.current)
            watchdog.current = window.setTimeout(() => {
              if (!stageReady.current) retryStage(port1, 'style-timeout')
            }, 5000)
          } else if (data?.stageStatus === 'ready') {
            stageReady.current = true
            requestedMode.current = data.mode
            recoveryAttempts.current = 0
            window.clearTimeout(watchdog.current)
            setStageState('ready')
          } else if (data?.stageStatus === 'error') {
            retryStage(port1, data.reason || 'unknown')
          }
        })
        port1.start()
        e.currentTarget.contentWindow?.postMessage('lightmusic-stage', 'light://folia', [port2])
        setPort(port1)
        watchdog.current = window.setTimeout(() => {
          if (!stageReady.current) retryStage(port1, 'timeout')
        }, 5000)
      }}
    />
  )
}
