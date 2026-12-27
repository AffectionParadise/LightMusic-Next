import { BusyIcon } from '../../ui/BusyIcon'
import { handwritingModes } from '../../../../shared/foliaPresentation'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import { watchFrameRegions } from './frameHintRegions'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Info, RotateCcw, Save, Check } from 'lucide-react'
import { Icon, PlaybackToggleIcon } from '../../ui/Controls'
import { effectProfile, tunePatch, type EffectProfile } from '../../../../shared/effectProfiles'
import { parseLyric } from '../../../../core/lyrics'
import { active, defaults, type State } from '../../../../shared/model'
import catalog from '../../../../shared/catalog.json'
import type { Theme } from '../../../../core/theme'
import { Folia } from './Folia'
import { Lyrics } from './lyrics'
import { readRegularDraft, regularSettings } from '../../../../shared/regularLyrics'
import { handwriting } from './handwriting'
import { ClearField } from '../../ui/Inputs'
import { ColorPicker } from '../../ui/ColorPicker'
import { useLayerClosing } from '../../ui/Popups'
import { watchReaderCover } from './readerCover'
import './studio.css'

const sample = parseLyric(
  '[00:00.00]LightMusic\n[00:04.00]夜空落下一颗星\n[00:08.00]Turn up the music\n[00:12.00]沿着节拍 慢慢靠近\n[00:16.00]Stay a little longer'
).map((line,i) => i===0 ? { ...line, sub: '轻音', providedRoman: 'Qing Yin' } : line)
const regularSample = [
  ['青い空', 'Aoi sora', '蓝色的天空', 'Blue sky'],
  ['白い雲', 'Shiroi kumo', '白云', 'White clouds'],
  ['小さな森', 'Chiisana mori', '小树林', 'A little forest'],
  ['春の雨', 'Haru no ame', '春雨', 'Spring rain'],
  ['夜の星', 'Yoru no hoshi', '夜晚的星星', 'Stars at night']
]

const samplePeriod = regularSample.length * 4

