import { BusyIcon } from '../../ui/BusyIcon'
import { handwritingModes } from '../../../../shared/foliaPresentation'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import { verticalWheel, wheelPixels } from '../../lib/wheel'
import { watchFrameRegions } from './frameHintRegions'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Info, RotateCcw, Save, Check } from 'lucide-react'
import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { effectProfile, type EffectProfile } from '../../../../shared/effectProfiles'
import { active, defaults } from '../../../../shared/model'
import catalog from '../../../../shared/catalog.json'
import { readRegularDraft, regularSettings } from '../../../../shared/regularLyrics'
import { handwriting } from './handwriting'
import { ClearField } from '../../ui/Inputs'
import { ColorPicker } from '../../ui/ColorPicker'
import { useLayerClosing } from '../../ui/Popups'
import { useOverflowHint } from '../../ui/Tooltip'
import { watchReaderCover } from './readerCover'
import { SongTiming, useTimingDraft } from './SongTiming'
import './studio.css'
import { type Props, Preview, sample } from './EffectPreview'
import { PvEditor, type PvLaunch } from './PvEditor'

export function EffectStudio(props: Props) {
  const { s, en, theme, mode, back, close } = props
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const style = catalog.styles.find((item) => item.id === mode)
  const name = mode === 'normal' ? cn('普通歌词参数', 'Normal lyrics') : en ? style?.en : style?.zh
  const nameHint = useOverflowHint(name || '')
  const p = s.prefs
  const motion = useMotion(p)
  const timing = useTimingDraft(s, mode === 'normal')
  const closing = useLayerClosing()
  const workspace = useRef<HTMLDivElement>(null)
  const initialBackFocus = useRef(true)
  // 只保留当前参数连接尚未消费的交接。用户在宿主里继续操作后，即使焦点又回到空白处也作废。
  const focusGrant = useRef<{ port: MessagePort; pressedAt: number } | null>(null)
  const lastHostAction = useRef(0)
  const cancelReturn = useRef<() => void>(undefined)
  // 消息可能晚于用户下一次操作才抵达。子帧与宿主各自以文档创建为时间原点，
  // 统一到同一时基后只比较先后。预览把焦点退回主体不算用户选择了其他控件。
  function interruptEntry(event: { timeStamp: number; target: EventTarget }) {
    if (event.target === parameters.current) return
    lastHostAction.current = Math.max(lastHostAction.current, performance.timeOrigin + event.timeStamp)
    revokeGrant()
  }
  function currentEntry(pressedAt: unknown) {
    return typeof pressedAt === 'number' && Number.isFinite(pressedAt) && pressedAt > lastHostAction.current
  }
  function revokeGrant() {
    focusGrant.current = null
    cancelReturn.current?.()
  }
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
  // 同一参数帧重载时会建立新端口。就绪属于收到回执的连接，不能沿用上次的布尔状态。
  const [readyPort, setReadyPort] = useState<MessagePort | null>(null)
  const ready = readyPort !== null
  const [query, find] = useState('')
  const [canReturn, allowReturn] = useState(false)
  const [hit, locate] = useState({ index: 0, count: 0 })
  const pendingFind = useRef(false)
  useLayoutEffect(() => {
    if (timing.expanded || !pendingFind.current) return
    pendingFind.current = false
    if (!closing) workspace.current?.querySelector<HTMLInputElement>('.fx-finder input')?.select()
  }, [timing.expanded, closing])
  const finder = () => {
    const field = workspace.current?.querySelector<HTMLInputElement>('.fx-finder input')
    // 从校时切回查找仅对齐工具栏。从预览或参数帧发起查找时才让出整个可编辑区。
    const target = document.activeElement?.closest('.fx-track-adjust, .fx-track-clock')
      ? '.fx-finder' : '.fx-parameters'
    workspace.current?.querySelector(target)?.scrollIntoView({ block: 'nearest' })
    if (!field || field.closest('[inert]')) {
      pendingFind.current = true
      timing.show(false)
      return
    }
    return field
  }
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
  const returnButton = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const button = returnButton.current
    const frame = parameters.current
    if (!button || !frame || !readyPort || closing || error) return
    // 工具栏在参数文档外。即使已滚至顶部、按钮禁用，反向滚动仍交给当前面板。
    const wheel = (event: WheelEvent) => {
      if (channel.current !== readyPort || !verticalWheel(event)) return
      event.preventDefault()
      // 极矮窗口可能只露出查找栏，完全被裁掉的内嵌页会暂停滚动通知。已有可见内容时保持外层位置。
      revealParameters(true)
      readyPort.postMessage({ parameterWheel: wheelPixels(event, frame.clientHeight) })
    }
    button.addEventListener('wheel', wheel, { passive: false })
    return () => button.removeEventListener('wheel', wheel)
  }, [readyPort, closing, error])
  const appearance = useMemo(() => ({
    corners: p.corners,
    cardMaterial: p.cardMaterial,
    cardTint: p.cardTint,
    isDaylight: theme.mode === 'LIGHT',
    theme: {
      primaryColor: theme.colors.textPrimary,
      secondaryColor: theme.colors.textPrimary,
      accentColor: theme.colors.accent,
      backgroundColor: theme.background,
      fontStyle: 'sans',
      animationIntensity: 'normal'
    }
  }), [p.corners, p.cardMaterial, p.cardTint, theme.mode, theme.colors.textPrimary, theme.colors.accent, theme.background])
  const sentAppearance = useRef<typeof appearance | undefined>(undefined)
  // 加载模组时端口尚未监听后续消息。就绪后补发最新外观，不覆盖编辑器内的草稿。
  useLayoutEffect(() => {
    if (!ready || !channel.current || sentAppearance.current === appearance) return
    channel.current.postMessage({ appearance })
    sentAppearance.current = appearance
  }, [ready, appearance])
  const searchId = useRef(0)
  function revealParameters(onlyIfHidden = false) {
    const frame = parameters.current
    const columns = frame?.closest('.fx-columns')
    if (!frame || !columns) return
    if (onlyIfHidden && frame.getBoundingClientRect().top < columns.getBoundingClientRect().bottom) return
    frame.closest('.fx-parameters')?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }
  function search(text: string, step?: number) {
    // 窄窗的预览和参数共用外层滚动区。确认输入或点击完成后再对齐，避免按下时移走按钮。
    if (text.trim()) revealParameters()
    channel.current?.postMessage({ findParameter: text, step, searchId: ++searchId.current })
  }
  useLayoutEffect(() => {
    const frame = workspace.current?.querySelector('.fx-parameters iframe')
    if (!ready || !frame) return
    let previous = frame.getBoundingClientRect()
    const resize = new ResizeObserver(() => {
      const size = frame.getBoundingClientRect()
      const changed = previous.width !== size.width || previous.height !== size.height
      previous = size
      // 输入焦点已交给参数控件时，不能因换行或展开而把用户带回上次查找的位置。
      const field = workspace.current?.querySelector<HTMLInputElement>('.fx-finder input')
      if (!changed || !frame.parentElement?.contains(document.activeElement)) return
      if (!field?.value.trim() || field !== document.activeElement) {
        revealParameters(true)
        return
      }
      revealParameters()
      channel.current?.postMessage({ alignSearch: searchId.current })
    })
    resize.observe(frame)
    return () => resize.disconnect()
  }, [ready])
  const pvTrack = mode === 'mod:visualizer-kinetic:kinetic' ? active(s) : undefined
  const track = pvTrack?.id
  const currentPv = useRef(track)
  currentPv.current = track
  const [pv, launchPv] = useState<PvLaunch>()
  useLayoutEffect(() => {
    if (readyPort && readyPort === channel.current && mode === 'mod:visualizer-kinetic:kinetic') {
      const lines = track && s.duration && s.lines.some(line => line.time >= 0) ? s.lines : sample
      readyPort.postMessage({
        kineticTrack: track ?? null,
        kineticTitle: pvTrack?.title,
        kineticLines: lines.map(line => line.text.slice(0, 64))
      })
    }
  }, [readyPort, mode, track, pvTrack?.title, s.lines, s.duration])
  const backRef = useRef(back)
  backRef.current = back
  const stopRegions = useRef<() => void>(undefined)
  const stopInk = useRef<() => void>(undefined)
  function disconnect() {
    revokeGrant()
    resetting.current = false
    stopInk.current?.()
    stopInk.current = undefined
    stopRegions.current?.()
    stopRegions.current = undefined
    channel.current?.close()
    channel.current = null
  }
  useEffect(() => disconnect, [])
  // 快速关闭时，预览重新建帧会清除跨进程焦点，甚至晚于 iframe 的 load。
  // 等实际舞台就绪或报错再交还一次，用户已改选其他控件时只释放原端口。
  function returnToEntry(owner: MessagePort, frame: HTMLIFrameElement, storage: MessagePort) {
    const screen = workspace.current?.querySelector('.fx-screen')
    const observer = new MutationObserver(settle)
    function finish(restore: boolean) {
      if (cancelReturn.current !== cancel) return
      cancelReturn.current = undefined
      observer.disconnect()
      if (restore && document.activeElement === document.body) frame.focus({ preventScroll: true })
      storage.postMessage(restore && document.activeElement === frame ? 'closed' : 'rejected')
      storage.close()
    }
    const cancel = () => finish(false)
    function settle() {
      if (cancelReturn.current !== cancel) return
      if (!screen?.isConnected || owner !== channel.current || !frame.isConnected || resetting.current ||
        frame.closest('[inert]') || document.querySelector('dialog:modal, .popup-menu')) return cancel()
      const state = screen.querySelector<HTMLElement>('iframe.folia')?.dataset.stageState
      if (state === 'loading' || state === 'recovering') return
      finish(document.hasFocus())
    }
    cancelReturn.current?.()
    cancelReturn.current = cancel
    if (screen) observer.observe(screen, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-stage-state'] })
    // 对话框清理早于同一轮提交中预览节点的插入。
    queueMicrotask(settle)
  }
  function connect(frame: HTMLIFrameElement) {
    const { port1, port2 } = new MessageChannel()
    disconnect()
    setReadyPort(null)
    channel.current = port1
    allowReturn(false)
    // 子页可能已收到可信点击而宿主还未收到跨进程焦点变更。直接打开和请求交接都要
    // 识别这一个初始位置。离开或主动操作过返回键后，不再把它当作自动聚焦。
    const atInitialBack = () => initialBackFocus.current && navigator.userActivation.isActive &&
      document.activeElement === workspace.current?.querySelector('.fx-toolbar .fx-back')
    port1.onmessage = ({ data, ports }) => {
      if (channel.current !== port1) return
      if ((data?.checkEditorFocus || data?.confirmEditorFocus) && ports[0]) {
        const active = document.activeElement
        const opening = data.opening === true && mode === 'mod:visualizer-kinetic:kinetic'
        const firstPress = opening && data.entryPress === true && atInitialBack()
        const valid = data.confirmEditorFocus
          ? focusGrant.current?.port === port1 && focusGrant.current.pressedAt === data.pressedAt &&
            navigator.userActivation.isActive
          : !opening || currentEntry(data.pressedAt)
        const resume = valid && document.hasFocus() && (active === document.body || active === frame || firstPress) &&
          !resetting.current && frame.isConnected && !frame.closest('[inert]') &&
          !document.querySelector('dialog:modal, .popup-menu')
        if (resume && active !== frame) frame.focus({ preventScroll: true })
        const allowed = resume && document.activeElement === frame
        focusGrant.current = allowed && opening && !data.confirmEditorFocus
          ? { port: port1, pressedAt: data.pressedAt }
          : null
        ports[0].postMessage(allowed)
        ports[0].close()
        return
      }
      if (mode === 'mod:visualizer-kinetic:kinetic' && data?.pvEditor && ports[0]) {
        revokeGrant()
        const expected = currentPv.current == null ? 'pv:demo' : 'pv:song:' + currentPv.current
        // 预览启动可能在真实点击和收到消息之间把焦点归还给宿主。其他控件已获焦时不再打开。
        const focused = document.hasFocus() && (document.activeElement === frame || atInitialBack() ||
          (document.activeElement === document.body && navigator.userActivation.isActive))
        if (data.pvEditor === expected && currentEntry(data.pressedAt) && focused && frame.isConnected && !resetting.current &&
          !frame.closest('[inert]') && !document.querySelector('dialog:modal, .popup-menu')) {
          // 原生对话框会记住打开前的活动元素，先让它记住实际的参数帧。
          if (document.activeElement !== frame) frame.focus({ preventScroll: true })
          const storage = ports[0]
          launchPv({ storage, project: data.project, prefs: data.prefs, release: () => returnToEntry(port1, frame, storage) })
        } else {
          // 重置中也要结束这次握手。未打开编辑器时不得用关闭通知把焦点抢回参数帧。
          ports[0].postMessage('rejected')
          ports[0].close()
        }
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
      if (data?.ready) setReadyPort(port1)
      if (data?.focusFinder) finder()?.select()
      if (typeof data?.canReturn === 'boolean') {
        if (!data.canReturn && document.activeElement === returnButton.current && !frame.closest('[inert]'))
          port1.postMessage({ focusParameters: true })
        allowReturn(data.canReturn)
      }
      if (data?.searchId === searchId.current && Number.isSafeInteger(data.matchIndex) && Number.isSafeInteger(data.matchCount))
        locate({ index: data.matchIndex, count: data.matchCount })
      if (data?.failed) fail(true)
      if (data?.close) backRef.current()
      if (typeof data?.opacity === 'number' && data.opacity >= 0.1 && data.opacity <= 1)
        update((previous) => ({ ...previous, opacity: data.opacity }))
      if (data?.profile) {
        try {
          const safe = mode === 'normal' ? readRegularDraft(data.profile)
            : effectProfile(mode, JSON.parse(JSON.stringify(data.profile)), 'write')
          if (safe) update(safe)
          else fail(true)
        } catch {
          fail(true)
        }
      }
    }
    frame.contentWindow?.postMessage('lightmusic-stage', 'light://folia', [port2])
    stopRegions.current = watchFrameRegions(frame, port1)
    sentAppearance.current = appearance
    port1.postMessage({
      mode,
      profile,
      ...(mode === 'tune' ? { keywords } : {}),
      ...(mode === 'normal' ? { tracks: { translation: p.translation, romaji: p.romaji } } : {}),
      reduce: motion.reduce || p.powerSave,
      stillFeedback: motion.feedback,
      stillOverlays: motion.overlays,
      language: en ? 'en' : 'zh-CN',
      appearance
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
        : effectProfile(mode, JSON.parse(JSON.stringify(snapshot.profile)), 'write')
      if (!latest) throw Error('Invalid effect profile')
      const result = mode === 'normal'
        ? await window.light.send({ type: 'settings', patch: { ...latest.tuning, ...timing.patch, ...(use ? { style: mode } : {}) } })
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
  const status = error ? cn('无法读取参数，请重新加载。', 'Could not load settings. Reopen this effect.')
    : saving ? cn('正在保存参数…', 'Saving settings…')
    : saveState === 'failed' ? cn('保存失败，参数已保留。请重试。', 'Could not save. Your changes are kept. Try again.')
    : mode === 'normal' ? cn('预览不影响播放，保存后生效。', 'Preview only. Save to apply changes.')
    : mode === 'mod:visualizer-prompt:prompt' ? cn('字体立即生效，画面参数保存后生效。', 'Font changes apply immediately. Save to apply presentation settings.')
    : mode === 'mod:visualizer-kinetic:kinetic' ? cn('编排自动保存，画面参数需手动保存。', 'Arrangements save automatically. Save to apply presentation settings.')
    : cn('预览不影响当前播放，保存后仅应用于此效果。', 'Preview leaves playback unchanged. Settings apply only to this effect.')
  const statusHint = useOverflowHint(status)
  return (
    <div className="fx-workspace" ref={workspace} data-mode={mode}
      onPointerDownCapture={interruptEntry} onKeyDownCapture={interruptEntry} onFocusCapture={interruptEntry}
      onKeyDown={(event) => {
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
          onBlur={() => { initialBackFocus.current = false }}
          onPointerDown={() => { initialBackFocus.current = false }}
          onClick={back}
          aria-label={cn('返回歌词样式', 'Back to styles')}
          data-tip={cn('返回歌词样式', 'Back to styles')}
        >
          <Icon name="back" size={18} />
          <span>{cn('歌词样式', 'Lyric styles')}</span>
        </button>
        <h2 ref={nameHint}>{name}</h2>
        <span className="fx-family">{mode === 'normal' ? 'LightMusic' : mode.startsWith('mod:') ? 'Folium' : 'Folia'}</span>
        <button
          className="fx-reset"
          disabled={saving || (!ready && !error)}
          onClick={() => {
            setSaveState('idle')
            find('')
            searchId.current++
            locate({ index: 0, count: 0 })
            timing.change(0)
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
            setReadyPort(null)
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
        <Preview {...props} s={timing.preview} profile={profile} keywords={keywords} stageReady={stageReady && !pv}
          key={mode} />
        <div className="fx-parameters" onFocusCapture={event => {
          // 按下工具栏按钮就会聚焦，若此时滚动整块参数区，松开时指针会落到另一个控件上。
          if (event.target.closest('.fx-finder')) return
          event.currentTarget.scrollIntoView({ block: 'nearest' })
        }}>
          <div className="fx-finder">
            <SongTiming draft={timing} en={en} disabled={!ready || error || saving}>
              <ClearField searchIcon="search" disabled={!ready || error}
                aria-label={cn('查找参数', 'Find a control')} placeholder={cn('查找参数', 'Find a control')}
                clearLabel={cn('清除参数搜索', 'Clear control search')} value={query}
                change={text => {
                  find(text)
                  search(text)
                }}
                onKeyDown={event => {
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing || !query.trim()) return
                  event.preventDefault()
                  search(query, event.shiftKey ? -1 : 1)
                }} />
              <button type="button" disabled={!ready || error || (!!query.trim() && !hit.count)} aria-live="polite"
                aria-label={query.trim() ? cn('下一处匹配', 'Next match') + ' ' + hit.index + '/' + hit.count : cn('查找参数', 'Find a control')}
                data-tip={cn('回车定位下一项，Shift + 回车定位上一项', 'Enter for next, Shift + Enter for previous')}
                onMouseDown={event => {
                  if (document.activeElement === workspace.current?.querySelector('.fx-finder input')) event.preventDefault()
                }}
                onClick={() => query.trim() ? search(query, 1) : finder()?.focus()}>
                {query.trim() ? hit.index + ' / ' + hit.count : s.windowing?.platform === 'darwin' ? '⌘ F' : 'Ctrl F'}
              </button>
            </SongTiming>
            <button ref={returnButton} type="button" className="fx-return" disabled={!canReturn || !ready || error}
              aria-label={cn('回到参数顶部', 'Back to top of controls')}
              data-tip={cn('回到参数顶部', 'Back to top of controls')}
              onClick={event => {
                revealParameters(true)
                channel.current?.postMessage({ returnToTop: true, pointer: event.detail > 0 })
              }}>
              <Icon name="backToTop" size={20} />
            </button>
          </div>
          <iframe
            ref={parameters}
            data-ready={ready || undefined}
            aria-label={cn('效果参数', 'Effect controls')}
            style={{ colorScheme: appearance.isDaylight ? 'light' : 'dark' }}
            key={revision}
            src="light://folia/index.html#controls"
            sandbox="allow-scripts allow-same-origin"
            onLoad={(e) => connect(e.currentTarget)}
          />
          <Reveal mode="overlay" className="fx-loading">
            {!ready && !error && <small><BusyIcon />{cn('正在载入参数…', 'Loading controls…')}</small>}
          </Reveal>
        </div>
      </div>
      <div className="fx-actions" aria-busy={saving} data-save={saveState}>
        <small role="status" ref={statusHint} data-optional={(!error && saveState === 'idle') || undefined}>
          {saving ? <BusyIcon /> : <Info size={15} aria-hidden />}
          <span>{status}</span>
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
      {pv && <PvEditor launch={pv} s={s} example={sample} en={en} day={theme.mode === 'LIGHT'}
        reduce={motion.overlays} close={() => launchPv(undefined)} />}
    </div>
  )
}
