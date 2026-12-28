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

// 各轮之间留出一段间奏，便于在空队列中预览紧凑间奏和恢复跟随。
const samplePeriod = (regularSample.length + 1) * 4

function RegularPreview({ s, en, start, duration, running, example, liveTime }: {
  s: State; en: boolean; start: number; duration: number; running: boolean; example: boolean; liveTime?: number
}) {
  // 实际播放沿用播放器媒体时钟。示例或暂停时的试听用本地时钟推进，不跳转歌曲。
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
        // 三份副本保证两侧相邻内容一致。末行动画结束后在乐句中段重设基准。
        if (example && cursor.current >= 2 * samplePeriod + 2.5)
          cursor.current = samplePeriod + cursor.current % samplePeriod
        else if (!example && duration > 0) cursor.current %= duration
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
  // 暂停曲目也能试听。开始播放后跟随暂停和跳转，直到用户主动重启预览。
  const [audition, auditionWhilePaused] = useState(!s.playing)
  useLayoutEffect(() => {
    if (s.playing) auditionWhilePaused(false)
  }, [s.playing])
  const [fallback, setFallback] = useState('')
  const song = active(s)
  const timed = useMemo(() => s.lines.some((l) => l.time >= 0), [s.lines])
  const regular = mode === 'normal'
  const length = s.duration || (regular ? song?.duration : 0) || 0
  const plain = regular && !!song && s.lines.length > 0 && !timed
  const real = plain || !!(song && timed && (length > 0 || regular))
  const pending = regular && !!song && !real && s.loadingLyrics
  const duration = real ? length : regular ? 3 * samplePeriod : 20
  // 切换队列时保留工作室和用户暂停选择，仅重启时钟，真实时间轴替换示例歌词时同样处理。
  const initial = { session: s.session, real, start: real ? time : regular ? samplePeriod + 8 : 0 }
  const [origin, remember] = useState(initial)
  if (origin.session !== s.session || origin.real !== real) remember(initial)
  const start = origin.start
  const followPlayer = regular && real && enabled && (s.playing || !audition)
  const running = !plain && !pending && enabled && (!followPlayer || s.playing)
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
      const time = (index + Math.floor(index / regularSample.length)) * 4
      // 预览使用含末字长音的真实逐音节时序，关闭模拟高亮后仍可用。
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
  const action = plain ? (en ? 'Untimed lyrics · scroll to read' : '无时间轴，可滚动阅读')
    : running ? (en ? 'Pause preview' : '暂停预览') : en ? 'Play preview' : '继续预览'
  const title = fallback === mode
    ? en ? 'WebGL2 unavailable · Using Partita' : 'WebGL2 不可用，暂用「云阶」'
    : real || pending ? song.title : en ? 'Sample lyrics' : '示例歌词'
  return (
    <div className="fx-audition">
      {/* 编辑数值时预览可能挂载嵌套帧。 */}
      <div
        className="fx-screen"
        style={!regular && s.prefs.foliaColor === 'original' ? { backgroundColor: '#14141c' } : undefined}
        inert={!regular}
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
          disabled={pending || plain}
          aria-label={action}
          data-tip={action}
          onClick={togglePreview}
        >
          <PlaybackToggleIcon playing={running} size={17} />
        </button>
        <span data-tip={title}>{title}</span>
        <small>{plain ? action : pending ? (en ? 'Loading lyrics…' : '正在加载歌词…') : followPlayer && running ? (en ? 'In sync' : '跟随播放') :
          running ? (en ? 'Live preview' : '实时预览') : en ? 'Paused' : '已暂停'}</small>
      </div>
    </div>
  )
}