function RegularPreview({ s, en, start, duration, running, example, liveTime }: {
  s: State; en: boolean; start: number; duration: number; running: boolean; example: boolean; liveTime?: number
}) {
  // Live playback uses the same media clock as the player. An example or
  // audition with paused audio advances locally without seeking the song.
  const [time, tick] = useState(start)
  const still = useMotion(s.prefs).lyrics
  const cursor = useRef(start)
  const live = liveTime !== undefined
  const speed = s.prefs.speed
  useLayoutEffect(() => {
    if (liveTime !== undefined) cursor.current = liveTime
    else tick(cursor.current)
  }, [liveTime])
  useEffect(() => {
    if (!running || live) return
    let frame = 0
    let previous = 0
    let sampled = 0
    const advance = (at: number) => {
      if (previous) {
        cursor.current += (at - previous) * speed / 1000
        // Three copies keep identical neighbours on both sides. Rebase in
        // the middle of a phrase, after the last row animation has settled.
        if (example && cursor.current >= 2 * samplePeriod + 2.5)
          cursor.current = samplePeriod + cursor.current % samplePeriod
        else if (!example) cursor.current %= duration
      }
      previous = at
      if (!still || at - sampled >= 100) {
        sampled = at
        tick(cursor.current)
      }
      frame = requestAnimationFrame(advance)
    }
    function visible() {
      cancelAnimationFrame(frame)
      previous = 0
      if (!document.hidden) frame = requestAnimationFrame(advance)
    }
    visible()
    document.addEventListener('visibilitychange', visible)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [duration, running, still, example, live, speed])
  return <Lyrics s={s} en={en} time={liveTime ?? time} total={duration} preview={!live} studio open={() => {}} send={() => {}} set={() => {}} />
}

type Props = {
  focusSetting?: string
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
  stageReady,
  keywords
}: Props & { profile: EffectProfile; keywords: string; stageReady: boolean }) {
  const [enabled, play] = useState(true)
  // Opening a paused song still allows an audition. Once playback starts,
  // follow pauses and seeks until the user explicitly restarts the preview.
  const [audition, auditionWhilePaused] = useState(!s.playing)
  useLayoutEffect(() => {
    if (s.playing) auditionWhilePaused(false)
  }, [s.playing])
  const [fallback, setFallback] = useState('')
  const song = active(s)
  const timed = useMemo(() => s.lines.some((l) => l.time >= 0), [s.lines])
  const real = !!(song && timed && s.duration > 0)
  const regular = mode === 'normal'
  const pending = regular && !!song && !real && s.loadingLyrics
  const duration = real ? s.duration : regular ? 3 * samplePeriod : 20
  // Keep the studio surface and the user's pause choice through queue changes.
  // Restart only its clock, including when real timing replaces sample lyrics.
  const initial = { session: s.session, real, start: real ? time : regular ? samplePeriod + 8 : 0 }
  const [origin, remember] = useState(initial)
  if (origin.session !== s.session || origin.real !== real) remember(initial)
  const start = origin.start
  const followPlayer = regular && real && enabled && (s.playing || !audition)
  const running = !pending && enabled && (!followPlayer || s.playing)
  function togglePreview() {
    if (regular && real && !s.playing && !running) auditionWhilePaused(true)
    play(!running)
  }
  const demoDuet = regular && !!(profile.tuning?.regularLook as State['prefs']['regularLook'])?.duet
  const demo = useMemo(() => {
    if (real || pending) return []
    if (!regular) return sample
    const lines = Array.from({ length: regularSample.length * 3 }, (_, index) => {
      const [text, roman, zh, english] = regularSample[index % regularSample.length]
      const time = index * 4
      // Give the preview real timed syllables, including a sustained final
      // character. This also works when simulated highlighting is switched off.
      const timed = (phrase: string) => {
        const split = phrase.includes(' ') ? phrase.lastIndexOf(' ') + 1 : phrase.length - 1
        return [phrase.slice(0, split), phrase.slice(split)].map((text, i) => ({
          text, startTime: time + i * 2, endTime: time + (i + 1) * 2
        }))
      }
      const sub = en ? english : zh
      return { time, text, roman, sub, words: timed(text), romanWords: timed(roman), subWords: timed(sub) }
    })
    if (!demoDuet) return lines
    return lines.flatMap((line, i) => {
      if (i % regularSample.length === 0) return [line]
      const text = ['男：', '女：', '男：', '合：'][i % regularSample.length - 1]
      const time = line.time - 0.01
      return [{ time, text, words: [{ text, startTime: time, endTime: line.time }] }, line]
    })
  }, [en, regular, demoDuet, real, pending])
  const state = useMemo(
    () => ({
      ...s,
      playing: running,
      lines: real ? s.lines : demo,
      lyricGraphic: undefined,
      prefs: {
        ...s.prefs,
        style: mode,
        offset: regular && real ? s.prefs.offset : 0,
        speed: regular && real ? s.prefs.speed : 1,
        ...(regular && !real ? { lyricSegments: {} } : {}),
        ...(regular ? profile.tuning : { foliaProfiles: { [mode]: profile } }),
        ...(mode === 'tune' ? { ...tunePatch(profile), tuneKeywords: keywords } : {})
      }
    }),
    [s, running, real, mode, profile, keywords, demo, regular]
  )
  const spectrum = running ? bins : undefined
  const clock = useMemo(
    () => ({ session: s.session, time: start, duration, peak: 0, bins: spectrum ?? [] }),
    [s.session, start, duration, spectrum]
  )
  const action = running ? (en ? 'Pause preview' : '暂停预览') : en ? 'Play preview' : '继续预览'
  const title = fallback === mode
    ? en ? 'WebGL2 unavailable · Using Partita' : 'WebGL2 不可用，暂用「云阶」'
    : real || pending ? song.title : en ? 'Sample lyrics' : '示例歌词'
  return (
    <div className="fx-audition">
      {/* The preview can mount nested frames while the user edits a value. */}
      <div
        className="fx-screen"
        style={!regular && s.prefs.foliaColor === 'original' ? { backgroundColor: '#14141c' } : undefined}
        inert
      >
        {regular ? (
          <RegularPreview key={real || pending ? 'track' : 'example'} s={state} example={!real && !pending}
            start={real || pending ? time : samplePeriod + 8} liveTime={followPlayer || pending ? time : undefined}
            {...{ en, duration, running }} />
        ) : !stageReady ? <BusyIcon /> : <Folia
          s={state}
          theme={theme}
          coverColor=""
          time={start}
          duration={duration}
          preview={false}
          studio
          onPreviewFallback={setFallback}
          clock={clock}
        />}
      </div>
      <div className="fx-sample" data-running={running}>
        <button
          className="fx-play"
          disabled={pending}
          aria-label={action}
          data-tip={action}
          onClick={togglePreview}
        >
          <PlaybackToggleIcon playing={running} size={17} />
        </button>
        <span data-tip={title}>{title}</span>
        <small>{pending ? (en ? 'Loading lyrics…' : '正在加载歌词…') : followPlayer && running ? (en ? 'In sync' : '跟随播放') :
          running ? (en ? 'Live preview' : '实时预览') : en ? 'Paused' : '已暂停'}</small>
      </div>
    </div>
  )
}

