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
import { EditorFocus } from '../renderer/src/ui/ExactValue'
import { useInputModality } from '../renderer/src/lib/Interactions'
import { ColorChannel } from './InspectorControls'
import { BeatControls } from './BeatControls'
import { StrokeControl } from './StrokeControl'
import { StorageControl } from './StorageControl'
import { scaleTarget } from './scaleTarget'
import { handwritingModes } from '../shared/foliaPresentation'
import { RegularControls } from './RegularControls'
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
    // Do not notify the host or reveal the common sliders before the lazy
    // effect panel can commit in the same frame.
    return this.state.failed ? null : (
      <Suspense fallback={null}>
        <Controls {...this.props} />
      </Suspense>
    )
  }
}

function Controls({ mode, profile, port, theme, isDaylight, section, store, language, keywords, reduce, corners,
  stillFeedback, stillOverlays, hydrate, tracks }) {
  useInputModality()
  const viewport = useRef(null)
  useDisclosureViewport(viewport, mode)
  const entry = getVisualizerRegistryEntry(mode)
  const adapter = getVisualizerTuning(mode)
  const en = language === 'en'
  const [words, editWords] = useState(keywords ?? '')
  const wordDraft = useRef(words)
  const target = scaleTarget(mode)
  const scaleLabel = target === 'stage' ? (en ? 'Stage zoom' : '舞台缩放')
    : target === 'subtitles' ? (en ? 'Subtitle scale' : '字幕缩放')
    : (en ? 'Lyric scale' : '歌词缩放')
  const read = (source) => mode === 'normal' ? source : ({ ...source, tuning: adapter?.storage?.read(source.tuning || {}) })
  const [value, show] = useState(() => read(profile))
  const draft = useRef(value)
  // The renderer may supply defaults for the preview. Keep those out of a
  // saved profile until the corresponding settings were actually changed.
  const persisted = useRef(profile)
  const pendingBlur = useRef(null)
  const numericDraft = useRef(null)
  // An intentional move to empty space or Tab may have no relatedTarget.
  const leavingEditor = useRef(false)
  function change(patch) {
    const next = { ...draft.current, ...patch }
    draft.current = next
    show(next)
    // Opacity only changes the browser's compositing of the preview iframe.
    if ('opacity' in patch) {
      persisted.current = { ...persisted.current, opacity: next.opacity }
      port.postMessage({ opacity: next.opacity })
    } else {
      persisted.current = next
      port.postMessage({ profile: next })
    }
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
    const search = (text, step) => {
      // Match the current rows, including conditional controls just revealed by a
      // switch. Never unmount a panel or replace a pending numeric editor.
      const root = viewport.current
      const previous = root.querySelector('[data-found]')
      previous?.removeAttribute('data-found')
      const needle = text.trim().toLowerCase()
      const rows = needle ? [...root.querySelectorAll('.st-row, [data-folium-kind] > .grid > label, .lm-tune-words')]
        .filter(row => {
          if (!row.clientHeight || row.closest('[inert]')) return false
          const title = row.querySelector('span[id$="_label"], .truncate, span')
          return (title?.textContent || row.innerText.split('\n')[0]).toLowerCase().includes(needle)
        }) : []
      const from = rows.indexOf(previous)
      const index = !rows.length ? -1 : !step || from < 0 ? 0 : (from + step + rows.length) % rows.length
      if (index >= 0) {
        const target = rows[index]
        target.dataset.found = ''
        target.scrollIntoView({ block: 'center', behavior: reduce || stillOverlays ? 'instant' : 'smooth' })
      }
      port.postMessage({ matchIndex: index + 1, matchCount: rows.length })
    }
    const reset = async ({ data, ports }) => {
      if (mode !== 'normal' && typeof data?.findParameter === 'string') {
        search(data.findParameter, data.step)
        return
      }
      if (mode === 'normal' && typeof data?.focusSetting === 'string') {
        const label = viewport.current?.querySelector('[data-regular="' + CSS.escape(data.focusSetting) + '"]')
        const row = label?.closest('.st-row')
        const focus = () => {
          row?.scrollIntoView({ block: 'center' })
          const target = row?.querySelector('input:enabled, [aria-checked=true]:enabled, [aria-pressed=true]:enabled')
            ?? row?.querySelector('button:enabled')
          if (!target && row) row.tabIndex = -1
          ;(target ?? row)?.focus({ preventScroll: true })
        }
        const fold = row?.closest('[data-settings-fold]')
        if (fold) openFoldedGroup(fold, focus)
        else focus()
        return
      }
      if (data?.readProfile && ports[0]) {
        // A click on Save can arrive before the blur response. Wait for the
        // same draft, even if the parent hasn't rendered the new value yet.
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
      await pendingBlur.current
      viewport.current.querySelector('[data-found]')?.removeAttribute('data-found')
      holdDisclosurePosition(viewport.current)
      resetting = true
      try {
        hydrate(mode, data.resetProfile)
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
      if (mode !== 'normal' && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        port.postMessage({ focusFinder: true })
      }
      if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing &&
          !document.querySelector('select:open, dialog:modal, [role="listbox"]')) port.postMessage({ close: true })
    }
    window.addEventListener('keydown', escape)
    port.addEventListener('message', reset)
    port.postMessage({ ready: true })
    return () => {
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
  // An isolated frame cannot read which control the host focused. Ask
  // over its existing private port, without transmitting the draft.
  function restoreEditor() {
    if (leavingEditor.current) return Promise.resolve(false)
    pendingBlur.current = new Promise((resolve) => {
      const { port1, port2 } = new MessageChannel()
      const finish = (resume) => {
        clearTimeout(timer)
        port1.close()
        resolve(resume)
      }
      const timer = setTimeout(() => finish(false), 350)
      port1.onmessage = (event) => finish(event.data === true)
      port.postMessage({ checkEditorFocus: true }, [port2])
    })
    return pendingBlur.current
  }
  const percent = (v) => v + '%'
  const name = en ? 'Other options' : '其他选项'
  // Tune and Metaphor supply their own null fallback. Let the inspector's
  // outer boundary handle it so the rows below cannot move after "ready".
  const panel = mode === 'normal' ? null : entry.renderSettingsPanel?.(props)
  return (
    <EditorFocus.Provider value={{ recover: restoreEditor, draft: numericDraft }}>
      <SettingsKitThemeContext.Provider value={{ theme, isDaylight }}>
      <main
        ref={viewport}
        onPointerDownCapture={(event) => { leavingEditor.current = event.target !== document.activeElement }}
        onKeyDownCapture={(event) => { leavingEditor.current = event.key === 'Tab' }}
        onFocusCapture={() => { leavingEditor.current = false }}
        lang={en ? 'en' : 'zh-CN'}
        className={
          'st-window lm-inspector corners-' + corners +
          (reduce ? ' reduce' : '') + (stillFeedback ? ' still-feedback' : '') +
          (stillOverlays ? ' still-overlays' : '')
        }
        style={{
          ...settingsTokens(isDaylight, theme),
          '--base': theme.backgroundColor,
          '--fg': theme.primaryColor,
          '--text-primary': theme.primaryColor,
          '--text-secondary': theme.secondaryColor,
          '--st-accent': theme.accentColor,
          '--st-card': 'color-mix(in srgb, var(--fg) 6%, transparent)',
          '--st-fill': 'color-mix(in srgb, var(--fg) 8%, transparent)',
          '--st-t1': theme.primaryColor,
          '--st-t2': 'color-mix(in srgb, var(--text-primary) 74%, transparent)',
          '--st-line': 'color-mix(in srgb, var(--text-primary) 10%, transparent)',
          '--st-track': 'color-mix(in srgb, var(--text-primary) 19%, transparent)',
          colorScheme: isDaylight ? 'light' : 'dark'
        }}
      >
        <Hints />
        {mode === 'normal' ? (
          <RegularControls en={en} tracks={tracks} value={value.tuning} change={change} />
        ) : <>
        <h3>{en ? 'Presentation' : '画面'}</h3>
        <div className="lm-common">
          <Group bare def={{ id: 'lm-screen', titleKey: 'options.lyricRenderSection' }}>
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
          </Group>
        </div>
        {(mode === 'cappella' || mode === 'monet') && (
          <p>
            {en
              ? 'Imported pictures are saved or removed immediately on this device.'
              : '导入或移除的图片会立即在本机生效。'}
          </p>
        )}
        <ColorChannel.Provider value={port}>
          {mode !== 'nebbia' && handwritingModes.includes(mode) && (
            <Group def={{ id: 'lm-writing', titleKey: 'options.nebbiaWriting' }}>
              <StrokeControl en={en} port={port} />
            </Group>
          )}
          {React.isValidElement(panel) && panel.type === Suspense ? panel.props.children : panel}
          {mode === 'sonnet' && <FoliumTuningCards {...props} mode={mode} description="" />}
          <BeatControls effects={entry.beatEffects} value={value.beatEffects}
            change={beatEffects => change({ beatEffects })} t={props.t} en={en} />
          {section && (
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
            <label className="lm-tune-words">
              <span>{en ? 'Highlighted words' : '着色词语'}</span>
              <input
                type="text"
                value={words}
                maxLength={192}
                aria-label={en ? 'Highlighted words' : '着色词语'}
                onChange={(e) => {
                  wordDraft.current = e.target.value
                  editWords(wordDraft.current)
                  port.postMessage({ keywords: e.target.value })
                }}
              />
              <small>
                {en
                  ? 'Separate up to 16 words with commas. Each word can have up to 24 characters.'
                  : '用逗号或顿号分隔，最多 16 个不同词语，每个词不超过 24 个字符。'}
              </small>
            </label>
          )}
        </Reveal>
        {store && <Group bare def={{ id: 'lm-mod-storage', titleKey: 'options.lyricRenderSection' }}>
          <StorageControl en={en} store={store.data} />
          <StorageControl en={en} store={store.cache} cache />
          <p className="lm-ink-help">{en ? 'Clearing is immediate. Style preferences are kept.' : '确认后立即清除，仅影响此模组。保留样式偏好。'}</p>
        </Group>}
        {!entry.renderSettingsPanel && !section && !store && (
          <p>{en ? 'This effect has no additional controls.' : '该效果没有额外参数。'}</p>
        )}
        </>}
      </main>
      </SettingsKitThemeContext.Provider>
    </EditorFocus.Provider>
  )
}
