import { BusyIcon } from '../../ui/BusyIcon'
import { useMotion } from '../../lib/useMotion'
import { watchFrameRegions } from './frameHintRegions'
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, RotateCcw, Pause, Play, Save, Check } from 'lucide-react'
import { effectProfile, tunePatch, type EffectProfile } from '../../../../shared/effectProfiles'
import { parseLyric } from '../../../../core/lyrics'
import { active, defaults, type State } from '../../../../shared/model'
import catalog from '../../../../shared/catalog.json'
import type { Theme } from '../../../../core/theme'
import { Folia } from './Folia'
import './studio.css'

const sample = parseLyric(
  '[00:00.00]LightMusic\n[00:04.00]夜空落下一颗星\n[00:08.00]Turn up the music\n[00:12.00]沿着节拍 慢慢靠近\n[00:16.00]Stay a little longer'
)
type Props = {
  s: State
  en: boolean
  theme: Theme
  mode: string
  back: () => void
  close: () => void
  time: number
  bins: number[]
}
function Preview({
  s,
  en,
  mode,
  theme,
  time,
  profile,
  bins,
  keywords
}: Props & { profile: EffectProfile; keywords: string }) {
  const [running, play] = useState(true)
  const [position, seek] = useState(0)
  const song = active(s)
  const real = !!(song && s.lines.some((l) => l.time >= 0) && s.duration > 0)
  const duration = real ? s.duration : 20
  const [start] = useState(real ? time : 0)
  useEffect(() => {
    if (!running) return
    let then = performance.now()
    const handle = setInterval(() => {
      const now = performance.now()
      const delta = (now - then) / 1000
      then = now
      seek((t) => t + delta)
    }, 125)
    return () => clearInterval(handle)
  }, [running])
  const state = {
    ...s,
    playing: running,
    lines: real ? s.lines : sample,
    prefs: {
      ...s.prefs,
      style: mode,
      offset: 0,
      speed: 1,
      foliaProfiles: { [mode]: profile },
      ...(mode === 'tune' ? { ...tunePatch(profile), tuneKeywords: keywords } : {})
    }
  }
  const at = (start + position) % duration
  return (
    <div className="fx-audition">
      {/* The preview can mount nested frames while the user edits a value. */}
      <div className="fx-screen" inert>
        <Folia
          s={state}
          theme={theme}
          coverColor=""
          time={at}
          duration={duration}
          preview={false}
          clock={{ session: s.session, time: at, duration, peak: 0, bins }}
        />
      </div>
      <div className="fx-sample">
        <button
          className="btn"
          aria-label={running ? (en ? 'Pause preview' : '暂停预览') : en ? 'Play preview' : '继续预览'}
          onClick={() => play(!running)}
        >
          {running ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <span>{real ? song?.title : en ? 'Sample lyrics' : '示例歌词'}</span>
        <small>{en ? 'Preview' : '实时预览'}</small>
      </div>
    </div>
  )
}

export function EffectStudio(props: Props) {
  const { s, en, theme, mode, back, close } = props
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const style = catalog.styles.find((item) => item.id === mode)
  const p = s.prefs
  const motion = useMotion(p)
  const [keywords, setKeywords] = useState(p.tuneKeywords)
  const [profile, update] = useState<EffectProfile>(() => ({
    ...p.foliaProfiles?.[mode],
    ...(mode === 'tune'
      ? { tuning: { character: p.tuneCharacter, scene: p.tuneScene, keywordColors: p.tuneKeywordColors } }
      : {})
  }))
  const [revision, reset] = useState(0)
  const [ready, setReady] = useState(false)
  const [error, fail] = useState(false)
  const channel = useRef<MessagePort | null>(null)
  const backRef = useRef(back)
  backRef.current = back
  const stopRegions = useRef<() => void>(undefined)
  function disconnect() {
    stopRegions.current?.()
    stopRegions.current = undefined
    channel.current?.close()
    channel.current = null
  }
  useEffect(() => disconnect, [])
  function connect(frame: HTMLIFrameElement) {
    const { port1, port2 } = new MessageChannel()
    disconnect()
    channel.current = port1
    port1.onmessage = ({ data }) => {
      if (channel.current !== port1) return
      if (mode === 'tune' && typeof data?.keywords === 'string' && data.keywords.length <= 192)
        setKeywords(data.keywords)
      if (data?.ready) setReady(true)
      if (data?.failed) fail(true)
      if (data?.close) backRef.current()
      if (data?.profile) {
        try {
          const safe = effectProfile(mode, JSON.parse(JSON.stringify(data.profile)))
          if (safe) update(safe)
          else fail(true)
        } catch {
          fail(true)
        }
      }
    }
    frame.contentWindow?.postMessage('lightmusic-stage', 'light://folia', [port2])
    stopRegions.current = watchFrameRegions(frame, port1)
    port1.postMessage({
      mode,
      profile,
      ...(mode === 'tune' ? { keywords } : {}),
      reduce: motion.reduce || p.powerSave,
      stillFeedback: motion.feedback,
      corners: p.corners,
      language: en ? 'en' : 'zh-CN',
      isDaylight: theme.mode === 'LIGHT',
      theme: {
        primaryColor: theme.colors.textPrimary,
        secondaryColor: theme.colors.textPrimary,
        accentColor: theme.colors.accent,
        backgroundColor: theme.background,
        fontStyle: 'sans',
        animationIntensity: 'normal'
      }
    })
  }
  async function save(use: boolean) {
    try {
      const result = await window.light.send({
        type: 'effectProfile',
        mode,
        ...(mode === 'tune' ? { keywords } : {}),
        payload: JSON.stringify(profile)
      })
      if (result) throw Error(result)
      if (use && p.style !== mode) await window.light.send({ type: 'settings', patch: { style: mode } })
      if (use) close()
      else back()
    } catch {
      fail(true)
    }
  }
  return (
    <div className="fx-workspace">
      <header>
        <button className="btn" autoFocus onClick={back} aria-label={cn('返回歌词样式', 'Back to styles')}>
          <ChevronLeft />
        </button>
        <b>{en ? style?.en : style?.zh}</b>
        <small>{mode.startsWith('mod:') ? 'Folium' : 'Folia'}</small>
        <button
          className="fx-reset"
          onClick={() => {
            disconnect()
            if (mode === 'tune') setKeywords(defaults.tuneKeywords)
            update(
              mode === 'tune'
                ? { tuning: { character: 'original', scene: 'auto', keywordColors: true } }
                : {}
            )
            reset((n) => n + 1)
            setReady(false)
            fail(false)
          }}
        >
          <RotateCcw size={14} />
          {cn('恢复默认', 'Reset')}
        </button>
      </header>
      <div className="fx-columns">
        <Preview {...props} profile={profile} keywords={keywords} key={s.session} />
        <div className="fx-parameters">
          <iframe
            aria-label={cn('效果参数', 'Effect controls')}
            key={revision}
            src="light://folia/index.html#controls"
            sandbox="allow-scripts allow-same-origin"
            onLoad={(e) => connect(e.currentTarget)}
          />
          {!ready && !error && <small><BusyIcon />{cn('正在载入参数…', 'Loading controls…')}</small>}
        </div>
      </div>
      <footer>
        <small role="status">
          {error
            ? cn('无法读取或保存参数，请重试。', 'Could not load or save settings.')
            : cn(
                '只调整此效果，预览不影响播放。',
                'Changes apply only to this effect. Playback is unaffected.'
              )}
        </small>
        {p.style !== mode && (
          <button className="pill" disabled={!ready || error} onClick={() => void save(false)}>
            <Save size={15} aria-hidden="true" />
            {cn('仅保存', 'Save only')}
          </button>
        )}
        <button className="pill primary" disabled={!ready || error} onClick={() => void save(true)}>
          <Check size={15} />
          {p.style === mode ? cn('保存', 'Save') : cn('保存并使用', 'Save and use')}
        </button>
      </footer>
    </div>
  )
}
