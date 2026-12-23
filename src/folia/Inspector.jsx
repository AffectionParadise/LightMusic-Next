import React, { useEffect, useState, useRef, Suspense } from 'react'
import { getVisualizerRegistryEntry } from '@/components/visualizer/registry'
import { getVisualizerTuning } from '@/components/visualizer/tuningRegistry'
import { useFoliumParamStore } from '@/mods/params/paramStore'
import { FoliumSettingsCard } from '@/mods/params/FoliumSettingsCard'
import { useEffectAssets } from './effectAssets'
import { cappellaPackActions } from '@/components/visualizer/cappella/customPacks'
import { monetPortraitActions } from '@/components/visualizer/monet/portraitUpload'
import { SettingsKitThemeContext, settingsTokens } from '@/components/modal/settings/kit/kitTheme'
import { Group, Row, Slider } from '@/components/modal/settings/kit'
import i18n from '@/i18n/config'
import { Hints } from '../renderer/src/ui/Tooltip'
import { useInputModality } from '../renderer/src/lib/Interactions'
import { ColorChannel } from './InspectorControls'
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
    return this.state.failed ? null : <Controls {...this.props} />
  }
}

function Controls({ mode, profile, port, theme, isDaylight, section, language, keywords, reduce, corners, stillFeedback }) {
  useInputModality()
  const entry = getVisualizerRegistryEntry(mode)
  const adapter = getVisualizerTuning(mode)
  const en = language === 'en'
  const [words, editWords] = useState(keywords ?? '')
  const [value, show] = useState(() => ({
    ...profile,
    tuning: adapter?.storage?.read(profile.tuning || {})
  }))
  const draft = useRef(value)
  function change(patch) {
    const next = { ...draft.current, ...patch }
    draft.current = next
    show(next)
    // Opacity only changes the browser's compositing of the preview iframe.
    if ('opacity' in patch) port.postMessage({ opacity: next.opacity })
    else port.postMessage({ profile: next })
  }
  useEffect(() => {
    const off = useFoliumParamStore.subscribe((state) => {
      change({
        params: state.byScope['visualizer:' + mode.slice(4)] || {},
        section: state.byScope['section:' + mode] || {}
      })
    })
    const escape = (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing &&
          !document.querySelector('select:open, dialog:modal, [role="listbox"]')) port.postMessage({ close: true })
    }
    window.addEventListener('keydown', escape)
    port.postMessage({ ready: true })
    return () => {
      off()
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
          : {},
    onTuningChange: (patch) => {
      if (adapter?.storage) change({ tuning: adapter.storage.merge(draft.current.tuning, patch) })
    }
  }
  const percent = (v) => v + '%'
  const name = en ? 'Other options' : '其他选项'
  return (
    <SettingsKitThemeContext.Provider value={{ theme, isDaylight }}>
      <main
        lang={en ? 'en' : 'zh-CN'}
        className={
          'st-window lm-inspector corners-' + corners +
          (reduce ? ' reduce' : stillFeedback ? ' still-feedback' : '')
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
            <Row label={en ? 'Lyric scale' : '歌词缩放'}>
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
        <Suspense fallback={null}>
          {entry.renderSettingsPanel?.(props)}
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
        </Suspense>
        </ColorChannel.Provider>
        {mode === 'tune' && value.tuning?.keywordColors && (
          <label className="lm-tune-words">
            <span>{en ? 'Highlighted words' : '着色词语'}</span>
            <input
              type="text"
              value={words}
              maxLength={192}
              aria-label={en ? 'Highlighted words' : '着色词语'}
              onChange={(e) => {
                editWords(e.target.value)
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
        {!entry.renderSettingsPanel && !section && (
          <p>{en ? 'This effect has no additional controls.' : '该效果没有额外参数。'}</p>
        )}
      </main>
    </SettingsKitThemeContext.Provider>
  )
}