export function EffectStudio(props: Props) {
  const { s, en, theme, mode, back, close } = props
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const style = catalog.styles.find((item) => item.id === mode)
  const name = mode === 'normal' ? cn('普通歌词参数', 'Normal lyrics') : en ? style?.en : style?.zh
  const p = s.prefs
  const motion = useMotion(p)
  const closing = useLayerClosing()
  const workspace = useRef<HTMLDivElement>(null)
  // 即使面板和字形边界不变，跨进程快照也会克隆设置。重新绑定会暴露并重绘整个阅读器。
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
  const [canReturn, allowReturn] = useState(false)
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
  // Nebbia 冷启动中驱动可能仍在链接，释放会阻塞合成。待控件入场完成再启动图形表面，快速返回则取消挂载。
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
    allowReturn(false)
    port1.onmessage = ({ data, ports }) => {
      if (channel.current !== port1) return
      if (data?.checkEditorFocus && ports[0]) {
        // 嵌套预览启动时焦点可能回到宿主主体。不得重定向点击、Tab、浮层或非活动窗口的焦点。父级仍显示检查器活动时，
        // 内部编辑器也可能已失焦。
        const active = document.activeElement
        const resume = document.hasFocus() && (active === document.body || active === frame) &&
          !resetting.current && frame.isConnected && !frame.closest('[inert]') &&
          !document.querySelector('dialog:modal, .popup-menu')
        if (resume && active !== frame) frame.focus({ preventScroll: true })
        ports[0].postMessage(resume && document.activeElement === frame)
        ports[0].close()
        return
      }
      // 重置前读数可能因失焦提交，检查器原位替换数值前丢弃旧草稿。
      if (resetting.current) {
        if (data?.failed || data?.resetDone) resetting.current = false
        if (!data?.failed) return
      }
      // 仅已挂载的手写检查器可请求操作。文件和模型数据留在宿主，重置和保存不改变会话。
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
      if (mode === 'normal' && typeof data?.canReturn === 'boolean') allowReturn(data.canReturn)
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
      // 关键词与滑块草稿同一事务保存，预览通道中可能仍有未处理的输入。
      const snapshot = await new Promise<{ profile: unknown; keywords?: string }>((resolve, reject) => {
        // 软件渲染预览可能延迟检查器消息。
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
      // 写入失败后保留检查器和草稿。
      if (channel.current === inspector) setSaveState('failed')
    } finally {
      window.clearTimeout(timer)
      port1.close()
    }
  }
  return (
    <div className="fx-workspace" ref={workspace} data-mode={mode} onKeyDown={(event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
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
            locate({ index: 0, count: 0 })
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
        <div className="fx-parameters" onFocusCapture={event => {
          // 矮窗口一次放不下预览和参数。聚焦查找或面板时让出整个可编辑区。
          if (mode === 'normal') event.currentTarget.scrollIntoView({ block: 'nearest' })
        }}>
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
              {query.trim() ? hit.index + ' / ' + hit.count : s.windowing?.platform === 'darwin' ? '⌘ F' : 'Ctrl F'}
            </button>
            {mode === 'normal' && (
              <button type="button" className="fx-return" disabled={!canReturn || !ready || error}
                aria-label={cn('回到参数顶部', 'Back to top of controls')}
                data-tip={cn('回到参数顶部', 'Back to top of controls')}
                onClick={() => channel.current?.postMessage({ returnToTop: true })}>
                <Icon name="backToTop" size={17} />
              </button>
            )}
          </div>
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
        <small role="status" data-optional={(mode === 'normal' && !error && saveState === 'idle') || undefined}>
          {saving ? <BusyIcon /> : <Info size={15} aria-hidden />}
          <span>
            {error ? cn('无法读取参数，请重新加载。', 'Could not load settings. Reopen this effect.')
              : saving ? cn('正在保存参数…', 'Saving settings…')
              : saveState === 'failed' ? cn('保存失败，参数已保留。请重试。', 'Could not save. Your changes are kept. Try again.')
              : mode === 'normal' ? cn('预览不影响播放，保存后生效。', 'Preview only. Save to apply changes.')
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
