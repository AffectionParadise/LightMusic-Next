import React, { useEffect, useState, useRef, Suspense } from 'react'
import { openFoldedGroup } from '@/components/modal/settings/kit/FoldedGroup'
import { getVisualizerRegistryEntry } from '@/components/visualizer/registry'
import { getVisualizerTuning } from '@/components/visualizer/tuningRegistry'
import { useFoliumParamStore } from '@/mods/params/paramStore'
import { FoliumSettingsCard } from '@/mods/params/FoliumSettingsCard'
import { FoliumTuningCards } from '@/mods/folium/registries/tunings'
import { useEffectAssets } from './effectAssets'
import { cappellaPackActions } from '@/components/visualizer/cappella/customPacks'
import { monetPortraitActions } from '@/components/visualizer/monet/portraitUpload'
import { SettingsKitThemeContext, settingsTokens } from '@/components/modal/settings/kit/kitTheme'
import { Group, Row, Slider } from '@/components/modal/settings/kit'
import i18n from '@/i18n/config'
import { Hints } from '../renderer/src/ui/Tooltip'
import { holdDisclosurePosition, Reveal, useDisclosureViewport } from '../renderer/src/ui/Disclosure'
import { FieldClear } from '../renderer/src/ui/FieldClear'
import { EditorFocus } from '../renderer/src/ui/ExactValue'
import { useInputModality } from '../renderer/src/lib/Interactions'
import { forwardedWheel } from '../renderer/src/lib/wheel'
import { ColorChannel } from './InspectorControls'
import { ParameterGroup } from './InspectorGroups'
import { BeatControls } from './BeatControls'
import { StrokeControl } from './StrokeControl'
import { StorageControl } from './StorageControl'
import { KineticControls, PromptControls, kineticMode, promptMode } from './CreativeControls'
import { useInspectorHelp } from './InspectorHelp'
import { notifyAsset } from './creativeAssets'
import { scaleTarget } from './scaleTarget'
import { handwritingModes } from '../shared/foliaPresentation'
import { RegularControls } from './RegularControls'
import { parameterSearch } from './parameterSearch'
import './inspector.css'

export class Inspector extends React.Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error) {
    console.error(error)
    this.props.port.postMessage({ failed: true })
  }
  render() {
    // 等延迟加载的效果面板能同帧提交，再通知宿主并显示通用滑块。
    return this.state.failed ? null : (
      <Suspense fallback={null}>
        <Controls {...this.props} />
      </Suspense>
    )
  }
}

