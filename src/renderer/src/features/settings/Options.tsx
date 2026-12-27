import { ManageMemory, StartupPage } from './Browsing'
import { choice, recall, useRecord, useText } from '../../ui/browseMemory'
import { useBrowsePosition } from '../../ui/useBrowsePosition'
import { BusyIcon } from '../../ui/BusyIcon'
import { iconHint } from '../../ui/Tooltip'
import { DisclosureLabel, Reveal } from '../../ui/Disclosure'
import { Check as ActionCheck } from 'lucide-react'
import { EffectStudio } from '../lyrics/EffectStudio'
import { regularLabels, regularSearch } from '../../../../shared/regularLyrics'
import { sameAppearance } from '../../../../shared/regularAppearance'
import { MovieSettings } from '../lyrics/MovieSettings'
import { ResourceButton } from '../../ui/ResourceTools'
import { localSections, useLocalSettings } from './LocalLibrarySettings'
import { askUser } from '../../ui/DecisionDialog'
import { sorts } from '../../../../core/lists'
import { sourceIcon } from '../tracks/TrackBadges'
import { audioLevels, audioNames, choosePlaybackQuality, qualityMarks } from '../../../../shared/quality'
import { videoLimits } from '../../../../shared/sources'
import { supportsSheets } from '../../../../shared/sheets'
import type { Theme } from '../../../../core/theme'
import { useState, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { connectionSections, useConnections } from './Connections'
import { desktopSections } from './DesktopSettings'
import { graphicsSections } from './GraphicsSettings'
import { storageSections, useStorage } from './StorageSettings'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import { miniSections } from './MiniSettings'
import { SectionTips, ResetTips } from './SectionTips'
import { BarPreview, FineTiming, LookupStatus, LyricRules, OrderEditor } from './PlayerChoices'
import { SongCard } from '../player/SongCard'
import { sourceName } from '../../../../shared/catalogue'
import { lyricProviders, bindSongTheme } from '../../../../shared/playerChoices'
import { playbackSections } from './PlaybackSettings'
import { sourceSections } from './SourceSettings'
import { ColorSetting, SettingExplanation, SettingRow } from './SettingExplanation'
import { ThemeEditor } from './ThemeEditor'
import { helpTip } from './settingHelp'
import { QuickStart, type GuidePage } from '../library/LibraryDialogs'
import { StartCard } from '../library/QuickStart'
import { guidedStart, type Guide } from '../library/useQuickStart'
import { Check, ChevronRight, Archive, ArchiveRestore, Link2 } from 'lucide-react'
import { privateMode } from '../../../../shared/playHistory'
import { active, defaults, spectrumDefaults, type Prefs } from '../../../../shared/model'
import { TrackInfo } from '../tracks/TrackInfo'
import { SourcePicker } from '../tracks/SourcePicker'
import { SpectrumSettings } from '../spectrum/SpectrumSettings'
import { FoliaDisplayControls, FoliaPool, foliaDisplayEntries } from './FoliaDisplayControls'
import catalog from '../../../../shared/catalog.json'
import { RecordingPanel } from './Recordings'
import { QueueSaveScope } from '../player/QueueSaveScope'
import { RuntimeReport, DeveloperTools } from './DeveloperPanel'
import { EngineReport, EngineChecks } from './EngineReport'
import { SoundStudio } from '../effects/SoundStudio'
import { Shortcuts, Network, ReadingEditor } from './SettingsParts'
import { RevertSettings } from './RevertSettings'
import { PageDefaults } from './PageDefaults'
import { Background, About, PaletteSettings, backgroundFields, paletteFields } from './Appearance'
import { Ambient } from '../../ui/Ambient'
import { windowPresets } from '../../../../core/layout'
import { SettingsPanel, FontPicker, settingsPages, type SettingsTab, type SectionRequest } from './SettingsPanel'
import { useDialogFocus } from '../../ui/Popups'
import { Icon, Segments, SegmentSetting } from '../../ui/Controls'
import { DesktopChoices, DesktopLyricPreview } from '../lyrics/DesktopLyrics'
import { Slider, ClearField } from '../../ui/Inputs'
import { Btn } from '../../ui/Btn'
import type { Shared } from '../../App'

type ThemeBrowseKind = 'all' | 'base' | 'season' | 'landscape' | 'festival' | 'custom'
const themeBrowseKinds: readonly ThemeBrowseKind[] = ['all', 'base', 'season', 'landscape', 'festival', 'custom']
export function Options({
  s,
  en,
  send,
  set,
  open,
  visit,
  guide,
  panel,
  theme,
  bins,
  themePreview,
  preview,
  time
}: Shared & {
  theme: Theme
  bins: number[]
  panel: string
  visit: (page: GuidePage) => void
  guide: Guide
  themePreview: string | Theme
  preview: (v: string | Theme) => void
  time: number
}) {
  const p = s.prefs,
    t = active(s),
    privateSong = privateMode(s) || !!s.privateTrack,
    cn = (a: string, b: string) => (en ? b : a)
  const [kind, id, pref] = panel.split(':'),
    list = s.lists.find((l) => l.id === id)
  const [pending, savePending] = useState(false)
  const fromQueue = kind === 'saveQueue'
  const upcoming = s.queueView?.upcoming.length ?? 0
  const emptyScope = fromQueue && !(pending ? upcoming : s.queue.length)
  const [name, text] = useState(list?.title || ''),
    [nativeDevices, nativeOutputs] = useState<import('../../../../shared/output').Endpoint[]>([]),
    [devices, outputs] = useState<MediaDeviceInfo[]>([])
  // Snapshot the mode when entering from the player. A shuffle during editing
  // must never move a draft to the next track's effect.
  const [selectedStyle, editStyle] = useState(() => panel === 'style:current' ? p.style : '')
  const fromSearch = kind === 'style' && id === 'normal'
  const editMode = fromSearch ? 'normal' : selectedStyle
  const regularCustom = kind === 'style' && (!sameAppearance(p.regularLook, defaults.regularLook) ||
    (Object.keys(regularLabels) as (keyof typeof regularLabels)[]).some(key => p[key] !== defaults[key]))
  const editing = kind === 'style' && editMode
  const styleOrigin = useRef<{ top: number; selector: string } | undefined>(undefined)
  function tuneStyle(mode: string, current = false) {
    styleOrigin.current = {
      top: dialog.current?.querySelector('.body')?.scrollTop ?? 0,
      selector: current ? '.style-tune-current' : '[data-edit="' + CSS.escape(mode) + '"]'
    }
    editStyle(mode)
  }
  function backToStyles() {
    if (!styleOrigin.current && id === 'current') styleOrigin.current = { top: 0, selector: '.style-tune-current' }
    editStyle('')
    if (fromSearch) open('style')
  }
  const [styleScope, styleTab] = useState(() => Number(choice('tab', 'styles.scope', ['0','1','2','3'], '0'))),
    [styleFilter, filterStyle] = useText('styles.filter')
  useRecord('tab', 'styles.scope', String(styleScope), kind === 'style')
  const customStyle = (mode: string) => {
    if (mode === 'normal') return regularCustom
    if (mode !== 'tune') return !!p.foliaProfiles?.[mode]
    // Tune also stores these four settings outside the per-effect profile.
    return p.tuneCharacter !== defaults.tuneCharacter || p.tuneScene !== defaults.tuneScene ||
      p.tuneKeywordColors !== defaults.tuneKeywordColors || p.tuneKeywords !== defaults.tuneKeywords ||
      Object.keys(p.foliaProfiles?.tune ?? {}).some(key => key !== 'tuning')
  }
  const currentStyle = kind === 'style' && catalog.styles.find(item => item.id === p.style)
  const styleRows = kind !== 'style' || editing ? [] : (
    styleScope === 0 || styleScope === 3
      ? catalog.styles
      : (styleScope === 1 ? s.styleStars : s.styleRecent).flatMap((id) =>
          catalog.styles.filter((v) => v.id === id)
        )
  ).filter((v) => {
    if (styleScope === 3 && !customStyle(v.id)) return false
    const extra = v.id === 'nebbia' ? ' AI 笔顺 handwriting stroke full6 own2'
      : v.id === 'normal' ? ' ' + Object.values(regularSearch).flat().join(' ') : ''
    const family = v.id === 'normal' ? 'LightMusic' : v.id.startsWith('mod:') ? 'Folium' : 'Folia'
    return (v.zh + ' ' + v.en + ' ' + v.id + ' ' + family + extra).toLowerCase().includes(styleFilter.trim().toLowerCase())
  })
  const [scope, sortThemes] = useState(0)
  const [themeKind, setThemeKind] = useState<ThemeBrowseKind>('all')
  const [themeFilter, filterTheme] = useText('themes.filter', 'search')
  const [recent, snapshotRecent] = useState(s.themeRecent)
  const draft = kind === 'theme' && typeof themePreview === 'object' ? themePreview : undefined
  const chosen = scope === 3 && typeof themePreview === 'string' ? themePreview : p.theme
  const all: Theme[] = [...catalog.themes, ...s.themes]
  const original = all.find((x) => x.id === (draft?.id ?? (chosen || p.theme))) || all[0]
  const listIds =
    scope === 1 ? s.themeStars : scope === 2 ? recent : scope === 3 ? s.themeArchive : all.map((t) => t.id)
  const themeCategory = (theme: Theme): ThemeBrowseKind => {
    const category = theme.category as ThemeBrowseKind | undefined
    return category && themeBrowseKinds.includes(category)
      ? category
      : s.themes.some((item) => item.id === theme.id)
        ? 'custom'
        : 'base'
  }
  const categoryLabel = (category: ThemeBrowseKind) =>
    ({
      all: cn('全部类型', 'All types'),
      base: cn('基础', 'Foundation'),
      season: cn('季节', 'Seasonal'),
      landscape: cn('风景', 'Scenic'),
      festival: cn('节日', 'Festival'),
      custom: cn('自定义', 'Custom')
    })[category]
  const sceneLabel = (scene: string) =>
    ({
      home: cn('首页', 'Home'),
      player: cn('播放页', 'Player'),
      lyrics: cn('歌词', 'Lyrics'),
      island: cn('音乐岛', 'Island')
    })[scene] || scene
  const query = themeFilter.trim().toLowerCase()
  const filtered = listIds.flatMap((id) =>
    all.filter((t) => t.id === id && s.themeArchive.includes(id) === (scope === 3))
  ).filter((t) => {
    const category = themeCategory(t)
    return (
      (themeKind === 'all' || category === themeKind) &&
      (!query || (t.zh + ' ' + t.en + ' ' + t.id).toLowerCase().includes(query))
    )
  })
  const archivedSelection =
    scope === 3 && filtered.some((item) => item.id === chosen) && s.themes.some((item) => item.id === chosen)
  const title: Record<string, string> = {
    settings: cn('设置', 'Settings'),
    guide: cn('首次使用指南', 'Quick start'),
    theme: draft ? cn('编辑主题副本', 'Edit theme copy') : cn('主题与配色', 'Themes'),
    style: cn('歌词样式', 'Lyric style'),
    background: cn('背景', 'Background'),
    lyricFile:
      cn('查看歌词文件', 'View lyrics file') + (s.lyricFormat ? ' · ' + s.lyricFormat.toUpperCase() : ''),
    spectrum: cn('频谱设置', 'Spectrum settings'),
    equalizer: cn('音效与均衡器', 'Effects & equalizer'),
    themeLibrary: cn('选择与编辑主题', 'Browse and edit themes'),
    effects: cn('音效', 'Effects'),
    saveQueue: cn('将队列另存为歌单', 'Save queue as playlist'),
    create: cn('新建歌单', 'New playlist'),
    rename: cn('管理歌单', 'Edit playlist'),
    sourceChoice: cn('手动换源', 'Switch source'),
    info: t?.video ? cn('视频信息', 'Video details') : cn('音频信息', 'Track information')
  }
  // The floating handle leaves the tree while a panel is open.
  const fromScratch = panel === 'settings:appearance:scratchHandle'
  const dialog = useDialogFocus<HTMLElement>(
    kind,
    fromQueue
      ? '.qb-content:not([hidden]) .qb-manage, .queue-trigger'
      : fromScratch
        ? '.scratch-handle, .library-wrap:not(:has(.scratch-handle)) .nav[aria-current]'
        : kind === 'guide' ? '.library .nav[aria-current]' : undefined
  )
  useLayoutEffect(() => {
    if (kind !== 'theme' || scope !== 3 || !chosen || s.themeArchive.includes(chosen)) return
    preview('')
    const panel = dialog.current
    const target =
      panel?.querySelector<HTMLElement>('.themes button') ??
      panel?.querySelector<HTMLInputElement>('.theme-filter-row input')
    target?.focus()
  }, [kind, scope, chosen, s.themeArchive, preview, dialog])
  const [lyricSource, showLyricSource] = useState('')
  useEffect(() => {
    if (kind !== 'lyricFile') return
    let cancelled = false
    showLyricSource('')
    void window.light.send({ type: 'lyricText', session: s.session }).then((text) => {
      if (!cancelled) showLyricSource(text)
    })
    return () => {
      cancelled = true
    }
  }, [kind, s.session, s.lines.length, s.lyricFormat])
  // settings:<page>[:<pref>] is an explicit destination. Plain settings resumes browsing.
  const destination = kind === 'settings' && id?.replace(/^guide-/, '')
  const linkedTab = destination && Object.hasOwn(settingsPages, destination) ? destination as SettingsTab : undefined
  const linkedPref = id === 'guide-storage' ? 'legacyFolder' : id === 'guide-local' ? 'recursive' : pref
  const sectionRequest = useRef<SectionRequest | undefined>(
    panel==='settings:lyrics:movie'?{target:'movie'}:
    linkedTab ? (linkedPref ? { pref: linkedPref, align: fromScratch ? 'row' : 'section' } : { index: 0 }) : undefined
  )
  const [tab, changeTab] = useState<SettingsTab>(() => {
    if (linkedTab) return linkedTab
    const prior = recall('settings', 'settings.tab')
    return kind === 'settings' && !id && prior && Object.hasOwn(settingsPages, prior) ? prior as SettingsTab : 'appearance'
  })
  function linkTo(page: SettingsTab, target: SectionRequest = { index: 0 }) {
    sectionRequest.current = target
    changeTab(page)
  }
  const settingLink = (page: SettingsTab, pref: keyof Prefs, label: string) => (
    <button type="button" className="link" onClick={() => linkTo(page, { pref, focus: true })}>
      {label}
      <ChevronRight size={15} aria-hidden />
    </button>
  )
  useRecord('settings', 'settings.tab', tab, kind === 'settings')
  useBrowsePosition(dialog, kind === 'style' && !editing && !styleFilter ? 'styles.' + styleScope : '', undefined, '.body')
  // Returning from a specific effect takes precedence over the older saved tab position.
  useLayoutEffect(() => {
    const origin = styleOrigin.current
    const body = dialog.current?.querySelector('.body')
    if (!body || editing || !origin) return
    styleOrigin.current = undefined
    body.scrollTop = origin.top
    const target = body.querySelector<HTMLElement>(origin.selector) ?? body.querySelector<HTMLElement>('.style-tools input')
    target?.focus({ preventScroll: true })
    if (target && id === 'current' && origin.top === 0)
      target.scrollIntoView({ block: 'nearest' })
  }, [editing, id])
  const settingsSession = useRef<string | undefined>(undefined)
  const connections = useConnections(kind === 'settings' && tab === 'connections')
  const storage = useStorage(kind === 'settings' && tab === 'storage', p)
  const localStore = useLocalSettings(kind === 'settings' && tab === 'local', s, en)
  const motion = useMotion(p)
  const stylePane = useRef<HTMLDivElement>(null)
  usePaneMotion(stylePane, editMode, motion.overlays || p.powerSave)
  useEffect(() => {
    if (kind !== 'settings' || tab !== 'output' || p.output === 'browser') return
    let done = false
    const enumerate = () =>
      void window.light
        .endpoints()
        .then((list) => {
          if (!done) nativeOutputs(list)
        })
        .catch(() => {})
    enumerate()
    navigator.mediaDevices.addEventListener('devicechange', enumerate)
    return () => {
      done = true
      navigator.mediaDevices.removeEventListener('devicechange', enumerate)
    }
  }, [kind, tab, p.output])
  const presets = ['{title} - {artist}', '{artist} - {title}']
  const customName = !presets.includes(p.downloadPattern)
  const sharedParts = { s, set, en, send }
  const close = () => open('')
  const explain = (k: keyof Prefs, label: string, control: ReactNode) => (
    <SettingExplanation key={k} pref={k} title={label} en={en}>
      {control}
    </SettingExplanation>
  )
  const range = (k: keyof Prefs, label: string, min: number, max: number, step = 1) =>
    explain(
      k,
      label,
      <Slider
        label={label}
        min={min}
        max={max}
        step={step}
        value={Number(k === 'deskShade' ? p.deskShade || 65 : p[k])}
        neutral={k === 'speed' || k === 'videoSpeed' ? 1 : min < 0 && max > 0 ? 0 : undefined}
        change={(n) => set({ [k]: n })}
      />
    )
  const check = (k: keyof Prefs, label: string, disabled = false) =>
    explain(
      k,
      label,
      <label>
        <span>{label}</span>
        <input type="checkbox" disabled={disabled} checked={!!p[k]} onChange={() => set({ [k]: !p[k] })} />
      </label>
    )
  const shuffleStyles = check('foliaRandom', cn('切歌时自动切换 Folia 样式', 'Switch Folia styles on track change'))
  const quality = (
    k: 'playQuality' | 'downloadQuality' | 'mvQuality' | 'mvDownloadQuality',
    label: string
  ) => {
    if (k === 'mvQuality' || k === 'mvDownloadQuality')
      return explain(
        k,
        label,
        <SegmentSetting
          title={label}
          value={String(p[k])}
          options={videoLimits.map((n) => [String(n), n === 2160 ? '4K' : n === 1440 ? '2K' : n + 'p'])}
          change={(value) => set({ [k]: Number(value) })}
        />
      )
    const mark = qualityMarks[audioLevels.indexOf(p[k])]
    return explain(
      k,
      label,
      <label>
        <span>{label}</span>
        <select
          aria-label={label}
          className={mark ? 'audio-quality' : undefined}
          style={mark ? sourceIcon(mark, 'quality') : undefined}
          value={p[k]}
          onChange={(e) => {
            const tier = audioLevels.find((level) => String(level) === e.target.value)
            if (tier !== undefined)
              set(k === 'playQuality' ? choosePlaybackQuality(tier, p.preferLossless) : { downloadQuality: tier })
          }}
        >
          {audioLevels.map((v, i) => (
            <option
              key={v}
              value={v}
              className="source-option"
              aria-label={v === 'hires' ? 'Hi-Res' : undefined}
              style={sourceIcon(qualityMarks[i], 'quality')}
            >
              {cn(audioNames[i][0], audioNames[i][1])}
            </option>
          ))}
        </select>
      </label>
    )
  }
  const segmented = (k: keyof Prefs, label: string, options: string[][]) =>
    explain(
      k,
      label,
      <SegmentSetting
        title={label}
        value={String(p[k])}
        options={options}
        change={(value) => set({ [k]: value })}
      />
    )
  const selectOne = (k: keyof Prefs, label: string, options: string[][]) =>
    explain(
      k,
      label,
      <label>
        <span>{label}</span>
        <select value={String(p[k])} onChange={(e) => set({ [k]: e.target.value })}>
          {options.map(([v, l]) => (
            <option value={v} key={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
    )
  useEffect(() => {
    const enumerate = () =>
      void navigator.mediaDevices
        .enumerateDevices()
        .then((x) =>
          outputs(x.filter((d) => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default'))
        )
        .catch(() => {})
    enumerate()
    navigator.mediaDevices.addEventListener('devicechange', enumerate)
    return () => navigator.mediaDevices.removeEventListener('devicechange', enumerate)
  }, [])
  if (kind === 'effects') return <SoundStudio {...sharedParts} dialog={dialog} bins={bins} close={close} />

  return (
    <div
      className={'backdrop ' + (editing ? 'style-adjust' : kind)}
      onKeyDown={(e) => {
        if (kind === 'style' && !editing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
          e.preventDefault()
          stylePane.current?.querySelector<HTMLInputElement>('.style-tools input')?.select()
        }
        if (editing && e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault()
          backToStyles()
        }
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        ref={dialog}
        className={kind === 'theme' && draft ? 'dialog editing-theme' : 'dialog'}
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        aria-label={title[kind]}
      >
        {!editing && !s.materialActive && kind !== 'guide' && !draft && (
          <Ambient s={s} scene="dialog" theme={theme} />
        )}
        {!editing && (
          <div className="row">
            <h2>{title[kind]}</h2>
            <div className="grow" />
            <Btn title={cn('关闭', 'Close')} click={close}>
              <Icon name="close" />
            </Btn>
          </div>
        )}
        <div className="body" ref={kind === 'style' ? stylePane : undefined} key={draft ? 'editor' : 'body'}>
          {kind === 'lyricFile' && !lyricSource && s.loadingLyrics ? (
            <p role="status"><BusyIcon />{cn('正在加载歌词…', 'Loading lyrics…')}</p>
          ) : kind === 'lyricFile' && (
            <textarea
              aria-label={title.lyricFile}
              readOnly
              value={lyricSource || cn('暂无歌词', 'No lyrics available')}
            />
          )}
          {kind === 'guide' && guidedStart && <StartCard s={s} en={en} send={send} guide={guide} />}
          {kind === 'guide' && !guidedStart && (
            <QuickStart
              s={s}
              en={en}
              time={time}
              send={send}
              visit={visit}
              settings={(tab) => open('settings:guide-' + tab)}
            />
          )}
          {(kind === 'create' || kind === 'saveQueue' || kind === 'rename') && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (name.trim() && !emptyScope) {
                  send(
                    list
                      ? { type: 'rename', id, name }
                      : { type: 'create', name, fromQueue, pending: fromQueue && pending }
                  )
                  close()
                }
              }}
            >
              <input
                className="name"
                aria-label={cn('歌单名称', 'Playlist name')}
                placeholder={fromQueue ? cn('输入歌单名称', 'Enter a playlist name') : cn('歌单名称', 'Name')}
                value={name}
                onChange={(e) => text(e.target.value)}
                maxLength={100}
                autoFocus
              />
              {fromQueue && (
                <QueueSaveScope
                  en={en}
                  total={s.queue.length}
                  upcoming={upcoming}
                  pending={pending}
                  change={savePending}
                />
              )}
              <div className="row">
                {list && (
                  <button
                    type="button"
                    className="pill delete-list"
                    onClick={async () => {
                      const answer = await askUser({
                        kind: 'playlist',
                        danger: true,
                        title: cn('移除该歌单？', 'Remove playlist?'),
                        description: cn(
                          '移除后无法撤销。磁盘上的文件和其他歌单都会保留。',
                          'This cannot be undone. Your files and other playlists will stay intact.'
                        ),
                        items: [{ title: list.title, badge: list.ids.length + cn(' 首', ' tracks') }],
                        confirm: cn('移除歌单', 'Remove playlist')
                      })
                      if (answer === 'confirm') {
                        send({ type: 'delete', id })
                        close()
                      }
                    }}
                  >
                    <Icon name="deletePlaylist" size={16} />
                    {cn('删除', 'Delete')}
                  </button>
                )}
                <div className="grow" />
                {fromQueue && (
                  <button type="button" className="pill" onClick={close}>
                    <Icon name="cancelEdit" size={16} />
                    {cn('取消', 'Cancel')}
                  </button>
                )}
                <button className="pill primary" type="submit" disabled={!name.trim() || emptyScope}>
                  <Icon
                    name={list ? 'edit' : fromQueue ? (pending ? 'saveUpcoming' : 'saveQueue') : 'newPlaylist'}
                    size={16}
                  />
                  {cn('保存', 'Save')}
                </button>
              </div>
            </form>
          )}
          {kind === 'info' && <TrackInfo s={s} en={en} send={send} set={set} time={time} open={open} />}
          {kind === 'sourceChoice' && <SourcePicker s={s} en={en} open={open} />}
          {kind === 'theme' && draft && (
            <ThemeEditor draft={draft} image={original.image} edit={preview} en={en} />
          )}
          {kind === 'theme' && !draft && (
            <>
              <SettingExplanation pref="theme" title={cn('选择主题', 'Choosing a theme')} en={en} />
              <div className="theme-overview">
                <div className="theme-overview-art" aria-hidden="true">
                  {original.image ? (
                    <img
                      src={'light://theme/' + original.image}
                      alt=""
                      style={{ objectPosition: original.imagePosition || '50% 50%' }}
                    />
                  ) : (
                    <span style={{ background: original.background }} />
                  )}
                </div>
                <div className="theme-overview-copy">
                  <strong>{en ? original.en : original.zh}</strong>
                  <small className="theme-overview-meta">
                    <span>{categoryLabel(themeCategory(original))}</span>
                    {original.dynamicBackground && <span>{cn('适合动态背景', 'Dynamic-ready')}</span>}
                  </small>
                  {!!original.recommendedFor?.length && (
                    <small className="theme-overview-scenes">
                      {cn('推荐场景', 'Recommended for') + ' · ' + original.recommendedFor.map(sceneLabel).join(' · ')}
                    </small>
                  )}
                </div>
              </div>
              <div className="theme-tools theme-scope-row">
                <Segments
                  label={cn('主题分类', 'Theme category')}
                  value={scope}
                  items={
                    en ? ['All', 'Favorites', 'Recent', 'Archive'] : ['全部', '收藏', '最近使用', '已归档']
                  }
                  change={(i) => {
                    // Keep cards in place while choosing from Recent, including on double-click.
                    if (i === 2) snapshotRecent(s.themeRecent)
                    sortThemes(i)
                    preview('')
                  }}
                />
                <div className="grow" />
                {scope === 3 ? (
                  <div
                    className="theme-tools theme-archive-actions"
                    role="group"
                    aria-label={cn('归档操作', 'Archive actions')}
                  >
                    <button
                      type="button"
                      disabled={!archivedSelection}
                      {...helpTip('restoreTheme', en)}
                      onClick={() => {
                        send({ type: 'archiveTheme', id: chosen })
                        close()
                      }}
                    >
                      <ArchiveRestore size={16} />
                      {cn('恢复主题', 'Restore')}
                    </button>
                    <button
                      type="button"
                      className="delete-theme"
                      disabled={!archivedSelection}
                      {...helpTip('deleteTheme', en)}
                      onClick={() => send({ type: 'deleteTheme', id: chosen })}
                    >
                      <Icon name="deleteTheme" size={16} />
                      {cn('永久删除', 'Delete permanently')}
                    </button>
                  </div>
                ) : (
                  <>
                    <button aria-pressed={s.themeStars.includes(chosen)} onClick={() => send({ type: 'starTheme', id: chosen })}>
                      <Icon size={16} name={s.themeStars.includes(chosen) ? 'starredTheme' : 'starTheme'} />
                      {s.themeStars.includes(chosen) ? cn('已收藏', 'Saved') : cn('收藏主题', 'Favorite')}
                    </button>
                    <button
                      onClick={() =>
                        preview({
                          ...original,
                          zh: ((en ? original.en : original.zh) + cn(' 副本', ' copy')).slice(0, 80),
                          mode: original.mode === 'LIGHT' ? 'LIGHT' : 'DARK'
                        })
                      }
                    >
                      <Icon name="editTheme" />
                      {cn('复制并编辑', 'Edit a copy')}
                    </button>
                  </>
                )}
              </div>
              <div className="theme-filter-row">
                <div className="theme-kind-filter" role="group" aria-label={cn('主题类型', 'Theme type')}>
                  {themeBrowseKinds.map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={themeKind === value ? 'on' : ''}
                      aria-pressed={themeKind === value}
                      onClick={() => setThemeKind(value)}
                    >
                      {categoryLabel(value)}
                    </button>
                  ))}
                </div>
                <div className="theme-search">
                  <ClearField
                    aria-label={cn('搜索主题', 'Search themes')}
                    placeholder={cn('搜索主题名称', 'Search themes')}
                    value={themeFilter}
                    change={filterTheme}
                    clearLabel={cn('清除主题搜索', 'Clear theme search')}
                    searchIcon="search"
                  />
                  <span role="status" aria-atomic="true">
                    {filtered.length + cn(' 个主题', filtered.length === 1 ? ' theme' : ' themes')}
                  </span>
                </div>
              </div>
              <Reveal>
                {!filtered.length && (
                  <div className="theme-empty" role="status">
                    <Icon name="themeSettings" size={24} aria-hidden="true" />
                    <strong>
                      {query
                        ? cn('未找到匹配的主题', 'No matching themes')
                        : cn('这个分类还没有主题', 'No themes in this category')}
                    </strong>
                    <p>
                      {query || themeKind !== 'all'
                        ? cn(
                            '没有符合当前筛选的主题，试试清除类型或搜索条件。',
                            'No themes match these filters. Clear a type or search term to continue.'
                          )
                        : scope === 1
                        ? cn(
                            '收藏喜欢的主题后，它们会集中显示在这里。',
                            'Favorite a theme to collect it here.'
                          )
                        : scope === 2
                          ? cn(
                              '应用主题后会自动记录最近使用。',
                              'Applied themes appear here automatically.'
                            )
                          : scope === 3
                            ? cn(
                                '归档的主题仍可恢复，也可以导入新的主题文件。',
                                'Archived themes can be restored or replaced with an imported theme.'
                              )
                            : cn(
                                '主题列表暂时为空，可以导入 LMT 或从当前主题开始编辑。',
                                'The theme list is empty. Import an LMT file or edit the current theme to get started.'
                              )}
                    </p>
                    <div className="theme-empty-actions">
                      {(query || themeKind !== 'all') && (
                        <button
                          className="pill"
                          onClick={() => {
                            setThemeKind('all')
                            filterTheme('')
                          }}
                        >
                          {cn('清除筛选', 'Clear filters')}
                        </button>
                      )}
                      {!query && themeKind === 'all' && scope !== 0 && (
                        <button
                          className="pill"
                          onClick={() => {
                            sortThemes(0)
                            preview('')
                          }}
                        >
                          {cn('查看全部主题', 'View all themes')}
                        </button>
                      )}
                      <button
                        className="pill primary"
                        onClick={() => {
                          send({ type: 'importTheme' })
                          close()
                        }}
                      >
                        <Icon name="importTheme" size={15} />
                        {cn('导入 LMT', 'Import LMT')}
                      </button>
                    </div>
                  </div>
                )}
              </Reveal>
              <div className="themes" data-theme-count={filtered.length}>
                {filtered.map((th) => (
                  <button
                    key={th.id}
                    className={chosen === th.id ? 'chosen' : ''}
                    data-theme-id={th.id}
                    aria-label={cn(th.zh, th.en)}
                    aria-pressed={chosen === th.id}
                    onClick={() => {
                      if (scope === 3) preview(th.id)
                      else if (th.id !== p.theme) set({ theme: th.id })
                    }}
                    onDoubleClick={() => {
                      if (scope !== 3) close()
                    }}
                  >
                    {th.image ? (
                      <img
                        src={'light://theme/' + th.image}
                        alt=""
                        style={{ objectPosition: th.imagePosition || '50% 50%' }}
                      />
                    ) : (
                      <span style={{ background: th.background, width: '100%', height: 74 }} />
                    )}
                    <span className="theme-card-name">
                      <span>{en ? th.en : th.zh}</span>
                      {chosen === th.id && <Check aria-hidden />}
                    </span>
                    <span className="theme-card-meta">
                      <small>{categoryLabel(themeCategory(th))}</small>
                      {th.dynamicBackground && <small>{cn('动态背景', 'Dynamic')}</small>}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
          {editing && (
            <EffectStudio
              key={editMode}
              mode={editMode}
              {...{ s, en, theme, bins, time, close }}
              focusSetting={id === 'normal' ? pref : undefined}
              back={backToStyles}
            />
          )}
          {kind === 'background' && (
            <div className="pref-card">
              <Background {...sharedParts} theme={theme} bins={bins}
                initialScene={id === 'visual' || id === 'player' ? id : 'home'} />
            </div>
          )}
          {kind === 'style' && !editing && (
            <>
              <SettingExplanation pref="style" title={cn('显示效果', 'Lyric layout')} en={en} />
              {shuffleStyles}
              <FoliaPool prefs={p} en={en} set={set} song={privateSong || t?.video ? undefined : t}
                tempo={s.styleTempo} send={send} session={s.session} expanded={id === 'director'} />
              <div className="row style-tools">
                <button className="style-tune-current" onClick={() => tuneStyle(p.style, true)}
                  aria-label={cn('调整当前效果', 'Tune current')} data-tip={cn('调整当前效果', 'Tune current')}>
                  <Icon name="styleControls" size={16} />
                  <span>{currentStyle ? cn(currentStyle.zh, currentStyle.en) : p.style}</span>
                </button>
                <Segments
                  label={cn('样式分类', 'Style category')}
                  value={styleScope}
                  change={styleTab}
                  items={en ? ['All', 'Saved', 'Recent', 'Tuned'] : ['全部', '收藏', '最近使用', '已调整']}
                />
                <ClearField
                  className="pattern"
                  searchIcon="search"
                  aria-label={cn('查找样式', 'Find style')}
                  placeholder={cn('查找样式', 'Find style')}
                  value={styleFilter}
                  change={filterStyle}
                  clearLabel={cn('清除样式搜索', 'Clear style search')}
                />
              </div>
              <div className="styles">
                {styleRows.map((l) => (
                  <div key={l.id} className={'style-item ' + (p.style === l.id ? 'selected' : '')}>
                    <button
                      data-style={l.id}
                      aria-label={cn(l.zh, l.en)}
                      aria-pressed={p.style === l.id}
                      data-tip={en ? l.en : l.zh}
                      onClick={() => {
                        set({ style: l.id })
                        close()
                      }}
                    >
                      <span>{cn(l.zh, l.en)}</span>
                      {p.style === l.id && <Check size={14} aria-hidden />}
                    </button>
                    <button
                      className="style-edit"
                      data-edit={l.id}
                      data-custom={customStyle(l.id)}
                      data-tip={cn('调整 ', 'Tune ') + (en ? l.en : l.zh)}
                      aria-label={cn('调整 ', 'Tune ') + (en ? l.en : l.zh)}
                      onClick={() => tuneStyle(l.id)}
                    >
                      <Icon name="styleControls" size={15} />
                    </button>
                    <button
                      className="style-star"
                      aria-pressed={s.styleStars.includes(l.id)}
                      {...iconHint((s.styleStars.includes(l.id)
                          ? cn('取消收藏样式 ', 'Unsave style ')
                          : cn('收藏样式 ', 'Save style ')) + cn(l.zh, l.en))}
                      onClick={() => send({ type: 'starStyle', id: l.id })}
                    >
                      <Icon size={15} name={s.styleStars.includes(l.id) ? 'starredStyle' : 'starStyle'} />
                    </button>
                  </div>
                ))}
                {!styleScope && !styleFilter && <div className="style-item">
                  <button type="button" data-tip={cn('启用随机切换，保留本曲固定和固定随机记忆', 'Enable shuffle, keeping pins and remembered draws')} onClick={() => {
                    send({ type: 'styleDirector', action: 'activate', session: s.session })
                    close()
                  }}>{cn('随机', 'Shuffle')}</button>
                </div>}
              </div>
              <Reveal>
                {!styleRows.length && <p>{cn('暂无符合条件的样式', 'No matching styles')}</p>}
              </Reveal>
            </>
          )}
          {kind === 'settings' && (
            <SettingsPanel
              tab={tab}
              lesson={<SectionTips key={tab} en={en} page={tab} mode={p.tipsMode} touch={p.tipsTouch}/>}
              pageAction={tab !== 'engine' && (
                <PageDefaults key={tab} page={tab} title={settingsPages[tab][en ? 2 : 1]}
                  s={s} en={en} active={settingsSession} connections={connections} />
              )}
              changeTab={changeTab}
              sectionRequest={sectionRequest}
              initialQuery={panel.startsWith('settings:query:') ? panel.slice('settings:query:'.length) : undefined}
              en={en}
              reduce={motion.settings}
              reduceOverlays={motion.overlays}
              pages={{
                graphics: graphicsSections(sharedParts),
                desktop: desktopSections({
                  ...sharedParts,
                  check,
                  range,
                  segmented,
                  lyrics: () => linkTo('lyrics', { pref: 'desktop' })
                }),
                appearance: [
                  {
                    title: cn('字体', 'Fonts'),
                    entries: [cn('界面字体', 'Interface font'), cn('歌词字体', 'Lyrics font')],
                    keywords:
                      '系统字体 导入字体 系统字库 本地 字体文件 导入外部字体 System fonts import TTF OTF 鸿蒙 小米 像素 思源黑体 字体 字型 HarmonyOS MiSans Source Han Sans Pixel Typefaces 字体 Fonts',
                    body: (
                      <>
                        <FontPicker {...sharedParts} />
                        <p className="pref-note">
                          {cn(
                            '本应用使用 HarmonyOS Sans、MiSans、思源黑体和缝合像素字体。许可信息见「关于」。',
                            'This app uses HarmonyOS Sans, MiSans, Source Han Sans and Fusion Pixel. See About for license information.'
                          )}
                        </p>
                      </>
                    )
                  },
                  {
                    title: cn('窗口与列表', 'Window & list'),
                    keywords:
                      '滚轮 尺寸 记住 位置 自适应 阴影 圆角 紧凑 窗口与列表 Window & list size bounds',
                    body: (
                      <>
                        {selectOne('windowSize', cn('主窗口尺寸', 'Window size'), [
                          ['default', cn('默认', 'Default')],
                          ...windowPresets.map((width) => [
                            width,
                            width === 'auto'
                              ? cn('适应屏幕', 'Fit display')
                              : width + ' × ' + (Number(width) * 5) / 8
                          ])
                        ])}
                        {check('rememberWindow', cn('记住主窗口位置和大小', 'Remember window bounds'))}
                        {check('showSongPlays', cn('显示歌曲播放量', 'Show song play counts'))}
                        {check('compact', cn('紧凑列表', 'Compact rows'))}
                        {check('shadow', cn('窗口阴影', 'Window shadow'))}
                        {segmented('corners', cn('界面圆角', 'Corner radius'), [
                          ['small', cn('小', 'Small')],
                          ['normal', cn('标准', 'Normal')],
                          ['large', cn('大', 'Large')]
                        ])}
                        {range('wheelStep', cn('滚轮步长（像素）', 'Wheel step (px)'), 40, 600, 10)}
                      </>
                    )
                  },
                  {
                    title: cn('进度条标记', 'Timeline markers'),
                    keywords:
                      '控制按钮 高潮 副歌 开唱 进度条 自动识别 提前分析 本地 缓存 歌词 音频分析 频谱 cache offline chorus climax vocal timeline detection audio analysis',
                    body: (
                      <>
                        {check('showSongSections', cn('显示歌曲片段标记', 'Show song markers'))}
                        {check('showChorus', cn('显示副歌', 'Show choruses'), !p.showSongSections)}
                        {check(
                          'autoDetectChorus',
                          cn('缺少标记时自动识别副歌', 'Detect missing choruses'),
                          !p.showSongSections || !p.showChorus
                        )}
                        {check(
                          'chorusAudio',
                          cn('结合播放音频分析', 'Use playback audio'),
                          !p.showSongSections || !p.showChorus || !p.autoDetectChorus
                        )}
                        {check(
                          'preAnalyzeChorus',
                          cn('提前分析本地歌曲和完整缓存', 'Analyze local and cached songs in advance'),
                          !p.showSongSections || !p.showChorus || !p.autoDetectChorus || !p.chorusAudio
                        )}
                      </>
                    )
                  },
                  {
                    title: cn('控制按钮', 'Controls'),
                    keywords: '曲谱 快进 快退 控制按钮 Controls',
                    entries: [{label:cn('底栏工具编排','Toolbar arrangement'),pref:'barLayout',aliases:'悬停 按钮 顺序 拖动 hover reorder'}],
                    body: (
                      <>
                        <OrderEditor {...sharedParts} bar/>
                        {range('barLift',cn('底栏上移（像素）','Lift bottom bar (px)'),0,Math.min(2048,Math.max(p.barLift,Math.floor(window.innerHeight/2))))}
                        {check('showSeekButtons', cn('显示快进和快退按钮', 'Show seek buttons'))}
                        {check(
                          'showSheetButton',
                          cn('在更多操作中显示曲谱', 'Show sheet music in More actions')
                        )}
                      </>
                    )
                  },
                  {
                    title: cn('播放页', 'Now playing'),
                    keywords: '沉浸式封面 专辑 布局 动效 频谱 immersive cover artwork layout spectrum',
                    entries: [{ label: title.spectrum, aliases: '显示频谱 show spectrum' }],
                    body: (
                      <>
                        <BarPreview s={s} en={en}/>
                        {segmented('cursorMode',cn('空闲时指针','Idle cursor'),[
                          ['visible',cn('显示','Visible')],['bar',cn('随播放栏','With bar')],['idle',cn('隐藏','Hide')]
                        ])}
                        {check('persistentBack',cn('收起时保留返回键','Keep Back visible'))}
                        {check('persistentTransport',cn('收起时保留播放和切歌键','Keep transport visible'))}
                        {check('hideAudioProgress',cn('隐藏播放页进度条','Hide player timeline'))}
                        {check('hideAudioTools',cn('隐藏播放页右侧工具','Hide player tools'))}
                        {check('immersiveCover', cn('沉浸式封面', 'Immersive cover'))}
                        {check('coverBounce', cn('暂停时缩放封面', 'Animate cover on pause'))}
                        {check('coverTilt', cn('封面随指针倾斜', 'Tilt cover on hover'))}
                        <button className="link" onClick={() => open('spectrum')}>
                          {title.spectrum}
                          <ChevronRight />
                        </button>
                      </>
                    )
                  },
                  {
                    title:cn('歌曲信息卡','Now playing card'),
                    keywords:'歌曲 切歌 卡片 播放页 信息位置 OBS song card',
                    body:<>
                      {segmented('cardMode',cn('切歌时显示','On track change'),[['off',cn('关闭','Off')],['timed',cn('限时','Timed')],['always',cn('常驻','Always')]])}
                      <Reveal>{p.cardMode!=='off'&&<>
                        {p.cardMode==='timed'&&range('cardSeconds',cn('显示秒数','Seconds'),1,60)}
                        {check('cardOnHome',cn('浏览时显示','In library'))}
                        {check('cardInPlayer',cn('播放页显示','In player'))}
                        {check('cardInObs',cn('在 OBS 中显示卡片','Show card in OBS'))}
                        <SongCard s={s} en={en} set={set} preview covered={false} full={false}/>
                        {range('cardX',cn('水平位置 %','Horizontal %'),0,100)}
                        {range('cardY',cn('垂直位置 %','Vertical %'),0,100)}
                      </>}</Reveal>
                    </>
                  },
                  {
                    title:cn('封面选歌','Cover browser'),
                    keywords:'封面墙 边缘 淡化 铺满 方形 手势 滑动 跟随 cover grid',
                    body:<>
                      {check('wallFollow',cn('切歌时跟随封面','Follow the playing cover'))}
                      {check('wallRemember',cn('记住浏览位置','Remember browsing position'))}
                      <Reveal>{p.wallSuite==='grid'&&check('wallCard',cn('显示歌名卡片','Show title cards'))}</Reveal>
                      {selectOne('wallSuite',cn('封面墙布局','Cover layout'),[['grid',cn('网格','Grid')],['bravais',cn('布拉维','Bravais')],['poster',cn('海报','Poster')],['radio',cn('电台','Radio')]])}
                      <Reveal>{p.wallSuite==='radio'&&check('wallRadioHide',cn('隐藏待播曲目','Hide upcoming tracks'))}</Reveal>
                      <Reveal>{p.wallSuite==='bravais'&&<>
                      {selectOne('wallLook',cn('墙体构图','Wall composition'),[['solid',cn('实墙','Solid')],['partial',cn('留窗','Windows')],['clear',cn('通透','Clear')]])}
                      {check('wallFinite',cn('布拉维首页只排一轮','Finite Bravais home'))}
                      {range('wallWindows',cn('每 12 格留窗数','Windows per 12 tiles'),1,6)}
                      {check('wallStack',cn('堆叠边缘','Stack edges'))}
                      {check('wallWide',cn('加宽信息缝','Wide strip'))}
                      {check('wallTilt',cn('倾斜集合','Tilt collections'))}
                      {selectOne('wallDirection',cn('信息缝方向','Strip direction'),[['auto',cn('自动','Auto')],['auto-reverse',cn('自动反向','Reverse auto')],['horizontal',cn('横向','Horizontal')],['vertical',cn('纵向','Vertical')]])}
                      {check('wallClear',cn('透明信息缝','Transparent strip'))}
                      {selectOne('wallStyle',cn('信息缝材质','Strip material'),[['paper',cn('纸张','Paper')],['white',cn('白纸','White')],['black',cn('黑纸','Black')],['frost',cn('磨砂','Frost')],['dots',cn('点阵','Dots')],['hatch',cn('斜线','Hatch')],['contour',cn('等高线','Contour')],['check',cn('方格','Check')]])}
                      {check('wallLyrics',cn('歌词底景','Lyric backdrop'))}
                      {check('wallBlur',cn('模糊歌词底景','Blur lyric backdrop'))}
                      </>}</Reveal>
                      <Reveal>{(p.wallSuite==='poster'||p.wallSuite==='radio')&&<>
                      {check('wallBadge',cn('仅当前曲显示徽标','Badge on current song only'))}
                      {check('wallVignette',cn('墙体暗角','Wall vignette'))}
                      {selectOne('wallTint',cn('海报着色','Poster tint'),[['accent',cn('主题色','Accent')],['base',cn('背景色','Surface')],['custom',cn('自选颜色','Custom')],['none',cn('原图','Original')]])}
                      <Reveal>{p.wallTint==='custom'&&<ColorSetting pref="wallColor" title={cn('海报颜色','Poster color')}
                        en={en} value={p.wallColor} change={wallColor => set({ wallColor })} />}</Reveal>
                      {range('wallTintAmount',cn('着色强度 %','Tint strength %'),0,100)}
                      </>}</Reveal>
                      {check('wallBleed',cn('紧密铺满','Full bleed'))}
                      {check('wallSquare',cn('直角封面','Square corners'))}
                      {range('wallMinSize',cn('边缘尺寸 %','Edge size %'),65,100)}
                      {range('wallMinOpacity',cn('边缘不透明度 %','Edge opacity %'),30,100)}
                      {check('wallShortcut',cn('封面选歌快捷键','Cover browser shortcut'))}
                      <Reveal>{p.wallShortcut&&<>
                        {selectOne('wallShortcutKey',cn('快捷字母','Shortcut key'),Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',key=>[key,key]))}
                        {segmented('wallAction',cn('按键操作','Key action'),[['search',cn('筛选','Filter')],['commands',cn('命令面板','Commands')]])}
                      </>}</Reveal>
                      {segmented('wallGesture',cn('向左滑动','Swipe left'),[['off',cn('关闭','Off')],['search',cn('筛选','Filter')],['commands',cn('命令','Commands')]])}
                    </>
                  },
                  {
                    title: cn('侧栏与快捷入口', 'Sidebar & shortcuts'),
                    keywords: '推荐 榜单 歌单 专辑 歌手 电台 MV 用户 导航 侧栏 稍后再听 速记簿 暂存 Sidebar shortcuts scratchpad listen later',
                    body: (
                      <>
                        {check('showTabText', cn('显示侧栏文字', 'Show sidebar labels'))}
                        {check('showMotto', cn('侧栏显示一言', 'Sidebar quotes'))}
                        {segmented('scratchHandle', cn('稍后再听浮签', 'Listen later handle'), [
                          ['off', cn('关闭', 'Off')], ['slim', cn('细线', 'Slim')], ['dot', cn('圆点', 'Dot')],
                          ['shapes', cn('几何', 'Shapes')], ['badge', cn('计数', 'Count')]
                        ])}
                        <Reveal>{p.scratchHandle !== 'off' && range('scratchPosition', cn('浮签位置 %', 'Handle position %'), 0, 100)}</Reveal>
                        {check('annualTabEnabled', cn('听歌报告', 'Listening report'))}
                        {check('recommendTabEnabled', cn('推荐', 'Discover'))}
                        {check('rankTabEnabled', cn('榜单', 'Charts'))}
                        {check('playlistTabEnabled', cn('歌单', 'Playlists'))}
                        {check('albumTabEnabled', cn('专辑', 'Albums'))}
                        {check('artistTabEnabled', cn('歌手', 'Artists'))}
                        {check('radioTabEnabled', cn('电台', 'Radio'))}
                        {check('mvTabEnabled', cn('MV', 'Music videos'))}
                        {check('userTabEnabled', cn('用户', 'Users'))}
                      </>
                    )
                  }
                ],
                lyrics: [
                  {
                    title: cn('显示', 'Display'),
                    keywords:
                      '本地歌词 联网匹配 online match local lyrics 文字 副歌词 翻译 繁体 罗马音 romanization 假名 注音 furigana 日语 读音 词典 修正 dictionary Japanese 逐字 显示 Display',
                    body: (
                      <>
                        {settingLink('local', 'onlineLyrics', cn('本地曲库 · 歌词来源', 'Local library · Lyrics priority'))}
                        {check('translation', cn('显示翻译', 'Show translation'))}
                        {check('furigana', cn('日语假名注音', 'Japanese furigana'))}
                        {check('romaji', cn('显示罗马音', 'Show romanization'))}
                        <Reveal>
                          {(p.romaji || (p.furigana && t)) && (
                            <ReadingEditor key={t?.id ?? ''} s={s} en={en} track={t?.id ?? ''} />
                          )}
                        </Reveal>
                        {check('traditionalLyric', cn('繁体歌词', 'Traditional Chinese lyrics'))}
                        <Reveal>
                          {!p.traditionalLyric &&
                            segmented('script', cn('主歌词字形', 'Main lyric script'), [
                              ['original', cn('原文', 'Original')],
                              ['cn', cn('简体', 'Simplified')]
                            ])}
                        </Reveal>
                        {check('wordByWord', cn('逐字高亮', 'Word-by-word highlighting'))}
                        {check('simulateLyrics', cn('普通歌词模拟逐字', 'Simulate timing for line lyrics'))}
                      </>
                    )
                  },
                  {
                    title: cn('歌词样式', 'Lyric style'),
                    entries: Object.entries(regularSearch).map(([key, names]) => ({
                      pref: key,
                      label: names[Number(en)],
                      aliases: '普通歌词 Normal lyrics ' + names.join(' '),
                      activate: () => open('style:normal:' + key)
                    })),
                    keywords:
                      '雾笺 AI 笔顺 handwriting stroke full6 own2 歌词样式 lyric style Folia 动效 参数 调谐 像素 歌词 角色 场景 关键字 着色 tune pixel lyrics scene character keyword colors ' +
                      catalog.styles.map((l) => l.zh + ' ' + l.en).join(' '),
                    body: (
                      <>
                        <SettingExplanation
                          pref="foliaProfiles"
                          en={en}
                          title={cn('歌词样式参数', 'Lyric style settings')}
                          action={
                            <button className="style-tune-current" onClick={() => open('style')}>
                              <Icon name="style" size={16} />
                              {cn('样式与参数', 'Styles and controls')}
                            </button>
                          }
                        />
                        <p className="folia-panel-guide">
                          {cn(
                            '在「样式与参数」中点击样式旁的调节按钮，可单独设置该效果。「普通」可调整文字、布局、换行、逐字高亮和对唱。',
                            'Open Styles and controls and use the sliders beside a style. Choose Normal for typography, layout, scrolling, highlights and duets.'
                          )}
                        </p>
                      </>
                    )
                  },
                  {
                    title: cn('Folia 动效', 'Folia effects'),
                    entries: foliaDisplayEntries(en),
                    keywords: 'Folia 动效 随机 切歌 自动隐藏 播放栏 底栏 shuffle random auto hide bar',
                    body: (
                      <>
                        {shuffleStyles}
                        <FoliaDisplayControls prefs={p} en={en} set={set} dark={theme.mode !== 'LIGHT'}
                          song={privateSong || t?.video ? undefined : t} tempo={s.styleTempo} send={send} session={s.session} />
                        {settingLink('graphics', 'visualizerFps', cn('舞台帧率、画质与采样', 'Stage frame rate, quality and sampling'))}
                        {check('foliaAutoHide', cn('自动隐藏 Folia 播放栏', 'Auto-hide the Folia player bar'))}
                        {check('foliaBeatPulse', cn('跟随智能混音拍点', 'Follow AutoMix beats'))}
                        {explain('foliaAnalysis', cn('整曲分析', 'Full-track analysis'),
                          <SegmentSetting
                            title={cn('整曲分析', 'Full-track analysis')}
                            value={p.foliaAnalysis === true ? 'on' : p.foliaAnalysis || 'off'}
                            options={[
                              ['off', cn('关闭', 'Off')],
                              ['cached', cn('只读缓存', 'Cached only')],
                              ['on', cn('实时分析', 'Analyze')]
                            ]}
                            change={value => set({ foliaAnalysis: value === 'cached' ? value : value === 'on' })}
                          />
                        )}
                        <Reveal>{p.foliaAnalysis && <p className="folia-panel-guide" role="status">
                          {s.foliaScan?.status === 'missing' ? cn('请先在智能混音中安装拍点、人声或分轨模型。', 'Install beat, vocal or stem models in AutoMix.') :
                            s.foliaScan?.status === 'unsupported' ? cn('当前曲目不满足分析条件，不会启动模型。', 'This track is ineligible. No analysis will start.') :
                            s.foliaScan?.status === 'checking' ? cn('正在核对本地分析结果。', 'Checking saved results.') :
                            s.foliaScan?.status === 'uncached' ? cn('没有可用的本地分析结果，不会重新分析。', 'No cached results. Analysis will not start.') :
                            s.foliaScan?.status === 'waiting' ? cn('模型已暂停或智能混音优先，暂不补算。', 'Models suspended or AutoMix has priority.') :
                            s.foliaScan?.status === 'analyzing' ? cn('正在等候完整音频或在本机分析，切歌将取消。', 'Waiting for complete audio or analyzing locally. Changing tracks cancels this task.') :
                            s.foliaScan?.status === 'failed' ? cn('分析失败，已保留原动效。', 'Analysis failed. Original effects retained.') :
                            s.foliaScan?.data ? [
                              s.foliaScan.cached && cn('已复用本地分析', 'Using cached results'),
                              (s.foliaScan.device === 'mnn' || s.foliaScan.data.provider === 'MNN') && 'MNN · CPU',
                              s.foliaScan.device === 'fallback' && cn('分轨不可用，已回退', 'Stem model unavailable, using fallback'),
                              s.foliaScan.data.beatTimes.length > 0 && cn(`拍点 ${s.foliaScan.data.beatTimes.length}`, `${s.foliaScan.data.beatTimes.length} beats`),
                              s.foliaScan.data.downbeats && cn(`强拍 ${s.foliaScan.data.downbeats.length}`, `${s.foliaScan.data.downbeats.length} downbeats`),
                              s.foliaScan.data.drums && cn(`鼓点 ${s.foliaScan.data.drums.length}`, `${s.foliaScan.data.drums.length} drum hits`),
                              s.foliaScan.data.vocals && cn('人声包络', 'Vocal envelope')
                            ].filter(Boolean).join(' · ') :
                            p.foliaAnalysis === 'cached'
                              ? cn('只读取本次运行中已分析的本地歌曲。', 'Only local tracks analyzed during this session can be reused.')
                              : cn('适用于 12 秒至 8 分钟的本地歌曲和允许分析的完整播放缓存。', 'Available for local files and eligible, fully cached tracks from 12 seconds to 8 minutes.')}
                        </p>}</Reveal>
                      </>
                    )
                  },
                  {
                    title: cn('歌词匹配与过滤','Matching and filtering'),
                    entries:[
                      {label:cn('同名歌词格式优先级','Sidecar priority'),pref:'lyricPreference',aliases:'排序 格式 LRC QRC TTML'},
                      {label:cn('过滤词','Keywords'),pref:'lyricKeywords'},
                      {label:cn('受限正则','Pattern'),pref:'lyricPattern',aliases:'regex'}
                    ],
                    keywords:'跨源 补查 提供方 逐字 优先级 过滤词 正则 署名 本地 同名歌词格式 排序 lyrics keyword regex sidecar order',
                    body:<>
                      {segmented('crossLyrics',cn('在线歌曲跨源查词','Cross-source lyrics'),[
                        ['off',cn('关闭','Off')],['missing',cn('仅补缺','If missing')],['best',cn('择优','Best match')]
                      ])}
                      <Reveal>{p.crossLyrics==='best'&&check('keepWordLyrics',cn('保留原音源逐字歌词','Keep original word timing'))}</Reveal>
                      {selectOne('preferredLyrics',cn('首选歌词源','Preferred provider'),[
                        ['',cn('自动','Auto')],...lyricProviders.map(id=>[id,en?id:sourceName(id)])
                      ])}
                      <Reveal>{p.crossLyrics!=='off'&&<LookupStatus s={s} en={en} set={set}/>}</Reveal>
                      <OrderEditor {...sharedParts}/>
                      {check('hideLyricCredits',cn('隐藏片头署名','Hide opening credits'))}
                      <LyricRules {...sharedParts}/>
                    </>
                  },
                  {
                    title: cn('时间轴', 'Timing'),
                    keywords: '偏移 时间轴 Timing',
                    entries:[{label:cn('歌词偏移','Lyric offset'),pref:'offset',aliases:'毫秒 延时 精调 ms timing delay'}],
                    body: (
                      <>
                        <FineTiming {...sharedParts} key={s.session+'-'+p.offset} time={time}/>
                      </>
                    )
                  },
                  {
                    title: cn('透明歌词视频', 'Transparent lyric video'),
                    keywords: '导出透明背景 整首歌曲 合并音频 片段 字幕 竖屏 视频 MOV Alpha QuickTime Animation RGBA export audio full song portrait clip',
                    body: <div data-settings-target="movie"><MovieSettings key={s.session} s={s} en={en} time={time} /></div>
                  },
                  {
                    title: cn('桌面歌词', 'Desktop lyrics'),
                    keywords:
                      '悬浮歌词 锁定 置顶 模拟 逐字 回位 倒计时 透明度 配色 floating desktop lyrics recenter always on top lock 桌面歌词 Desktop lyrics',
                    body: (
                      <>
                        <div className="desktop-options">
                          <DesktopLyricPreview p={p} en={en} image={theme.image} />
                          <div className="desk-actions-row">
                            <SettingRow
                              pref="desktop"
                              title={cn('显示桌面歌词', 'Show desktop lyrics')}
                              en={en}
                            >
                              <input
                                type="checkbox"
                                checked={s.desktop}
                                onChange={() => send({ type: 'desktop' })}
                              />
                            </SettingRow>
                            <button
                              className="pill"
                              disabled={!s.desktop}
                              onClick={() => send({ type: 'recenter' })}
                            >
                              <Icon name="recenter" />
                              {cn('移回屏幕', 'Recenter')}
                            </button>
                          </div>
                          <div className="desk-layouts">
                            <DesktopChoices explain en={en} set={set} p={p} />
                          </div>
                          {range('deskSize', cn('桌面歌词字号', 'Desktop size'), 16, 70)}
                          {range('opacity', cn('桌面歌词透明度', 'Text opacity'), 15, 100)}
                          <Reveal>
                            {p.deskBackground !== 'clear' &&
                              range('deskShade', cn('桌面歌词底衬', 'Backdrop opacity'), 10, 100)}
                          </Reveal>
                          {check(
                            'desktopIndependent',
                            cn('桌面歌词独立配色', 'Custom desktop lyric colors')
                          )}
                          <Reveal>
                            {p.desktopIndependent && (
                              <>
                                <ColorSetting
                                  pref="desktopText"
                                  title={cn('歌词文字', 'Lyric text')}
                                  en={en}
                                  value={p.desktopText}
                                  change={(desktopText) => set({ desktopText })}
                                />
                                <ColorSetting
                                  pref="desktopAccent"
                                  title={cn('歌词高亮', 'Lyric highlight')}
                                  en={en}
                                  value={p.desktopAccent}
                                  change={(desktopAccent) => set({ desktopAccent })}
                                />
                                <Reveal>
                                  {p.deskBackground === 'contrast' && (
                                    <p>
                                      {cn(
                                        '高对比度模式会自动提亮文字。',
                                        'High contrast mode brightens the text.'
                                      )}
                                    </p>
                                  )}
                                </Reveal>
                              </>
                            )}
                          </Reveal>
                          <div className="desk-toggles">
                            {check('deskSimulate', cn('模拟逐字', 'Simulate timing'))}
                            {check('deskCountdown', cn('首句前倒计时', 'Countdown'))}
                            {check('deskTitle', cn('保留歌曲名', 'Show track title'))}
                            {check('hideDeskVideo', cn('看视频时隐藏', 'Hide during video'))}
                            {check('deskTop', cn('桌面歌词置顶', 'Keep on top'))}
                            {check('lock', cn('锁定并穿透鼠标', 'Lock and click through'))}
                          </div>
                          <p className="desk-help">
                            <DisclosureLabel
                              expanded={p.lock}
                              more={cn(
                                '拖动歌词移动位置，按住 Shift 可水平移动。拖动两侧可调宽度。',
                                'Drag to move, hold Shift to move horizontally, or drag either edge to resize.'
                              )}
                              less={cn(
                                '从播放栏的歌词选项或系统托盘解锁。',
                                'Unlock in the lyrics menu or system tray.'
                              )}
                            />
                          </p>
                        </div>
                        {check('deskReturnMotion', cn('移回桌面歌词时平滑移动', 'Animate recentering'))}
                      </>
                    )
                  }
                ],
                themes: [
                  {
                    title: cn('主题与材质', 'Themes & material'),
                    entries: [
                      title.themeLibrary,
                      ...Object.entries(paletteFields(en)).map(([pref, label]) =>
                        pref === 'barStyle'
                          ? {
                              pref,
                              label,
                              aliases: '液态玻璃 磨砂 极光 渐变 纯色 liquid glass frosted aurora solid'
                            }
                          : pref === 'glassTint'
                            ? { pref, label, aliases: '材质底色浓度 通透程度 透明度 透明程度 material tint opacity' }
                            : label
                      )
                    ],
                    keywords:
                      '明暗 跟随系统 封面 融合 自动 深色 浅色 blend dark light 系统材质 背景材质 system material mica acrylic 云母 毛玻璃 亚克力 主题色 配色 folia spectrum',
                    body: (
                      <>
                        <button className="link" onClick={() => open('theme')}>
                          {title.themeLibrary}
                          <ChevronRight />
                        </button>
                        <PaletteSettings {...sharedParts} />
                      </>
                    )
                  },
                  {
                    title:cn('歌曲主题','Song themes'),
                    keywords:'单曲 封面 配色 绑定 关联 song theme',
                    body:<>
                      {segmented('songThemeMode',cn('切歌自动配色','Theme on track change'),[['off',cn('关闭','Off')],['custom',cn('固定主题','Fixed')],['manual',cn('仅绑定','Bound only')],['auto',cn('自动生成','Generate')]])}
                      <Reveal>{!['off','custom'].includes(p.songThemeMode)&&<SettingExplanation pref="songThemes" en={en} title={cn('主题关联','Theme bindings')}>
                        <div className="choice-studio">
                          <small>{privateSong?cn('隐私播放期间暂停关联','Bindings paused in private playback'):t?.title||cn('暂无歌曲','No track')} · {Object.keys(p.songThemes).length} / 256</small>
                          <div className="choice-head">
                            <button className="pill" disabled={privateSong||!t||!!t.video||!bindSongTheme(p.songThemes,t.id,p.theme)} onClick={()=>{
                              const songThemes=t && bindSongTheme(p.songThemes,t.id,p.theme)
                              if(songThemes)set({songThemes})
                            }}>{cn('绑定手选主题','Bind selected theme')}</button>
                            {p.songThemeMode==='auto' && t && !privateSong && !t.video && !!t.cover && !!p.songThemes[t.id] &&
                              <button className="pill" onClick={()=>{
                                const songThemes={...p.songThemes}
                                delete songThemes[t.id]
                                set({songThemes})
                              }}>{p.songThemes[t.id]==='-' ? cn('恢复自动配色','Resume automatic color') : cn('重新取色','Resample cover')}</button>}
                            <button className="pill" disabled={privateSong||!t||!p.songThemes[t.id]||p.songThemes[t.id]==='-'} onClick={()=>{
                              if(!t)return
                              const songThemes={...p.songThemes}
                              if(p.songThemeMode==='auto')songThemes[t.id]='-'
                              else delete songThemes[t.id]
                              set({songThemes})
                            }}>{cn('取消本曲关联','Unbind track')}</button>
                          </div>
                        </div>
                      </SettingExplanation>}</Reveal>
                    </>
                  },
                  {
                    title: cn('背景', 'Background'),
                    entries: [...Object.values(backgroundFields(en)), cn('静音视频背景', 'Muted video background')],
                    keywords:
                      '背景与配色 模糊 遮罩 图片 壁纸 渐变 场景 透明度 blur shade opacity wallpaper scene backdrop',
                    body: <Background {...sharedParts} theme={theme} bins={bins} />
                  }
                ],
                mini: miniSections({ ...sharedParts, check, time, theme }),
                playback: [
                  ...playbackSections({ s, en, set, check, range, segmented, go: linkTo }),
                  {
                    title: cn('音质', 'Quality'),
                    keywords: '无损 母带 全景声 音质 Quality Hi-Res HR Master Atmosphere',
                    body: (
                      <>
                        {quality('playQuality', cn('播放音质偏好', 'Playback quality'))}
                        {check('preferLossless', cn('播放时优先无损', 'Prefer lossless playback'))}
                        {quality('mvQuality', cn('MV 播放画质上限', 'MV resolution limit'))}
                      </>
                    )
                  },
                  {
                    title: cn('视频', 'Video'),
                    keywords: 'MV 字幕 音量 视频 Video',
                    body: (
                      <>
                        {segmented('videoMode', cn('视频结束时', 'On video end'), [
                          ['stop', cn('停止', 'Stop')],
                          ['repeat', cn('单条循环', 'Repeat')],
                          ['next', cn('连续观看', 'Next video')]
                        ])}
                        {check('separateVideoVolume', cn('视频独立音量', 'Separate video volume'))}
                        {check('videoFocus', cn('视频专注模式', 'Focus on video'))}
                        {check(
                          'videoOnly',
                          cn('视频播放页隐藏专辑信息', 'Hide video details during playback')
                        )}
                        {range('videoSeek', cn('视频快进步长（秒）', 'Video seek (s)'), 1, 60)}
                        {range(
                          'videoHideMs',
                          cn('隐藏视频控件（毫秒，0 为常显）', 'Hide video controls (ms), 0 to keep'),
                          0,
                          15000,
                          100
                        )}
                        {check('resumeVideo', cn('关闭视频后恢复原曲', 'Resume music after video'))}
                        {check('videoRemaining', cn('显示视频剩余时间', 'Show time left in video'))}
                        {range('videoSpeed', cn('视频播放速度', 'Video speed'), 0.5, 2, 0.05)}
                        {range('subtitleOffset', cn('字幕偏移（秒）', 'Subtitle offset'), -30, 30, 0.1)}
                        {range('subtitleSize', cn('字幕字号', 'Subtitle size'), 12, 56)}
                      </>
                    )
                  },
                  {
                    title: cn('视频画中画', 'Picture in picture'),
                    keywords: '小窗 悬浮 贴边 缩放 显示器 PiP snap resize monitor',
                    body: (
                      <>
                        {check('pipLock', cn('按视频比例缩放', 'Match video aspect ratio'))}
                        {check('pipSnap', cn('靠近屏幕边缘时吸附', 'Snap to screen edges'))}
                        {check('rememberPip', cn('记住小窗位置和大小', 'Remember position and size'))}
                      </>
                    )
                  },
                  {
                    title: cn('曲目工具', 'Track tools'),
                    keywords: 'MV 曲谱 音频信息 曲目工具 Track tools',
                    body: (
                      <>
                        <SettingExplanation
                          pref="trackTools"
                          title={cn('工具可用范围', 'Tool availability')}
                          en={en}
                        />
                        <Reveal>
                          {t && (
                            <div className="row wrap">
                              {!t.video && (
                                <button className="pill" onClick={() => open('mv:' + t.id)}>
                                  <Icon name="videoSearch" />
                                  {cn('查找 MV', 'Find music videos')}
                                </button>
                              )}
                              {supportsSheets(t) && (
                                <button className="pill" onClick={() => open('sheets:' + t.id)}>
                                  <Icon name="sheetMusic" />
                                  {cn('查看曲谱', 'Sheet music')}
                                </button>
                              )}
                            </div>
                          )}
                        </Reveal>
                        <Reveal>
                          {!t && (
                            <p className="pref-note">
                              {cn('播放歌曲时可查看曲目工具。', 'Play a song to see its tools.')}
                            </p>
                          )}
                        </Reveal>
                      </>
                    )
                  }
                ],
                output: [
                  {
                    title: cn('输出设备', 'Devices'),
                    entries: [
                      {
                        label: title.equalizer,
                        aliases:
                          '启用音效处理 effectsOn enable audio effects ViPER 风格 蝰蛇音效 V4A DDC 设备校正 耳机校正 ViPERDDC.db VDC 交叉馈送 differential surround crossfeed 卷积器 脉冲响应 convolver IRS XHiFi 频谱扩展 回放增益'
                      }
                    ],
                    keywords:
                      '设备 旁路 bypass effects 低延迟 重采样 独占 共享 wasapi latency 输出格式 输出设备 Devices',
                    body: (
                      <>
                        <button className="link" onClick={() => open('effects')}>
                          {title.equalizer}
                          <ChevronRight />
                        </button>
                        {s.nativeOutput &&
                          segmented('output', cn('输出模式', 'Output mode'), [
                            ['browser', cn('系统共享', 'Shared')],
                            ['shared', cn('WASAPI 共享', 'WASAPI shared')],
                            ['exclusive', cn('WASAPI 独占', 'WASAPI exclusive')]
                          ])}
                        {check('restoreOutput', cn('重连后恢复所选设备', 'Restore reconnected output'))}
                        {check('pauseOnDisconnect', cn('所选设备断开时暂停', 'Pause on output loss'))}
                        <Reveal>
                          {(s.deviceMissing || s.outputFallback) && (
                            <p role="status">
                              {s.outputFallback
                                ? cn(
                                    'WASAPI 暂不可用，临时使用系统共享输出。',
                                    'WASAPI unavailable. Using shared playback temporarily.'
                                  )
                                : cn(
                                    '所选设备已断开，临时使用系统默认设备。',
                                    'Selected device disconnected. Using the system default temporarily.'
                                  )}
                            </p>
                          )}
                        </Reveal>
                        <Reveal>
                          {p.output !== 'browser' && (
                            <>
                              {selectOne('nativeDevice', cn('输出设备', 'Output'), [
                                ['', cn('系统默认', 'System default')],
                                ...nativeDevices.map((d) => [d.id, d.label]),
                                ...(p.nativeDevice && !nativeDevices.some((d) => d.id === p.nativeDevice)
                                  ? [
                                      [
                                        p.nativeDevice,
                                        cn('已选设备暂不可用', 'Selected endpoint unavailable')
                                      ]
                                    ]
                                  : [])
                              ])}
                              {range('resampleQuality', cn('重采样质量', 'Resampling quality'), 0, 10)}
                              {check('lowLatency', cn('低延迟', 'Low latency'))}
                              {selectOne('depth', cn('请求格式', 'Requested format'), [
                                ['auto', cn('自动协商', 'Negotiate')],
                                ...['S16LE', 'S24LE', 'S24_32LE', 'S32LE', 'F32LE'].map((x) => [x, x])
                              ])}
                              <p>
                                {cn(
                                  '设备不支持请求的格式时，优先在当前设备和模式下自动协商。仍无法播放时回退到系统共享输出。',
                                  'If the requested format is unsupported, try a compatible format on the same device in the same mode before falling back to system shared output.'
                                )}
                              </p>
                              <p>{s.outputInfo}</p>
                            </>
                          )}
                        </Reveal>
                        <Reveal>
                          {p.output === 'browser' &&
                            selectOne('device', cn('输出设备', 'Output'), [
                              ['', cn('系统默认', 'System default')],
                              ...devices.map((d, i) => [d.deviceId, d.label || 'Device ' + (i + 1)]),
                              ...(p.device && !devices.some((d) => d.deviceId === p.device)
                                ? [[p.device, cn('已选设备暂不可用', 'Selected device unavailable')]]
                                : [])
                            ])}
                        </Reveal>
                      </>
                    )
                  },
                  {
                    title: cn('采样率', 'Sample rate'),
                    keywords: '自动 处理 采样率 采样率 Sample rate',
                    body: (
                      <>
                        {check(
                          'autoRate',
                          cn('自动选择采样率（重启生效）', 'Automatic sample rate (restart)')
                        )}
                        <Reveal>
                          {!p.autoRate &&
                            explain(
                              'rate',
                              cn('处理采样率', 'Processing rate'),
                              <SegmentSetting
                                title={cn('处理采样率', 'Processing rate')}
                                value={String(p.rate)}
                                options={[44100, 48000, 88200, 96000, 192000].map((n) => [
                                  String(n),
                                  n / 1000 + ' kHz'
                                ])}
                                change={(value) => set({ rate: Number(value) })}
                              />
                            )}
                        </Reveal>
                      </>
                    )
                  }
                ],
                sources: sourceSections({ s, en, set, check, range }),
                local: [
                  ...localSections({ store: localStore, en, set, check, range }),
                  {
                    title: cn('列表排序', 'List sorting'),
                    keywords: '排序 字段 升序 降序 sort order direction ascending descending',
                    body: (
                      <>
                        {explain(
                          'rememberSort',
                          cn('记住列表排序', 'Remember sorting'),
                          <label>
                            <span>{cn('记住列表排序', 'Remember sorting')}</span>
                            <input
                              type="checkbox"
                              checked={p.rememberSort}
                              onChange={() =>
                                set(
                                  p.rememberSort
                                    ? { rememberSort: false, sort: '', desc: false }
                                    : { rememberSort: true }
                                )
                              }
                            />
                          </label>
                        )}
                        <Reveal>
                          {p.rememberSort && (
                            <>
                              {selectOne('sort', cn('排序字段', 'Sort by'), [
                                ['', cn('导入顺序', 'Import order')],
                                ...sorts.map(([key, , zh, eng]) => [key, cn(zh, eng)])
                              ])}
                              <Reveal>
                                {p.sort &&
                                  explain(
                                    'desc',
                                    cn('排序方向', 'Direction'),
                                    <SegmentSetting
                                      title={cn('排序方向', 'Direction')}
                                      value={p.desc ? 'desc' : 'asc'}
                                      options={[
                                        ['asc', cn('升序', 'Ascending')],
                                        ['desc', cn('降序', 'Descending')]
                                      ]}
                                      change={(dir) => set({ desc: dir === 'desc' })}
                                    />
                                  )}
                              </Reveal>
                            </>
                          )}
                        </Reveal>
                      </>
                    )
                  },
                  {
                    title: cn('播放历史与隐私', 'Playback history and privacy'),
                    keywords: '播放历史 隐私 听歌报告 跳过 保留 History privacy reports retention',
                    body: <>
                      {check('historyEnabled',cn('记录播放历史','Record plays'))}
                      {check('historyReports',cn('计入听歌报告','Include in listening reports'))}
                      {check('historyPrivate',cn('始终隐私播放','Always play privately'))}
                      {check('historyShowSkips',cn('显示快速跳过的记录','Show quick skips'))}
                      {range('historySkip',cn('快速跳过阈值（秒）','Quick skip threshold (seconds)'),0,60)}
                      {range('historyLimit', cn('最近播放上限', 'Recent tracks limit'), 0, 10000)}
                      {explain('historyDays',cn('明细保留时间','Keep play details'),<SegmentSetting title={cn('明细保留时间','Keep play details')} value={String(p.historyDays)} options={[0,30,90,180,365].map(n=>[String(n),n?n+cn(' 天',' days'):cn('永久','Forever')])} change={n=>set({historyDays:Number(n)})}/>)}
                    </>
                  }
                ],
                downloads: [
                  {
                    title: cn('下载位置', 'Folders'),
                    keywords: '歌曲 下载目录 路径 MV 文件夹 下载位置 Folders',
                    body: (
                      <>
                        <div className="download-folders">
                          <SettingExplanation
                            pref="destination"
                            title={cn('音频和歌词', 'Audio and lyrics')}
                            en={en}
                          >
                            <div className="row">
                              <button className="pill" onClick={() => send({ type: 'chooseFolder' })}>
                                <Icon name="chooseSongsFolder" />
                                {cn('选择下载位置', 'Choose download folder')}
                              </button>
                              <button
                                className="folder-path"
                                onClick={() => send({ type: 'downloadFolder' })}
                              >
                                <Icon name="downloadFolder" size={15} cls="action-symbol" />
                                {cn('音频和歌词', 'Audio and lyrics')} · {s.downloadDestination || '…'}
                              </button>
                            </div>
                          </SettingExplanation>
                          <SettingExplanation
                            pref="videoDestination"
                            title={cn('MV 下载位置', 'Music videos')}
                            en={en}
                          >
                            <div className="row">
                              <button className="pill" onClick={() => send({ type: 'chooseVideoFolder' })}>
                                <Icon name="chooseMvFolder" />
                                {cn('选择 MV 下载位置', 'Choose MV folder')}
                              </button>
                              <button className="folder-path" onClick={() => send({ type: 'videoFolder' })}>
                                <Icon name="videoFolder" size={15} cls="action-symbol" />
                                MV · {s.videoDestination || cn('跟随音频目录', 'Same as audio')}
                              </button>
                              {s.videoDestination && (
                                <button
                                  className="pill"
                                  onClick={() => send({ type: 'defaultVideoFolder' })}
                                >
                                  <Link2 size={16} aria-hidden />
                                  {cn('跟随音频目录', 'Use audio folder')}
                                </button>
                              )}
                            </div>
                          </SettingExplanation>
                        </div>
                      </>
                    )
                  },
                  {
                    title: cn('命名与任务', 'Files & jobs'),
                    keywords: '重名 文件名 模板 并发 命名与任务 Files & jobs',
                    body: (
                      <>
                        {range('concurrency', cn('最大并发数', 'Concurrent downloads'), 1, 6)}
                        {range('downloadLimit',cn('总限速（KiB/s，0 不限）','Total limit (KiB/s, 0 unlimited)'),0,16384,64)}
                        {range('downloadReserve',cn('预留空间（MiB）','Free space reserve (MiB)'),0,5000,50)}
                        {check('downloadPreview',cn('下载前预览','Review before downloading'))}
                        {check('downloadCompact',cn('紧凑下载列表','Compact downloads'))}
                        {segmented('downloadAfter',cn('队列结束后','When finished'),[['none',cn('无','None')],['notify',cn('通知','Notify')],['folder',cn('打开目录','Open folder')]])}
                        {segmented('duplicate', cn('同名文件', 'Conflicts'), [
                          ['rename', cn('自动改名', 'Rename')],
                          ['skip', cn('跳过', 'Skip')],
                          ['ask', cn('询问', 'Ask')]
                        ])}
                        {explain(
                          'customTemplate',
                          cn('命名方式', 'Naming'),
                          <SegmentSetting
                            title={cn('命名方式', 'Naming')}
                            value={customName ? 'custom' : p.downloadPattern}
                            options={[
                              [presets[0], cn('标题在前', 'Title first')],
                              [presets[1], cn('歌手在前', 'Artist first')],
                              ['custom', cn('自定义', 'Custom')]
                            ]}
                            change={(v) =>
                              set({
                                downloadPattern:
                                  v === 'custom'
                                    ? presets.includes(p.customTemplate)
                                      ? '{title} [{id}]'
                                      : p.customTemplate
                                    : v,
                                ...(customName && { customTemplate: p.downloadPattern })
                              })
                            }
                          />
                        )}
                        {explain(
                          'downloadPattern',
                          cn('文件名模板', 'Filename'),
                          <label>
                            <span>{cn('文件名模板', 'Filename')}</span>
                            <input
                              className="pattern"
                              maxLength={100}
                              key={p.downloadPattern}
                              defaultValue={p.downloadPattern}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') e.currentTarget.blur()
                              }}
                              onBlur={(e) => {
                                const value = e.target.value.trim()
                                if (value.includes('{title}') && !/[\\/]/.test(value)) {
                                  set({
                                    downloadPattern: value,
                                    ...(!presets.includes(value) && { customTemplate: value })
                                  })
                                } else e.target.value = p.downloadPattern
                              }}
                            />
                          </label>
                        )}
                      </>
                    )
                  },
                  {
                    title: cn('音质与歌词', 'Quality & lyrics'),
                    keywords: '音质 歌词 内嵌 嵌入 Embed lyrics 原格式 LRC YRC KRC 翻译 罗马音 逐字 音质与歌词 Quality & lyrics',
                    body: (
                      <>
                        {quality('downloadQuality', cn('下载音质偏好', 'Download quality'))}

                        {quality('mvDownloadQuality', cn('MV 下载画质上限', 'MV download limit'))}
                        {check('downloadLyrics', cn('随歌曲下载歌词', 'Download lyrics'))}
                        {check('embedLyrics', cn('将歌词嵌入音频文件', 'Embed lyrics in audio files'))}
                        {check(
                          'downloadLyricTracks',
                          cn('保存独立译文和罗马音', 'Save translation and romanization files')
                        )}
                        {check('verbatimTimeline', cn('保留逐字时间轴', 'Keep word timing'))}
                        <Reveal>
                          {p.verbatimTimeline &&
                            check('lyricLrcCopy', cn('额外保存逐行 LRC', 'Also save a line-timed LRC'))}
                        </Reveal>
                      </>
                    )
                  }
                ],
                general: [
                  {
                    title: cn('启动与记忆', 'Startup & memory'),
                    keywords: '启动界面 托盘 迷你 主窗口 记住曲库页面 启动 固定页面 上次浏览 默认首页 Startup memory fixed page',
                    body: (
                      <>
                        {check('startupPlayer',cn('启动时展开播放页','Open player on launch'))}
                        {segmented('startup', cn('启动界面', 'Start in'), [
                          ['restore', cn('上次界面', 'Previous')],
                          ['main', cn('主窗口', 'Main')],
                          ['mini', cn('迷你模式', 'Mini player')],
                          ['tray', cn('托盘', 'Tray')]
                        ])}
                        <StartupPage {...sharedParts} />
                      </>
                    )
                  },
                  {
                    title: cn('浏览记忆', 'Browsing'),
                    keywords: '恢复 分类 选项卡 栏目 位置 音源 排序 详情 命令面板 浏览记忆 restore tabs scroll source sorting details commands',
                    body: (
                      <>
                        {check('rememberTabs', cn('记住各页面的选项卡', 'Remember tabs per page'))}
                        {check('rememberFilters', cn('记住分类和筛选条件', 'Remember categories and filters'))}
                        {check('rememberScroll', cn('记住浏览位置', 'Remember scroll position'))}
                        {check('rememberDetails', cn('恢复上次打开的详情', 'Restore the last detail view'))}
                        {check('rememberSettings', cn('记住设置分类和位置', 'Remember settings page and position'))}
                        {check('rememberCommandGroup', cn('记住命令面板分类', 'Remember command category'))}
                        {settingLink(
                          'sources',
                          'rememberSources',
                          cn('音源 · 记住各分类上次音源', 'Sources · Remember source per section')
                        )}
                        {settingLink(
                          'local',
                          'rememberSort',
                          cn('本地曲库 · 记住列表排序', 'Local library · Remember sorting')
                        )}
                      </>
                    )
                  },
                  {
                    title: cn('记忆与隐私', 'Memory & privacy'),
                    keywords: '搜索关键词 文字筛选 私密播放 清除浏览记忆 search drafts private clear memory',
                    body: (
                      <>
                        {check('rememberSearchText', cn('恢复搜索关键词', 'Restore search drafts'), !p.searchLimit)}
                        {check('rememberFilterText', cn('恢复页内筛选文字', 'Restore text filters'))}
                        {check('privateBrowsing', cn('私密播放时暂停浏览记忆', 'Pause memory during private playback'))}
                        <ManageMemory en={en} />
                      </>
                    )
                  },
                  {
                    title: cn('音量', 'Volume'),
                    keywords: '固定音量 静音 音量 Volume',
                    body: (
                      <>
                        {segmented('volumeMode', cn('启动音量', 'Startup volume'), [
                          ['last', cn('沿用上次', 'Last volume')],
                          ['fixed', cn('固定', 'Fixed')],
                          ['muted', cn('静音', 'Muted')]
                        ])}
                        <Reveal>
                          {p.volumeMode === 'fixed' &&
                            range('fixedVolume', cn('固定音量', 'Fixed volume'), 0, 1, 0.01)}
                        </Reveal>
                      </>
                    )
                  },
                  {
                    title: cn('语言与更新', 'Language and updates'),
                    keywords:
                      'language 语言 中文 英文 更新 自动检查 下载 关于 语言与更新 Language update download',
                    body: (
                      <>
                        <SettingExplanation pref="language" title="界面语言 / Language" en={en}>
                          <SegmentSetting
                            title="界面语言 / Language"
                            value={p.languageSystem ? 'system' : p.language}
                            options={[[ 'system', cn('跟随系统', 'System') ], ['zh', '简体中文'], ['en', 'English']]}
                            change={language => set(language === 'system' ? { languageSystem: true } : { languageSystem: false, language })}
                          />
                        </SettingExplanation>
                        <Reveal>{p.languageSystem && <p className="pref-note" role="status">
                          {cn('当前界面语言', 'Current display language')} · {en ? 'English' : '简体中文'}
                        </p>}</Reveal>

                        {settingLink(
                          'about',
                          'updateChannel',
                          cn('更新通道', 'Update channel') + ' · ' +
                            (p.updateChannel === 'preview' ? cn('测试版', 'Preview') : cn('稳定版', 'Stable'))
                        )}
                        {check(
                          'autoCheckUpdates',
                          cn('启动后自动检查更新', 'Check for updates on startup')
                        )}
                        {check(
                          'autoDownloadUpdates',
                          cn(
                            '自动下载更新，安装前询问',
                            'Download updates automatically and ask before installation'
                          )
                        )}
                        <button className="pill" onClick={() => linkTo('about')}>
                          <Icon name="aboutApp" size={16} />
                          {cn('关于与更新', 'About and updates')}
                        </button>
                      </>
                    )
                  },
                  {
                    title:cn('分区教程','Page guides'),
                    keywords:'帮助 触摸 教程 提示 touch help guide',
                    body:<>
                      {segmented('tipsMode',cn('本页使用提示','Page tips'),[['off',cn('关闭','Off')],['new',cn('仅未读','Unread')],['always',cn('始终','Always')]])}
                      {check('tipsTouch',cn('始终显示触屏帮助入口','Keep touch help available'))}
                      <ResetTips en={en}/>
                    </>
                  }
                ],
                search: [
                  {
                    title: cn('建议与历史', 'Suggestions & history'),
                    keywords: '搜索提示 热搜 热门搜索 热搜列数 两列 三列 历史 建议 建议与历史 Trending columns Suggestions history',
                    body: (
                      <>
                        {check('hotSearch', cn('显示热搜', 'Trending searches'))}
                        {explain(
                          'hotSearchColumns',
                          cn('热搜列数', 'Trending columns'),
                          <SegmentSetting
                            title={cn('热搜列数', 'Trending columns')}
                            value={String(p.hotSearchColumns)}
                            options={[['2', cn('2 列', '2 columns')], ['3', cn('3 列', '3 columns')]]}
                            change={(value) => set({ hotSearchColumns: value === '3' ? 3 : 2 })}
                          />
                        )}
                        {check('suggest', cn('显示搜索建议', 'Search suggestions'))}
                        {range('searchLimit', cn('搜索历史上限', 'Search history limit'), 0, 500)}
                      </>
                    )
                  },
                  {
                    title: cn('每批加载数量', 'Batch sizes'),
                    keywords: '分页 每页 条数 每批 评论 推荐 搜索结果 page size comments results',
                    body: (
                      <>
                        {range('pageSize', cn('搜索与推荐每批条数', 'Results per batch'), 10, 50, 5)}
                        {range('commentPageSize', cn('评论每批条数', 'Comments per batch'), 10, 50, 5)}
                      </>
                    )
                  }
                ],
                storage: storageSections(sharedParts, storage),
                network: [
                  {
                    title: cn('连接与缓冲', 'Connection & buffer'),
                    keywords: '超时 连接 网络缓冲 预读 时长 内存 Buffer Connection',
                    body: (
                      <>
                        {range(
                          'mediaTimeout',
                          cn('媒体连接超时（秒）', 'Media connection timeout (s)'),
                          3,
                          120
                        )}
                        {range('bufferMiB', cn('网络缓冲容量（MiB）', 'Network buffer (MiB)'), 1, 64)}
                        {range('bufferSeconds', cn('预读时长（秒）', 'Read-ahead (s)'), 0, 30)}
                      </>
                    )
                  },
                  {
                    title: cn('在线代理', 'Online proxy'),
                    keywords: 'proxy http https 在线代理',
                    body: <Network key={p.proxy} {...sharedParts} />
                  }
                ],
                connections: connectionSections(en, s, open, connections),
                engine: [
                  {
                    title: cn('运行状态', 'Diagnostics'),
                    keywords:
                      '预读 命中 回退 最近一次衔接 输出 播放 状态 音频链路 基础延迟 信号处理 设备 WASAPI DSP 音频 引擎 engine output 运行状态 Diagnostics',
                    body: <EngineReport en={en} s={s} />
                  },
                  {
                    title: cn('解码与日志', 'Codecs & events'),
                    keywords: '解码 检测 能力 MSE 报告 诊断 日志 播放事件 codec check log events report',
                    body: <EngineChecks s={s} en={en} />
                  }
                ],
                about: [
                  {
                    title: cn('项目与支持', 'Project & support'),
                    entries: [
                      { label: cn('更新通道', 'Update channel'), pref: 'updateChannel', aliases: '稳定版 测试版 Stable Preview' }
                    ],
                    keywords:
                      '版本 检查更新 Java 许可 反馈 致谢 源码 GitHub guide license credits updates version 项目与支持 Project & support',
                    body: (
                      <>
                        <About {...sharedParts} />
                      </>
                    )
                  }
                ],
                shortcuts: [
                  {
                    title: cn('启用方式', 'Activation'),
                    keywords: '快捷键 开关 启用方式 Activation',
                    body: <>
                      {check('shortcutsOn', cn('启用快捷键', 'Enable shortcuts'))}
                      {check('queueKeepOpen', cn('选歌后保留命令面板', 'Keep palette open after picking a track'))}
                    </>
                  },
                  {
                    title: cn('按键绑定', 'Key bindings'),
                    keywords:
                      '命令面板 全局 按键 快捷键 播放 暂停 上一首 下一首 恢复默认 全屏 音量 迷你 command palette global hotkey shortcuts reset keys 按键绑定 Key bindings',
                    body: (
                      <>
                        <Shortcuts {...sharedParts} />
                      </>
                    )
                  }
                ],
                developer: [
                  {
                    title: cn('运行日志', 'Runtime log'),
                    keywords:
                      '控制台 记录 采集 搜索 筛选 级别 模块 日志 写入本地文件 追加 覆盖 log console capture filter append overwrite Alt Shift D',
                    entries: [
                      cn('采集运行日志', 'Capture runtime logs'),
                      cn('日志写入本地文件', 'Write logs to file'),
                      cn('日志写入模式', 'Log file mode')
                    ],
                    body: <RecordingPanel {...sharedParts} kind="runtime" />
                  },
                  {
                    title: cn('内存监控', 'Memory'),
                    keywords:
                      '进程 性能 曲线 工作集 JS 堆 CPU 内存监控 采样间隔 采样写入本地文件 追加 覆盖 memory monitor heap sample interval Alt Shift M',
                    entries: [
                      cn('监控内存与 CPU', 'Monitor memory and CPU'),
                      cn('采样写入本地文件', 'Write samples to file'),
                      cn('采样间隔', 'Sample interval'),
                      cn('采样写入模式', 'Sample file mode')
                    ],
                    body: <RecordingPanel {...sharedParts} kind="memory" />
                  },
                  {
                    title: cn('运行环境', 'Runtime'),
                    keywords:
                      '开发者 资源检查 诊断摘要 架构 版本 Developer resources diagnostics Electron Chromium Node.js GStreamer',
                    body: <RuntimeReport en={en} />
                  },
                  {
                    title: cn('调试工具', 'Debugging'),
                    keywords: '开发者工具 控制台 调试 播放引擎 DevTools console debugging engine',
                    body: <DeveloperTools en={en} engine={() => linkTo('engine')} />
                  }
                ]
              }}
            />
          )}
          {kind === 'spectrum' && <SpectrumSettings s={s} en={en} set={set} />}
        </div>
        {kind === 'spectrum' && (
          <div className="end">
            <button
              className="pill"
              {...helpTip('resetSpectrum', en)}
              onClick={() => set(spectrumDefaults)}
            >
              <Icon name="resetBars" size={16} />
              {cn('恢复默认', 'Reset')}
            </button>
            <button className="pill primary" onClick={close}>
              <ActionCheck size={15} aria-hidden="true" className="action-symbol" />
              {cn('完成', 'Done')}
            </button>
          </div>
        )}
        {kind === 'settings' && (
          <div className="end" data-live={cn('更改即时生效', 'Changes apply immediately')}>
            <RevertSettings en={en} close={close} active={settingsSession} revertConnections={connections.revert} />
            <button className="pill primary" onClick={close}>
              <ActionCheck size={15} aria-hidden="true" className="action-symbol" />
              {cn('完成', 'Done')}
            </button>
          </div>
        )}
        {kind === 'theme' && draft && (
          <div className="end">
            <button className="pill" onClick={() => preview('')}>
              <Icon name="cancelEdit" size={15} cls="action-symbol" />
              {cn('取消', 'Cancel')}
            </button>
            <button
              className="pill primary"
              disabled={!draft.zh.trim()}
              onClick={() => {
                const { accent, textPrimary, lyricHighlight, spectrum } = draft.colors
                send({
                  type: 'copyTheme',
                  id: draft.id,
                  name: draft.zh,
                  mode: draft.mode,
                  background: draft.background.slice(0, 7),
                  image: !!draft.image,
                  accent: accent.slice(0, 7),
                  textPrimary: textPrimary.slice(0, 7),
                  lyricHighlight: (lyricHighlight || accent).slice(0, 7),
                  spectrum: (spectrum || accent).slice(0, 7)
                })
                close()
              }}
            >
              <Icon name="applyThemeEdit" size={16} />
              {cn('保存并应用', 'Save and apply')}
            </button>
          </div>
        )}
        {kind === 'theme' && !draft && (
          <div className="end theme-actions">
            <button
              className="pill"
              {...helpTip('importTheme', en)}
              onClick={() => {
                send({ type: 'importTheme' })
                close()
              }}
            >
              <Icon name="importTheme" size={16} />
              {cn('导入 LMT', 'Import LMT')}
            </button>
            <button
              className="pill"
              {...helpTip('themeFolder', en)}
              onClick={() => {
                send({ type: 'themeFolder' })
                close()
              }}
            >
              <Icon name="themeFolder" size={16} />
              {cn('导入目录', 'Import folder')}
            </button>
            <button
              className="pill"
              {...helpTip('exportFolder', en)}
              onClick={() => send({ type: 'exportFolder' })}
            >
              <Icon name="themeFolderExport" size={16} />
              {cn('导出目录', 'Export folder')}
            </button>
            <button
              className="pill"
              {...helpTip('exportTheme', en)}
              onClick={() => send({ type: 'exportTheme' })}
            >
              <Icon name="exportTheme" size={16} />
              {cn('导出当前主题', 'Export active')}
            </button>
            {theme.image && (
              <ResourceButton
                en={en}
                label={cn('导出主题背景', 'Save theme background')}
                src={'light://theme/' + theme.image}
              />
            )}
            {scope !== 3 && s.themes.some((t) => t.id === chosen) && (
              <button
                className="pill"
                {...helpTip('archiveTheme', en)}
                onClick={() => {
                  send({ type: 'archiveTheme', id: chosen })
                  close()
                }}
              >
                <Archive size={16} />
                {cn('归档', 'Archive')}
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