export function EffectStudio(props: Props) {
  const { s, en, theme, mode, back, close } = props
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const style = catalog.styles.find((item) => item.id === mode)
  const name = en ? style?.en : style?.zh
  const p = s.prefs
  const motion = useMotion(p)
  const closing = useLayerClosing()
  const workspace = useRef<HTMLDivElement>(null)
  // IPC snapshots clone settings even when panel and ink bounds are
  // unchanged. Rebinding would uncover and repaint the entire reader.
  useLayoutEffect(() => {
    if (mode !== 'normal' || closing || !s.lines.length) return
    const dialog = workspace.current?.closest<HTMLElement>('.dialog')
    const list = document.querySelector<HTMLElement>('.playpage > .words[data-regular-reader] > .lyric-scroll')
    if (dialog && list) return watchReaderCover(dialog, list)
  }, [mode, closing, s.session, s.lines.length, p.style, p.fontSize, p.corners, p.regularLook.column,
    theme.id, theme.mode, theme.opacity])
  const [keywords, setKeywords] = useState(p.tuneKeywords)
  const [profile, update] = useState<EffectProfile>(() => ({
    ...(mode === 'normal' ? { tuning: regularSettings(p) } : p.foliaProfiles?.[mode]),
    ...(mode === 'tune'
      ? { tuning: { character: p.tuneCharacter, scene: p.tuneScene, keywordColors: p.tuneKeywordColors } }
      : {})
  }))
  const [revision, reset] = useState(0)
  const [ready, setReady] = useState(false)
  const [query, find] = useState('')
  const [hit, locate] = useState({ index: 0, count: 0 })
  const finder = () => workspace.current?.querySelector<HTMLInputElement>('.fx-finder input')
  const [error, fail] = useState(false)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'failed'>('idle')
  const saving = saveState === 'saving'
  const parameters = useRef<HTMLIFrameElement>(null)
  const resetting = useRef(false)
  useEffect(() => {
    if (ready && mode === 'normal' && props.focusSetting)
      channel.current?.postMessage({ focusSetting: props.focusSetting })
  }, [ready, mode, props.focusSetting])
  usePaneMotion(parameters, Number(ready), !ready || motion.overlays || p.powerSave)
  // A cold Nebbia program can block the compositor on disposal while the
  // driver is still linking. Start the studio GL surface after the controls'
  // entrance has settled. A quick return cancels the pending mount.
  const [stageReady, enableStage] = useState(mode !== 'nebbia')
  useEffect(() => {
    if (!ready || stageReady || closing) return
    let live = true
    const animations = parameters.current?.getAnimations().filter(a => a.id === 'pane-change') ?? []
    void Promise.allSettled(animations.map(a => a.finished)).then(() => {
      if (live) enableStage(true)
    })
    return () => { live = false }
  }, [ready, closing, stageReady])
  const [picker, pick] = useState<{ id: string; value: string; title: string; swatches?: string[] }>()
  const chosenColor = useRef<string | undefined>(undefined)
  const channel = useRef<MessagePort | null>(null)
  const backRef = useRef(back)
  backRef.current = back
  const stopRegions = useRef<() => void>(undefined)
  const stopInk = useRef<() => void>(undefined)
  function disconnect() {
    resetting.current = false
    stopInk.current?.()
    stopInk.current = undefined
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
    port1.onmessage = ({ data, ports }) => {
      if (channel.current !== port1) return
      if (data?.checkEditorFocus && ports[0]) {
        // Chromium can return focus to the host body when a nested preview
        // starts. Never redirect a click, Tab, an overlay or an inactive window.
        // The parent can still report the inspector as active while the
        // editor inside it has lost focus to its own document body.
        const active = document.activeElement
        const resume = document.hasFocus() && (active === document.body || active === frame) &&
          !resetting.current && frame.isConnected && !frame.closest('[inert]') &&
          !document.querySelector('dialog:modal, .popup-menu')
        if (resume && active !== frame) frame.focus({ preventScroll: true })
        ports[0].postMessage(resume && document.activeElement === frame)
        ports[0].close()
        return
      }
      // A readout can commit on blur just before Reset. Discard earlier
      // drafts until the inspector has replaced the values in place.
      if (resetting.current) {
        if (data?.failed || data?.resetDone) resetting.current = false
        if (!data?.failed) return
      }
      // Only the mounted handwriting inspector can request an action. Files and
      // model bytes stay in the host. Reset/Save never change the session.
      if (handwritingModes.includes(mode) && data?.inkAction) {
        if (data.inkAction === 'observe') {
          const report = () => port1.postMessage({ ink: handwriting.read() })
          stopInk.current ??= handwriting.subscribe(report)
          report()
          return
        }
        if (document.activeElement !== frame || frame.closest('[inert]') || !navigator.userActivation.isActive) return
        const { status } = handwriting.read()
        if (data.inkAction === 'unload' && status === 'ready') handwriting.unload()
        if (data.inkAction === 'load' && status !== 'ready' && status !== 'loading') void handwriting.load()
        return
      }
      if (data?.pickColor) {
        const { id, value, label, swatches } = data.pickColor
        const hex = (v: unknown): v is string => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v)
        if (typeof id !== 'string' || id.length > 64) return
        if (!hex(value) || typeof label !== 'string') {
          port1.postMessage({ colorField: id })
          return
        }
        chosenColor.current = undefined
        pick({ id, value, title: label.slice(0, 100),
          swatches: Array.isArray(swatches) ? [...new Set(swatches.slice(0, 11).filter(hex))] : undefined })
        return
      }
      if (mode === 'tune' && typeof data?.keywords === 'string' && data.keywords.length <= 192)
        setKeywords(data.keywords)
      if (data?.ready) setReady(true)
      if (data?.focusFinder) finder()?.select()
      if (Number.isSafeInteger(data?.matchIndex) && Number.isSafeInteger(data?.matchCount))
        locate({ index: data.matchIndex, count: data.matchCount })
      if (data?.failed) fail(true)
      if (data?.close) backRef.current()
      if (typeof data?.opacity === 'number' && data.opacity >= 0.1 && data.opacity <= 1)
        update((previous) => ({ ...previous, opacity: data.opacity }))
      if (data?.profile) {
        try {
          const safe = mode === 'normal' ? readRegularDraft(data.profile)
            : effectProfile(mode, JSON.parse(JSON.stringify(data.profile)))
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
      ...(mode === 'normal' ? { tracks: { translation: p.translation, romaji: p.romaji } } : {}),
      reduce: motion.reduce || p.powerSave,
      stillFeedback: motion.feedback,
      stillOverlays: motion.overlays,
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
    const inspector = channel.current
    if (!inspector || saving || error || !ready) return
    setSaveState('saving')
    const { port1, port2 } = new MessageChannel()
    let timer: number | undefined
    try {
      // Save the keyword text in the same transaction as the slider draft.
      // The preview channel may still have an unprocessed input message.
      const snapshot = await new Promise<{ profile: unknown; keywords?: string }>((resolve, reject) => {
        // A software-rendered preview can delay the inspector's message.
        timer = window.setTimeout(() => reject(Error('Inspector unavailable')), 8000)
        port1.onmessage = ({ data }) => resolve(data)
        inspector.postMessage({ readProfile: true }, [port2])
      })
      if (channel.current !== inspector) return
      const latest = mode === 'normal' ? readRegularDraft(snapshot.profile)
        : effectProfile(mode, JSON.parse(JSON.stringify(snapshot.profile)))
      if (!latest) throw Error('Invalid effect profile')
      const result = mode === 'normal'
        ? await window.light.send({ type: 'settings', patch: { ...latest.tuning, ...(use ? { style: mode } : {}) } })
        : await window.light.send({
            type: 'effectProfile',
            mode,
            ...(mode === 'tune' ? { keywords: snapshot.keywords } : {}),
            payload: JSON.stringify(latest)
          })
      if (result) throw Error(result)
      if (channel.current !== inspector) return
      if (mode !== 'normal' && use && p.style !== mode) {
        const message = await window.light.send({ type: 'settings', patch: { style: mode } })
        if (message) throw Error(message)
      }
      if (channel.current !== inspector) return
      setSaveState('idle')
      if (use) close()
      else back()
    } catch {
      // A failed write does not invalidate the inspector or its draft.
      if (channel.current === inspector) setSaveState('failed')
    } finally {
      window.clearTimeout(timer)
      port1.close()
    }
  }
  return (
    <div className="fx-workspace" ref={workspace} data-mode={mode} onKeyDown={(event) => {
      if (mode !== 'normal' && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        finder()?.select()
      }
    }}>
      {picker && (
        <ColorPicker {...picker} en={en}
          change={(color) => { chosenColor.current = color }}
          close={() => {
            channel.current?.postMessage({ colorField: picker.id, color: chosenColor.current })
            pick(undefined)
          }} />
      )}
      <div className="fx-toolbar">
        <button
          className="fx-back"
          autoFocus
          onClick={back}
          aria-label={cn('返回歌词样式', 'Back to styles')}
        >
          <Icon name="back" size={18} />
          <span>{cn('歌词样式', 'Lyric styles')}</span>
        </button>
        <h2 data-tip={name}>{name}</h2>
        <span className="fx-family">{mode === 'normal' ? 'LightMusic' : mode.startsWith('mod:') ? 'Folium' : 'Folia'}</span>
        <button
          className="fx-reset"
          disabled={saving || (!ready && !error)}
          onClick={() => {
            setSaveState('idle')
            find('')
            const resetProfile = mode === 'normal' ? { tuning: regularSettings(defaults) } : mode === 'tune'
              ? { tuning: { character: 'original', scene: 'auto', keywordColors: true } }
              : {}
            if (mode === 'tune') setKeywords(defaults.tuneKeywords)
            update(resetProfile)
            if (!error && channel.current) {
              resetting.current = true
              channel.current.postMessage({ resetProfile, keywords: defaults.tuneKeywords })
              return
            }
            disconnect()
            reset((n) => n + 1)
            setReady(false)
            fail(false)
          }}
        >
          <RotateCcw size={15} aria-hidden />
          {cn('恢复默认', 'Reset')}
        </button>
        <button
          className="fx-close"
          data-tip={cn('关闭', 'Close')}
          aria-label={cn('关闭', 'Close')}
          onClick={close}
        >
          <Icon name="close" size={17} />
        </button>
      </div>
      <div className="fx-columns">
        <Preview {...props} profile={profile} keywords={keywords} stageReady={stageReady}
          key={mode === 'normal' ? s.session : mode} />
        <div className="fx-parameters">
          {mode !== 'normal' && (
            <div className="fx-finder">
              <ClearField searchIcon="search" disabled={!ready || error}
                aria-label={cn('查找参数', 'Find a control')} placeholder={cn('查找参数', 'Find a control')}
                clearLabel={cn('清除参数搜索', 'Clear control search')} value={query}
                change={text => {
                  find(text)
                  channel.current?.postMessage({ findParameter: text })
                }}
                onKeyDown={event => {
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing || !query.trim()) return
                  event.preventDefault()
                  channel.current?.postMessage({ findParameter: query, step: event.shiftKey ? -1 : 1 })
                }} />
              <button type="button" disabled={!ready || error || (!!query.trim() && !hit.count)} aria-live="polite"
                aria-label={query.trim() ? cn('下一处匹配', 'Next match') + ' ' + hit.index + '/' + hit.count : cn('查找参数', 'Find a control')}
                data-tip={cn('回车定位下一项，Shift + 回车定位上一项', 'Enter for next, Shift + Enter for previous')}
                onClick={() => query.trim() ? channel.current?.postMessage({ findParameter: query, step: 1 }) : finder()?.focus()}>
                {query.trim() ? hit.index + ' / ' + hit.count : 'Ctrl F'}
              </button>
            </div>
          )}
          <iframe
            ref={parameters}
            data-ready={ready || undefined}
            aria-label={cn('效果参数', 'Effect controls')}
            key={revision}
            src="light://folia/index.html#controls"
            sandbox="allow-scripts allow-same-origin"
            onLoad={(e) => connect(e.currentTarget)}
          />
          {!ready && !error && <small><BusyIcon />{cn('正在载入参数…', 'Loading controls…')}</small>}
        </div>
      </div>
      <div className="fx-actions" aria-busy={saving} data-save={saveState}>
        <small role="status">
          {saving ? <BusyIcon /> : <Info size={15} aria-hidden />}
          <span>
            {error ? cn('无法读取参数，请重新加载。', 'Could not load settings. Reopen this effect.')
              : saving ? cn('正在保存参数…', 'Saving settings…')
              : saveState === 'failed' ? cn('保存失败，参数已保留。请重试。', 'Could not save. Your changes are kept. Try again.')
              : mode === 'normal' ? cn('进阶调整仅用于普通歌词。预览不会改变当前播放。', 'Advanced controls apply to Normal lyrics only. Preview leaves playback unchanged.')
              : cn('预览不影响当前播放，保存后仅应用于此效果。', 'Preview leaves playback unchanged. Settings apply only to this effect.')}
          </span>
        </small>
        {p.style !== mode && (
          <button className="pill" disabled={!ready || error || saving} onClick={() => void save(false)}>
            <Save size={15} aria-hidden="true" />
            {cn('仅保存', 'Save only')}
          </button>
        )}
        <button className="pill primary" disabled={!ready || error || saving} onClick={() => void save(true)}>
          <Check size={16} aria-hidden />
          {p.style === mode ? cn('保存', 'Save') : cn('保存并使用', 'Save and use')}
        </button>
      </div>
    </div>
  )
}