function Controls({ mode, profile, port, appearance, section, store, language, keywords, reduce,
  stillFeedback, stillOverlays, hydrate, tracks }) {
  useInputModality()
  const [{ theme, isDaylight, corners, cardMaterial, cardTint }, setAppearance] = useState(appearance)
  React.useLayoutEffect(() => {
    // 根文档与宿主的深浅方案一致，浏览器才会合成透明的参数区。
    document.documentElement.style.colorScheme = isDaylight ? 'light' : 'dark'
  }, [isDaylight])
  const viewport = useRef(null)
  const canReturn = useRef(false)
  function reportScroll() {
    const next = viewport.current.scrollTop > 1
    if (next === canReturn.current) return
    canReturn.current = next
    port.postMessage({ canReturn: next })
  }
  const entry = getVisualizerRegistryEntry(mode)
  const adapter = getVisualizerTuning(mode)
  const en = language === 'en'
  const [words, editWords] = useState(keywords ?? '')
  const wordDraft = useRef(words)
  const wordsId = React.useId()
  const wordsLabel = en ? 'Highlighted words' : '着色词语'
  const wordsHelp = useInspectorHelp(mode === 'tune' ? wordsLabel : null)
  const [storageRevision, updateSize] = useState(0)
  const [cleared, reload] = useState(0)
  // 清除编排会卸载整套操作台。新列表不再包含旧焦点，不能继续保留其滚动下限。
  useDisclosureViewport(viewport, mode + ':' + cleared)
  const revealConsole = useRef(null)
  function updateWords(text) {
    wordDraft.current = text
    editWords(text)
    port.postMessage({ keywords: text })
  }
  const target = scaleTarget(mode)
  const scaleLabel = target === 'stage' ? (en ? 'Stage zoom' : '舞台缩放')
    : target === 'subtitles' ? (en ? 'Subtitle scale' : '字幕缩放')
    : (en ? 'Lyric scale' : '歌词缩放')
  const read = (source) => mode === 'normal' ? source : ({ ...source, tuning: adapter?.storage?.read(source.tuning || {}) })
  const [value, show] = useState(() => read(profile))
  const draft = useRef(value)
  // 渲染器提供的预览默认值，须在用户实际改动后才写入配置。
  const persisted = useRef(profile)
  const pendingBlur = useRef(null)
  const numericDraft = useRef(null)
  // 移到空白处或按 Tab 时，relatedTarget 可能为空。
  const leavingEditor = useRef(false)
  const heldSwitch = useRef(null)
  function releaseSwitch(event) {
    const held = heldSwitch.current
    if (!held || (event?.pointerId != null && event.pointerId !== held.id)) return
    held.input.removeAttribute('data-inspector-held')
    heldSwitch.current = null
  }
  function beginPointer(event) {
    if (!event.isPrimary) return
    releaseSwitch()
    const input = event.target
    leavingEditor.current = input !== document.activeElement
    if (event.button !== 0 || !input.matches('input[type=checkbox]:enabled:not([data-multi])')) return
    // 预览初始化可让 Chromium 清除内嵌页的 :active。只补足按住的视觉状态，
    // 不捕获指针，移出开关再松手仍由浏览器取消本次点击。
    heldSwitch.current = { input, id: event.pointerId }
    input.setAttribute('data-inspector-held', '')
  }
  function change(patch) {
    const next = { ...draft.current, ...patch }
    draft.current = next
    show(next)
    // 透明度只影响浏览器合成预览框的方式。
    if ('opacity' in patch) {
      persisted.current = { ...persisted.current, opacity: next.opacity }
      port.postMessage({ opacity: next.opacity })
    } else {
      persisted.current = next
      port.postMessage({ profile: next })
    }
  }
  // 数字框失焦和切换预设可能在同一批事件到达。每次从最新草稿合并，避免用旧渲染值回写其他字段。
  function editRegular(patch) {
    const current = draft.current.tuning
    const delta = typeof patch === 'function' ? patch(current) : patch
    change({ tuning: { ...current, ...delta } })
  }
  useEffect(() => {
    let resetting = false
    const off = useFoliumParamStore.subscribe((state) => {
      if (resetting || mode === 'normal') return
      if (mode === 'sonnet') {
        change({ section: state.byScope['tuning:k3panel:sonnet-deep-tuning'] || {} })
        return
      }
      change({
        params: state.byScope['visualizer:' + mode.slice(4)] || {},
        section: state.byScope['section:' + mode] || {}
      })
    })
    const search = parameterSearch(viewport.current, mode, port, revealConsole, reduce || stillOverlays)
    const scroll = forwardedWheel(viewport.current)
    const reset = async ({ data, ports }) => {
      if (data?.appearance) {
        setAppearance(data.appearance)
        return
      }
      if (Number.isFinite(data?.parameterWheel)) {
        search.stop()
        scroll(data.parameterWheel)
        return
      }
      if (data?.returnToTop || data?.focusParameters) {
        if (data.returnToTop) search.stop()
        // 回到顶部后工具栏按钮会禁用，先把焦点交回参数列表，保留外层的滚动位置。
        viewport.current.focus({ preventScroll: true, focusVisible: !data.pointer })
        // 跨文档聚焦在部分 Chromium 版本会继承上次按键状态。与主窗口共用指针焦点样式。
        viewport.current.toggleAttribute('data-pointer-focus', !!data.pointer)
        if (data.returnToTop)
          viewport.current.scrollTo({ top: 0, behavior: reduce || stillOverlays ? 'instant' : 'smooth' })
        return
      }
      if (typeof data?.findParameter === 'string') {
        search.find(data)
        return
      }
      if (Number.isSafeInteger(data?.alignSearch)) {
        search.align(data.alignSearch)
        return
      }
      if (mode === 'normal' && typeof data?.focusSetting === 'string') {
        const label = viewport.current?.querySelector('[data-regular="' + CSS.escape(data.focusSetting) + '"]')
        const row = label?.closest('.st-row')
        const focus = () => {
          row?.scrollIntoView({ block: 'center' })
          const target = row?.querySelector('input:enabled, [aria-checked=true]:enabled, [aria-pressed=true]:enabled')
            ?? row?.querySelector('button:enabled:not(.setting-info)')
          if (!target && row) row.tabIndex = -1
          ;(target ?? row)?.focus({ preventScroll: true })
        }
        const fold = row?.closest('[data-settings-fold]')
        if (fold) openFoldedGroup(fold, focus)
        else focus()
        return
      }
      if (data?.readProfile && ports[0]) {
        // 点击保存可能早于失焦响应。等待同一份草稿，兼容父组件尚未更新的情况。
        await pendingBlur.current
        numericDraft.current?.(false)
        ports[0].postMessage({
          profile: persisted.current,
          ...(mode === 'tune' ? { keywords: wordDraft.current } : {})
        })
        ports[0].close()
        return
      }
      if (!data?.resetProfile) return
      numericDraft.current?.(true)
      // 普通参数只更换本地草稿。同步完成，保证紧随其后的保存读到默认值。
      if (mode !== 'normal') await pendingBlur.current
      search.clear()
      holdDisclosurePosition(viewport.current)
      resetting = true
      try {
        if (mode !== 'normal') hydrate(mode, data.resetProfile)
        persisted.current = data.resetProfile
        draft.current = read(data.resetProfile)
        show(draft.current)
        wordDraft.current = data.keywords ?? ''
        editWords(wordDraft.current)
        port.postMessage({ resetDone: true })
      } catch {
        port.postMessage({ failed: true })
      } finally {
        resetting = false
      }
    }
    const escape = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        port.postMessage({ focusFinder: true })
      }
      // 输入框接收 Esc 时先交给输入法或控件取消组字，避免宿主把编辑器一起关闭。
      const target = event.target
      const active = document.activeElement
      const editing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ||
        target instanceof HTMLElement && target.isContentEditable ||
        active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement ||
        active instanceof HTMLElement && active.isContentEditable
      if (event.key === 'Escape' && !event.defaultPrevented && !editing && !event.isComposing &&
          !document.querySelector('select:open, dialog:modal, [role="listbox"]')) port.postMessage({ close: true })
    }
    window.addEventListener('keydown', escape)
    port.addEventListener('message', reset)
    port.postMessage({ ready: true })
    return () => {
      search.clear()
      off()
      port.removeEventListener('message', reset)
      window.removeEventListener('keydown', escape)
    }
  }, [])
  useEffectAssets(mode, true)
  const binding = { held: () => draft.current.tuning, hold: (tuning) => change({ tuning }) }
  const props = {
    t: (key, args) => i18n.t(key, args),
    isDaylight,
    theme,
    controlCardBg: 'var(--st-card)',
    rangeInputClass: 'lm-param-track',
    tuning: value.tuning,
    settings:
      mode === 'cappella'
        ? cappellaPackActions(binding)
        : mode === 'monet'
          ? monetPortraitActions(binding)
          : mode === 'nebbia'
            ? { strokeControl: <StrokeControl en={en} port={port} /> }
            : {},
    onTuningChange: (patch) => {
      if (adapter?.storage) change({ tuning: adapter.storage.merge(draft.current.tuning, patch) })
    }
  }
  // 隔离帧通过已有私有端口向宿主查询焦点，不传输草稿。
  function restoreEditor(intent) {
    const signal = intent?.signal
    // 按下新按钮时先标记离开旧控件，按钮获焦后才清除。真实点击可能早于获焦，
    // 此时主动打开仍须让宿主核准。普通失焦恢复继续尊重指针移出与 Tab 离开。
    if (signal?.aborted || (!signal && leavingEditor.current)) return Promise.resolve(false)
    const entryPress = !!signal && leavingEditor.current && navigator.userActivation.isActive
    const confirmation = new Promise((resolve) => {
      const { port1, port2 } = new MessageChannel()
      const finish = (resume) => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', cancel)
        port1.close()
        resolve(resume)
      }
      const cancel = () => finish(false)
      // 普通失焦提交仍须及时结束。主动打开编辑器由原点击的取消信号控制，不占用保存时等待的草稿。
      const timer = signal ? undefined : setTimeout(cancel, 350)
      signal?.addEventListener('abort', cancel, { once: true })
      port1.onmessage = (event) => finish(event.data === true)
      try {
        const request = intent?.confirm ? { confirmEditorFocus: true, pressedAt: intent.pressedAt }
          : { checkEditorFocus: true, opening: !!signal, entryPress, pressedAt: intent?.pressedAt }
        port.postMessage(request, [port2])
      } catch {
        port2.close()
        cancel()
      }
    })
    if (!signal) pendingBlur.current = confirmation
    return confirmation
  }
  async function handleBlur(event) {
    event.currentTarget.removeAttribute('data-pointer-focus')
    const held = heldSwitch.current
    if (held && event.target === held.input) {
      const resume = !event.relatedTarget && await restoreEditor()
      if (held !== heldSwitch.current) return
      if (!resume || !held.input.isConnected || !held.input.matches(':enabled:hover')) {
        releaseSwitch()
      } else if (document.activeElement === document.body) {
        held.input.focus({ preventScroll: true })
      }
      return
    }
    // 预览子帧启动时，Chromium 偶尔会让已展开的下拉菜单失焦，方向键随即落到外层页面。
    // 只恢复仍打开的同一个选项。切换选项、按 Tab、主动点击或关闭菜单均不得抢回焦点。
    const option = event.target
    if (event.relatedTarget || !(option instanceof HTMLOptionElement)) return
    const field = option.closest('select:open')
    if (!field || document.activeElement !== document.body || !await restoreEditor()) return
    if (option.isConnected && option.closest('select:open') === field && !leavingEditor.current &&
        document.activeElement === document.body) option.focus({ preventScroll: true })
  }
  const percent = (v) => v + '%'
  const name = en ? 'Other options' : '其他选项'
  // 由外层边界接管 Tune 和 Metaphor 的空占位，避免就绪后下方各行移动。
  const custom = mode === promptMode || mode === kineticMode
  const panel = mode === 'normal' || custom ? null : entry.renderSettingsPanel?.(props)
  return (
    <EditorFocus.Provider value={{ recover: restoreEditor, draft: numericDraft }}>
      <SettingsKitThemeContext.Provider value={{ theme, isDaylight }}>
      <div className={'lm-inspector-frame' + (reduce ? ' reduce' : '')}
        style={{
          ...settingsTokens(isDaylight, theme),
          '--base': theme.backgroundColor,
          '--fg': theme.primaryColor,
          '--text-primary': theme.primaryColor,
          '--text-secondary': theme.secondaryColor,
          '--st-accent': theme.accentColor,
          '--st-card': 'color-mix(in srgb, var(--fg) 6%, transparent)',
          '--st-pv': 'color-mix(in srgb, var(--base) 36%, transparent)',
          '--st-fill': 'color-mix(in srgb, var(--fg) 8%, transparent)',
          '--st-t1': theme.primaryColor,
          '--st-t2': 'color-mix(in srgb, var(--text-primary) 82%, transparent)',
          '--st-line': 'color-mix(in srgb, var(--text-primary) 10%, transparent)',
          '--st-track': 'color-mix(in srgb, var(--text-primary) 19%, transparent)',
          colorScheme: isDaylight ? 'light' : 'dark'
        }}
      >
      {/* 查找栏统一负责回顶。模组挂载或重置后不再补加浮标占位，首次触底的位置也保持不变。 */}
      <main tabIndex={-1}
        onScroll={reportScroll}
        ref={viewport}
        data-card-material={cardMaterial}
        data-card-tint={cardTint}
        data-card-light={isDaylight || undefined}
        onPointerDownCapture={beginPointer}
        onPointerUpCapture={releaseSwitch}
        onPointerCancelCapture={releaseSwitch}
        onPointerOutCapture={event => {
          if (event.target === heldSwitch.current?.input) releaseSwitch(event)
        }}
        onBlur={handleBlur}
        onKeyDownCapture={(event) => {
          releaseSwitch()
          event.currentTarget.removeAttribute('data-pointer-focus')
          leavingEditor.current = event.key === 'Tab'
        }}
        onFocusCapture={() => { leavingEditor.current = false }}
        lang={en ? 'en' : 'zh-CN'}
        className={
          'st-window lm-inspector corners-' + corners +
          (reduce ? ' reduce' : '') + (stillFeedback ? ' still-feedback' : '') +
          (stillOverlays ? ' still-overlays' : '')
        }
      >
        <Hints />
        {mode === 'normal' ? (
          <RegularControls en={en} tracks={tracks} value={value.tuning} set={editRegular} />
        ) : <>
        <ParameterGroup className="lm-common" title={en ? 'Presentation' : '画面'}>
          <Row label={en ? 'Opacity' : '画面不透明度'}>
            <Slider
              stacked
              min={10}
              max={100}
              step={1}
              value={Math.round((value.opacity ?? 1) * 100)}
              format={percent}
              onChange={(v) => change({ opacity: v / 100 })}
            />
          </Row>
          <Row label={scaleLabel}
            note={target === 'stage'
              ? (en ? 'This style scales as a whole. Zooming in can crop the edges.' : '此样式按整幅画面缩放，放大时边缘可能超出画面。')
              : target === 'subtitles'
                ? (en ? 'Affects the lower subtitles when enabled.' : '仅影响已开启的底部字幕。')
                : undefined}>
            <Slider
              stacked
              min={50}
              max={200}
              step={1}
              value={Math.round((value.scale ?? 1) * 100)}
              format={percent}
              onChange={(v) => change({ scale: v / 100 })}
            />
          </Row>
        </ParameterGroup>
        {(mode === 'cappella' || mode === 'monet') && (
          <p>
            {en
              ? 'Imported pictures are saved or removed immediately on this device.'
              : '导入或移除的图片会立即在本机生效。'}
          </p>
        )}
        <ColorChannel.Provider value={port}>
          {mode === promptMode && <PromptControls en={en} />}
          {mode === kineticMode && store && <KineticControls en={en} port={port} store={store.data}
            cleared={cleared} changed={() => updateSize(n => n + 1)} reveal={revealConsole} />}
          {mode !== 'nebbia' && handwritingModes.includes(mode) && (
            <Group def={{ id: 'lm-writing', titleKey: 'options.nebbiaWriting' }}>
              <StrokeControl en={en} port={port} />
            </Group>
          )}
          {React.isValidElement(panel) && panel.type === Suspense ? panel.props.children : panel}
          {mode === 'sonnet' && <FoliumTuningCards {...props} mode={mode} description="" />}
          <BeatControls effects={entry.beatEffects} value={value.beatEffects}
            change={beatEffects => change({ beatEffects })} t={props.t} en={en} />
          {!custom && !!section?.schema.length && (
            <FoliumSettingsCard
              {...props}
              access={section}
              entryKind="visualizers.settings"
              entryId={mode}
              modId={mode.split(':')[1]}
              title={name}
              fallbackTitle={name}
            />
          )}
        </ColorChannel.Provider>
        <Reveal>
          {mode === 'tune' && value.tuning?.keywordColors && (
            <div className="lm-tune-words">
              <div className="lm-words-label"><label htmlFor={wordsId}>{wordsLabel}</label>{wordsHelp.button}</div>
              <div className="lm-word-input">
                <input id={wordsId} type="text" value={words} maxLength={192} onChange={(e) => updateWords(e.target.value)} />
                <FieldClear visible={!!words} label={en ? 'Clear highlighted words' : '清空着色词语'} onClear={() => updateWords('')} />
              </div>
              <small>
                {en
                  ? 'Separate up to 16 words with commas. Each word can have up to 24 characters.'
                  : '用逗号或顿号分隔，最多 16 个不同词语，每个词不超过 24 个字符。'}
              </small>
              {wordsHelp.details}
            </div>
          )}
        </Reveal>
        {store && <>
          <ParameterGroup title={en ? 'Local storage' : '本地存储'}>
            <StorageControl en={en} store={store.data} revisionKey={storageRevision} kinetic={mode === kineticMode} font={mode === promptMode}
              onCleared={() => { if (mode === kineticMode) { notifyAsset('kinetic'); reload(n => n + 1) } }} />
            <StorageControl en={en} store={store.cache} cache />
          </ParameterGroup>
          <p>{en ? 'Clearing is immediate. Style preferences are kept.' : '确认后立即清除，仅影响此模组。保留样式偏好。'}</p>
        </>}
        {!entry.renderSettingsPanel && !section?.schema.length && !store && (
          <p>{en ? 'This effect has no additional controls.' : '该效果没有额外参数。'}</p>
        )}
        </>}
      </main>
      </div>
      </SettingsKitThemeContext.Provider>
    </EditorFocus.Provider>
  )
}
