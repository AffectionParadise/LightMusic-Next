import { Reveal } from '../../ui/Disclosure'
import { graphicsSections } from './GraphicsSettings'
import { useMotion } from '../../lib/useMotion'
import { Music2 as ActionMusic2, Clapperboard as ActionClapperboard, Check as ActionCheck, X as ActionX } from 'lucide-react'
import { EffectStudio } from '../lyrics/EffectStudio'
import { SlidersHorizontal } from 'lucide-react'
import { ResourceButton } from '../../ui/ResourceTools'
import { FolderPlus as RootAdd, FolderSync as RootScan, FolderMinus as RootRemove } from 'lucide-react'
import { askUser } from '../../ui/DecisionDialog'
import { sorts } from '../../../../core/lists'
import { sourceIcon } from '../tracks/TrackBadges'
import { audioLevels, audioNames, qualityMarks } from '../../../../shared/quality'
import { videoHeights } from '../../../../shared/sources'
import { supportsSheets } from '../../../../shared/sheets'
import type { Theme } from '../../../../core/theme'
import { useState, useEffect, type ReactNode } from 'react'
import { LxSourceSettings } from './LxSourceSettings'
import { ColorSetting, SettingExplanation, SettingRow } from './SettingExplanation'
import { ThemeEditor } from './ThemeEditor'
import { helpTip } from './settingHelp'
import { QuickStart } from '../library/LibraryDialogs'
import { channels, installedSources } from '../../../../shared/sources'
import {
  Star,
  Check,
  ChevronRight,
  ArrowUpFromLine,
  ArrowDownToLine,
  Trash2,
  Save,
  Info,
  FolderInput,
  FolderOutput,
  RotateCcw,
  Archive,
  ArchiveRestore,
  FileOutput,
  FileInput,
  Link2
} from 'lucide-react'
import { active, spectrumDefaults, type Prefs } from '../../../../shared/model'
import { TrackInfo } from '../tracks/TrackInfo'
import { SourcePicker } from '../tracks/SourcePicker'
import { SpectrumSettings } from '../spectrum/SpectrumSettings'
import catalog from '../../../../shared/catalog.json'
import { RecordingPanel } from './Recordings'
import { RuntimeReport, DeveloperTools } from './DeveloperPanel'
import { EngineReport, EngineChecks } from './EngineReport'
import { SoundStudio } from '../effects/SoundStudio'
import { Shortcuts, Network, ReadingEditor } from './SettingsParts'
import { RevertSettings } from './RevertSettings'
import { Background, About, backgroundFields } from './Appearance'
import { Ambient } from '../../ui/Ambient'
import { windowPresets } from '../../../../core/layout'
import { SettingsPanel, FontPicker } from './SettingsPanel'
import { useDialogFocus } from '../../ui/Popups'
import { Icon, Segments, SegmentSetting } from '../../ui/Controls'
import { DesktopChoices, DesktopLyricPreview } from '../lyrics/DesktopLyrics'
import { Slider, ClearField } from '../../ui/Inputs'
import { Btn, type Shared } from '../../App'
export function Options({
  s,
  en,
  send,
  set,
  open,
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
  themePreview: string | Theme
  preview: (v: string | Theme) => void
  time: number
}) {
  const p = s.prefs,
    t = active(s),
    cn = (a: string, b: string) => (en ? b : a)
  const [kind, id] = panel.split(':'),
    list = s.lists.find((l) => l.id === id)
  const [name, text] = useState(list?.title || ''),
    [nativeDevices, nativeOutputs] = useState<import('../../../../shared/output').Endpoint[]>([]),
    [devices, outputs] = useState<MediaDeviceInfo[]>([])
  const [editMode, editStyle] = useState('')
  const editing = kind === 'style' && editMode
  function backToStyles() {
    editStyle('')
    requestAnimationFrame(() => {
      const selector = '[data-edit="' + CSS.escape(editMode) + '"]'
      dialog.current?.querySelector<HTMLButtonElement>(selector)?.focus()
    })
  }
  const [styleScope, styleTab] = useState(0),
    [styleFilter, filterStyle] = useState('')
  const styleRows = (
    styleScope === 0
      ? catalog.styles
      : (styleScope === 1 ? s.styleStars : s.styleRecent).flatMap((id) =>
          catalog.styles.filter((v) => v.id === id)
        )
  ).filter((v) => (v.zh + ' ' + v.en + ' ' + v.id).toLowerCase().includes(styleFilter.trim().toLowerCase()))
  const alignment = [
    ['left', cn('靠左', 'Left')],
    ['center', cn('居中', 'Center')],
    ['right', cn('靠右', 'Right')]
  ]
  const [scope, sortThemes] = useState(0)
  const [recent, snapshotRecent] = useState(s.themeRecent)
  const draft = kind === 'theme' && typeof themePreview === 'object' ? themePreview : undefined
  const chosen = scope === 3 && typeof themePreview === 'string' ? themePreview : p.theme
  const all: Theme[] = [...catalog.themes, ...s.themes]
  const original = all.find((x) => x.id === (draft?.id ?? chosen)) || all[0]
  const listIds =
    scope === 1
      ? s.themeStars
      : scope === 2
        ? recent
        : scope === 3
          ? s.themeArchive
          : all.map((t) => t.id)
  const filtered = listIds.flatMap((id) =>
    all.filter((t) => t.id === id && s.themeArchive.includes(id) === (scope === 3))
  )
  const title: Record<string, string> = {
    settings: cn('设置', 'Settings'),
    guide: cn('首次使用指南', 'Quick start'),
    theme: draft ? cn('编辑主题副本', 'Edit theme copy') : cn('主题与配色', 'Themes'),
    style: cn('歌词样式', 'Lyric style'),
    lyricFile:
      cn('查看歌词文件', 'View lyrics file') + (s.lyricFormat ? ' · ' + s.lyricFormat.toUpperCase() : ''),
    spectrum: cn('频谱设置', 'Spectrum settings'),
    effects: cn('音效', 'Effects'),
    saveQueue: cn('将队列另存为歌单', 'Save queue as playlist'),
    create: cn('新建歌单', 'New playlist'),
    rename: cn('管理歌单', 'Edit playlist'),
    sourceChoice: cn('手动换源', 'Switch source'),
    info: t?.video ? cn('视频信息', 'Video details') : cn('音频信息', 'Track information')
  }
  const dialog = useDialogFocus<HTMLElement>(kind)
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
  const [tab, changeTab] = useState(0)
  const motion = useMotion(p)
  useEffect(() => {
    if (kind !== 'settings' || tab !== 6 || p.output === 'browser') return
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
  const headings = en
    ? [
        'Appearance',
        'Lyrics',
        'Themes',
        'Mini player',
        'Motion & performance',
        'Playback',
        'Audio output',
        'Local music',
        'Downloads',
        'General',
        'Search',
        'Network & cache',
        'Engine',
        'About',
        'Shortcuts',
        'Developer'
      ]
    : [
        '外观',
        '歌词',
        '主题与配色',
        '迷你模式',
        '动画与性能',
        '播放',
        '音频输出',
        '本地音乐',
        '下载',
        '常规',
        '搜索与推荐',
        '网络与缓存',
        '播放引擎',
        '关于',
        '快捷键',
        '开发者'
      ]
  const close = () => open('')
  const rangeValue = (k: keyof Prefs) =>
    k === 'blur' || k === 'shade'
      ? (s.scenes.home?.[k] ?? p[k])
      : k === 'deskShade'
        ? p.deskShade || 65
        : p[k]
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
        value={Number(rangeValue(k))}
        neutral={k === 'speed' || k === 'videoSpeed' ? 1 : min < 0 && max > 0 ? 0 : undefined}
        change={(n) => set({ [k]: n })}
      />
    )
  const check = (k: keyof Prefs, label: string) =>
    explain(
      k,
      label,
      <label>
        <span>{label}</span>
        <input type="checkbox" checked={!!p[k]} onChange={() => set({ [k]: !p[k] })} />
      </label>
    )
  const quality = (
    k: 'playQuality' | 'downloadQuality' | 'mvQuality' | 'mvDownloadQuality',
    label: string
  ) => {
    const mark =
      k === 'playQuality' || k === 'downloadQuality' ? qualityMarks[audioLevels.indexOf(p[k])] : undefined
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
            const value = e.target.value
            if (k === 'playQuality' || k === 'downloadQuality') {
              const tier = audioLevels.find((level) => String(level) === value)
              if (tier !== undefined) set({ [k]: tier })
            } else set({ [k]: Number(value) })
          }}
        >
          {k.startsWith('mv')
            ? videoHeights.map((n) => (
                <option key={n} value={n}>
                  {n === 1440 ? '2K (1440p)' : n + 'p'}
                </option>
              ))
            : audioLevels.map((v, i) => (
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
  if (kind === 'effects')
    return <SoundStudio {...sharedParts} dialog={dialog} bins={bins} close={close} />

  return (
    <div
      className={'backdrop ' + (editing ? 'style-adjust' : kind)}
      onKeyDown={(e) => {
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
        {!s.materialActive && kind !== 'guide' && !draft && <Ambient s={s} scene="dialog" theme={theme} />}
        <div className="row">
          <h2>{title[kind]}</h2>
          <div className="grow" />
          <Btn
            title={
              ['guide', 'info', 'sourceChoice', 'theme'].includes(kind) ? cn('关闭', 'Close') : 'Close'
            }
            click={close}
          >
            <Icon name="close" />
          </Btn>
        </div>
        <div className="body" key={draft ? 'editor' : 'body'}>
          {kind === 'lyricFile' && (
            <textarea
              aria-label={title.lyricFile}
              readOnly
              value={
                lyricSource ||
                (s.loadingLyrics
                  ? cn('正在加载歌词…', 'Loading lyrics…')
                  : cn('暂无歌词', 'No lyrics available'))
              }
            />
          )}
          {kind === 'guide' && (
            <QuickStart
              en={en}
              prefs={p}
              add={(type) => {
                close()
                send({ type })
              }}
              legacy={() => {
                changeTab(7)
                open('settings')
              }}
              settings={() => {
                changeTab(14)
                open('settings')
              }}
            />
          )}
          {(kind === 'create' || kind === 'saveQueue' || kind === 'rename') && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (name.trim()) {
                  send(list ? { type: 'rename', id, name } : { type: 'create', name, fromQueue: kind==='saveQueue' })
                  close()
                }
              }}
            >
              {kind==='saveQueue' && <p>{s.queue.length} {cn('项，保留当前顺序与重复歌曲','entries, keeping duplicates in playback order')}</p>}
              <input
                className="name"
                aria-label={cn('歌单名称', 'Playlist name')}
                placeholder={cn('歌单名称', 'Name')}
                value={name}
                onChange={(e) => text(e.target.value)}
                maxLength={100}
                autoFocus
              />
              <div className="row">
                {list && (
                  <button type="button" className="pill delete-list" onClick={async () => {
                    const answer = await askUser({
                      kind: 'playlist',
                      danger: true,
                      title: cn('移除该歌单？', 'Remove playlist?'),
                      description: cn('移除后无法撤销。磁盘上的文件和其他歌单都会保留。', 'This cannot be undone. Your files and other playlists will stay intact.'),
                      items: [{ title: list.title, badge: list.ids.length + cn(' 首', ' tracks') }],
                      confirm: cn('移除歌单', 'Remove playlist')
                    })
                    if (answer === 'confirm') {
                      send({ type: 'delete', id })
                      close()
                    }
                  }}>
                    <Trash2 size={16} aria-hidden />
                    {cn('删除', 'Delete')}
                  </button>
                )}
                <div className="grow" />
                <button className="pill primary" type="submit" disabled={!name.trim()}>
                  <Save size={16} aria-hidden />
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
              <div className="theme-tools">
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
                {scope !== 3 && (
                  <>
                    <button onClick={() => send({ type: 'starTheme', id: chosen })}>
                      <Star
                        aria-hidden
                        size={16}
                        fill={s.themeStars.includes(chosen) ? 'currentColor' : 'none'}
                      />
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
              <Reveal>{!filtered.length && <p>{cn('这个分类还没有主题', 'No themes in this category')}</p>}</Reveal>
              <div className="themes">
                {filtered.map((th) => (
                  <button
                    key={th.id}
                    className={chosen === th.id ? 'chosen' : ''}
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
                      <img src={'light://theme/' + th.image} alt="" />
                    ) : (
                      <span style={{ background: th.background, width: '100%', height: 74 }} />
                    )}
                    <span>
                      <span>{en ? th.en : th.zh}</span>
                      {chosen === th.id && <Check aria-hidden />}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
          {editing && (
            <EffectStudio key={editMode} mode={editMode} {...{ s, en, theme, bins, time, close }} back={backToStyles} />
          )}
          {kind === 'style' && !editing && (
            <>
              <SettingExplanation pref="style" title={cn('显示效果', 'Lyric layout')} en={en} />
              <div className="row style-tools">
                {p.style !== 'normal' && (
                  <button className="style-tune-current" onClick={() => editStyle(p.style)}>
                    <SlidersHorizontal size={15} />{cn('调整当前效果', 'Tune current')}
                  </button>
                )}
                <Segments
                  label={cn('样式分类', 'Style category')}
                  value={styleScope}
                  change={styleTab}
                  items={en ? ['All', 'Saved', 'Recent'] : ['全部', '收藏', '最近使用']}
                />
                <ClearField
                  className="pattern"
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
                      title={en ? l.en : l.zh}
                      onClick={() => {
                        set({ style: l.id })
                        close()
                      }}
                    >
                      {en ? l.en : l.zh}
                    </button>
                    {l.id !== 'normal' && (
                      <button
                        className="style-edit"
                        data-edit={l.id}
                        data-custom={!!p.foliaProfiles?.[l.id]}
                        title={cn('调整 ', 'Tune ') + (en ? l.en : l.zh)}
                        aria-label={cn('调整 ', 'Tune ') + (en ? l.en : l.zh)}
                        onClick={() => editStyle(l.id)}
                      >
                        <SlidersHorizontal size={15} />
                      </button>
                    )}
                    <button
                      className="style-star"
                      aria-pressed={s.styleStars.includes(l.id)}
                      title={
                        s.styleStars.includes(l.id)
                          ? cn('取消收藏样式', 'Unsave style')
                          : cn('收藏样式', 'Save style')
                      }
                      onClick={() => send({ type: 'starStyle', id: l.id })}
                    >
                      <Star size={15} fill={s.styleStars.includes(l.id) ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                ))}
              </div>
              <Reveal>{!styleRows.length && <p>{cn('暂无符合条件的样式', 'No matching styles')}</p>}</Reveal>
            </>
          )}
          {kind === 'settings' && (
            <SettingsPanel
              tab={tab}
              changeTab={changeTab}
              en={en}
              headings={headings}
              reduce={motion.settings}
              pages={[
                [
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
                      '滚轮 侧栏 导航 图标 尺寸 自适应 阴影 圆角 紧凑 窗口与列表 Window & list Sidebar size',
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
                        {check('showTabText', cn('显示侧栏文字', 'Show sidebar labels'))}
                        {check('showSongPlays', cn('显示歌曲播放量', 'Show song play counts'))}
                        {check('compact', cn('紧凑列表', 'Compact rows'))}
                        {check('reduceListMotion', cn('减少列表动画', 'Reduce list motion'))}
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
                    title: cn('播放页', 'Now playing'),
                    keywords: '沉浸式封面 专辑 布局 播放页 immersive cover artwork layout',
                    body: check('immersiveCover', cn('沉浸式封面', 'Immersive cover'))
                  },
                  {
                    title: cn('动效', 'Motion'),
                    keywords: '封面 减少动画 动效 Motion',
                    body: (
                      <>
                        {check('coverBounce', cn('暂停时缩放封面', 'Animate cover on pause'))}
                        {check('coverTilt', cn('封面随指针倾斜', 'Tilt cover on hover'))}
                        {check('reduce', cn('减少动画', 'Reduce motion'))}
                        <button className="pill" onClick={() => changeTab(4)}>
                          <SlidersHorizontal size={15}/>{cn('动画与性能设置', 'Motion and performance settings')}
                        </button>
                      </>
                    )
                  },
                  {
                    title: cn('背景', 'Backdrop'),
                    keywords: '背景 遮罩 模糊 背景 Backdrop',
                    body: (
                      <>
                        {range('blur', cn('背景模糊', 'Blur'), 0, 100)}
                        {range('shade', cn('背景遮罩', 'Shade'), 0, 95)}
                      </>
                    )
                  },
                  {
                    title: cn('侧栏快捷入口', 'Sidebar shortcuts'),
                    keywords: '推荐 榜单 歌单 专辑 歌手 电台 MV 用户 导航 侧栏 Sidebar shortcuts',
                    body: (
                      <>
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
                [
                  {
                    title: cn('显示', 'Display'),
                    keywords:
                      '本地歌词 联网匹配 online match local lyrics 文字 副歌词 翻译 繁体 罗马音 假名 注音 furigana 日语 读音 词典 修正 dictionary Japanese 歌词字号 逐字 歌词对齐 显示 Display',
                    body: (
                      <>
                        {check(
                          'onlineLyrics',
                          cn('本地歌词缺失时联网匹配', 'Find missing local lyrics online')
                        )}
                        {check('translation', cn('显示翻译', 'Show translation'))}
                        {check('furigana', cn('日语假名注音', 'Japanese furigana'))}
                        {check('romaji', cn('显示罗马音', 'Show romanization'))}
                        {(p.romaji || (p.furigana && t)) && (
                          <ReadingEditor key={t?.id ?? ''} s={s} en={en} track={t?.id ?? ''} />
                        )}
                        {check('traditionalLyric', cn('繁体歌词', 'Traditional Chinese lyrics'))}
                        {!p.traditionalLyric &&
                          segmented('script', cn('主歌词字形', 'Main lyric script'), [
                            ['original', cn('原文', 'Original')],
                            ['cn', cn('简体', 'Simplified')]
                          ])}
                        {segmented('lyricAlign', cn('歌词对齐', 'Lyric alignment'), alignment)}
                        {check('wordByWord', cn('逐字高亮', 'Word-by-word highlighting'))}
                        {check('simulateLyrics', cn('普通歌词模拟逐字', 'Simulate timing for line lyrics'))}
                        {range('fontSize', cn('歌词字号', 'Font size'), 16, 52)}
                      </>
                    )
                  },
                  {
                    title: cn('Folia 动效','Folia effects'),
                    keywords:
                      'Folia 动效 参数 调谐 像素 歌词 角色 场景 关键字 着色 tune pixel lyrics scene character keyword colors '+catalog.styles.map(l=>l.zh+' '+l.en).join(' '),
                    body: (
                      <>
                        <SettingExplanation
                          pref="foliaProfiles"
                          en={en}
                          title={cn('歌词动效参数', 'Lyric effect settings')}
                          action={
                            <button className="style-tune-current" onClick={() => open('style')}>
                              <SlidersHorizontal size={16} />{cn('样式与参数', 'Styles and controls')}
                            </button>
                          }
                        />
                        <p className="folia-panel-guide">
                          {cn(
                            '每种效果都需要在自己的参数面板中单独设置。打开「样式与参数」，点击效果名称旁的调节图标，即可预览并保存。修改只对该效果生效。',
                            'Each effect has its own controls. Open Styles and controls, then click the sliders beside an effect to preview and save changes for that effect only.'
                          )}
                        </p>
                      </>
                    )
                  },
                  {
                    title: cn('时间轴', 'Timing'),
                    keywords: '偏移 跟随 时间轴 Timing',
                    body: (
                      <>
                        {range('offset', cn('时间偏移（秒）', 'Offset (s)'), -10, 10, 0.1)}
                        {range(
                          'follow',
                          cn('恢复跟随（秒，0 为手动）', 'Follow delay (s), 0 for manual'),
                          0,
                          30
                        )}
                      </>
                    )
                  },
                  {
                    title: cn('桌面歌词', 'Desktop lyrics'),
                    keywords:
                      '锁定 置顶 模拟 逐字 回位 倒计时 透明度 配色 desktop lyrics recenter always on top lock 桌面歌词 Desktop lyrics',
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
                          {p.deskBackground !== 'clear' &&
                            range('deskShade', cn('桌面歌词底衬', 'Backdrop opacity'), 10, 100)}
                          {check(
                            'desktopIndependent',
                            cn('桌面歌词独立配色', 'Custom desktop lyric colors')
                          )}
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
                              {p.deskBackground === 'contrast' && (
                                <p>
                                  {cn(
                                    '高对比度模式会自动提亮文字。',
                                    'High contrast mode brightens the text.'
                                  )}
                                </p>
                              )}
                            </>
                          )}
                          <div className="desk-toggles">
                            {check('deskSimulate', cn('模拟逐字', 'Simulate timing'))}
                            {check('deskCountdown', cn('首句前倒计时', 'Countdown'))}
                            {check('deskTitle', cn('保留歌曲名', 'Show track title'))}
                            {check('hideDeskVideo', cn('看视频时隐藏', 'Hide during video'))}
                            {check('deskTop', cn('桌面歌词置顶', 'Keep on top'))}
                            {check('lock', cn('锁定并穿透鼠标', 'Lock and click through'))}
                          </div>
                          <p className="desk-help">
                            {p.lock
                              ? cn(
                                  '从播放栏的歌词选项或系统托盘解锁。',
                                  'Unlock in the lyrics menu or system tray.'
                                )
                              : cn(
                                  '拖动歌词移动位置，按住 Shift 可水平移动。拖动两侧可调宽度。',
                                  'Drag to move, hold Shift to move horizontally, or drag either edge to resize.'
                                )}
                          </p>
                        </div>
                        {check('deskReturnMotion', cn('移回桌面歌词时平滑移动', 'Animate recentering'))}
                      </>
                    )
                  }
                ],
                [
                  {
                    title: cn('主题与样式', 'Themes & styles'),
                    keywords: '频谱 音效 风格 主题 均衡器 spectrum effects 主题与样式 Themes & styles',
                    body: (
                      <>
                        {['theme', 'effects', 'style', 'spectrum'].map((k) => (
                          <button className="link" key={k} onClick={() => open(k)}>
                            {title[k]}
                            <ChevronRight />
                          </button>
                        ))}
                      </>
                    )
                  },
                  {
                    title: cn('背景与配色', 'Colors & backdrop'),
                    entries: Object.values(backgroundFields(en)),
                    keywords:
                      '明暗 跟随系统 封面 融合 自动 深色 浅色 blend dark light 系统材质 背景材质 system material blur opacity mica acrylic 云母 毛玻璃 亚克力 透明度 模糊 图片 壁纸 主题色 渐变 窗口 高级 配色 背景 folia 背景与配色 Colors & backdrop',
                    body: (
                      <>
                        <Background {...sharedParts} theme={theme} bins={bins} />
                      </>
                    )
                  }
                ],
                [
                  {
                    title: cn('迷你窗口', 'Mini window'),
                    keywords: '贴边 收起 置顶 宽度 迷你窗口 Mini window',
                    body: (
                      <>
                        {range('miniWidth', cn('迷你窗宽度', 'Mini player width'), 340, 640, 1)}
                        {check('miniLyric', cn('迷你窗显示歌词', 'Mini player lyrics'))}
                        {check('miniHide', cn('迷你窗贴边收起', 'Collapse mini player at screen edge'))}
                        {check('miniTop', cn('迷你窗口置顶', 'Mini player always on top'))}
                      </>
                    )
                  },
                  {
                    title: cn('控制按钮', 'Controls'),
                    keywords: '曲谱 快进 快退 控制按钮 Controls',
                    body: (
                      <>
                        {check('showSeekButtons', cn('显示快进和快退按钮', 'Show seek buttons'))}
                        {check(
                          'showSheetButton',
                          cn('在更多操作中显示曲谱', 'Show sheet music in More actions')
                        )}
                      </>
                    )
                  }
                ],
                graphicsSections(sharedParts),
                [
                  {
                    title: cn('播放行为', 'Behavior'),
                    keywords:
                      '停止播放 淡出 关闭当前歌曲 fade stop 双击 歌曲 自动继续 预加载 频谱 快进 淡化 无缝播放 交叉淡化 淡化曲线 等功率 等增益 歌曲衔接 gapless crossfade 记住进度 播放行为 Behavior',
                    body: (
                      <>
                        {selectOne('doubleClick', cn('双击歌曲时', 'Double-click a track'), [
                          ['source', cn('跟随来源列表', 'Follow source')],
                          ['replace', cn('替换队列', 'Replace queue')],
                          ['next', cn('插入下一首并播放', 'Insert next and play')],
                          ['append', cn('追加到队尾并播放', 'Append and play')]
                        ])}
                        {segmented('transition', cn('歌曲衔接', 'Track transition'), [
                          ['normal', cn('普通', 'Normal')],
                          ['gapless', cn('无缝', 'Gapless')],
                          ['crossfade', cn('交叉淡化', 'Crossfade')]
                        ])}
                        {p.transition === 'crossfade' &&
                          range('crossfadeSeconds', cn('交叉淡化时长（秒）', 'Crossfade (s)'), 1, 12)}
                        {p.transition === 'crossfade' &&
                          segmented('crossfadeCurve', cn('淡化曲线', 'Fade curve'), [
                            ['power', cn('等功率', 'Equal power')],
                            ['linear', cn('等增益', 'Equal gain')]
                          ])}
                        {p.transition === 'normal' &&
                          check('preload', cn('预加载下一首本地音乐', 'Preload next local track'))}
                        {check('smoothPause', cn('平滑播放与暂停', 'Smooth play and pause'))}
                        {check('fadeStop', cn('停止播放时淡出', 'Fade on stop'))}
                        {check('keepEffects', cn('切歌时保留音效参数', 'Keep effects between songs'))}
                        {check('autoResume', cn('启动时自动继续播放', 'Resume playback at startup'))}
                        {check('spectrum', cn('显示频谱', 'Spectrum'))}
                        {p.transition === 'normal' &&
                          range('fade', cn('曲首曲尾淡化 ms', 'Fade duration ms'), 0, 5000, 100)}
                        {range('seekStep', cn('快进步长（秒）', 'Seek step (s)'), 1, 60)}
                        {check('savePosition', cn('记住播放进度', 'Remember position'))}
                        {check('remaining', cn('显示歌曲剩余时间', 'Show time left in song'))}
                        {check(
                          'replay',
                          cn('使用 ReplayGain 平衡音量', 'Normalize volume with ReplayGain')
                        )}
                      </>
                    )
                  },
                  {
                    title: cn('换源与重试', 'Recovery'),
                    keywords:
                      '换源 音源 失败 跳过 重试 切换 source retry skip 换源与重试 Recovery Java musicdl 第三方 解析',
                    body: (
                      <>
                        {check('javaResolvers', cn('使用第三方解析服务', 'Use third-party resolvers'))}
                        {check('autoSwitch', cn('播放失败时自动换源', 'Match another source on failure'))}
                        {check(
                          'downloadSwitch',
                          cn('下载失败或音质不足时自动换源', 'Match downloads on failure or lower quality')
                        )}
                        {check(
                          'skipFailed',
                          cn('连续播放时跳过失败曲目', 'Skip unplayable tracks during continuous playback')
                        )}
                        {p.skipFailed && range('skipLimit', cn('连续跳过上限', 'Maximum skips'), 1, 20)}
                        {range('connectionRetries', cn('网络重试', 'Network retries'), 0, 5)}
                        <p className="pref-note">
                          {cn(
                            '优先匹配歌名、歌手、录音版本和时长。也可在「音频信息」中手动换源。',
                            'Matches title, artists, recording version and duration. You can also switch sources in Audio information.'
                          )}
                        </p>
                      </>
                    )
                  },
                  {
                    title: cn('音质', 'Quality'),
                    keywords:
                      '无损 母带 全景声 音质 自动换源 音质不足 Quality Hi-Res HR Master Atmosphere upgrade switch source',
                    body: (
                      <>
                        {quality('playQuality', cn('播放音质偏好', 'Playback quality'))}
                        {check('preferLossless', cn('播放时优先无损', 'Prefer lossless playback'))}
                        {check(
                          'autoUpgrade',
                          cn('音质不足时自动换源', 'Switch sources for better quality')
                        )}

                        {quality('mvQuality', cn('MV 播放画质上限', 'MV resolution limit'))}
                      </>
                    )
                  },
                  {
                    title: cn('LX 音源', 'LX source'),
                    keywords:
                      '脚本 导入 导出 管理 启用 备份 自定义 链接 直链 URL HTTPS import export script LX 音源 LX source',
                    body: (
                      <>
                        <SettingExplanation
                          pref="lxSource"
                          title={cn('导入与使用', 'Import and use')}
                          en={en}
                        />
                        <LxSourceSettings sources={s.lxSources} source={s.lxSource} en={en} />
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
                  }
                ],
                [
                  {
                    title: cn('输出设备', 'Devices'),
                    keywords:
                      '设备 旁路 音效 bypass effects 低延迟 重采样 独占 共享 wasapi latency 输出格式 输出设备 Devices',
                    body: (
                      <>
                        {check('effectsOn', cn('启用音效处理', 'Enable audio effects'))}
                        {s.nativeOutput &&
                          selectOne('output', cn('输出模式', 'Output mode'), [
                            ['browser', cn('系统共享', 'Shared')],
                            ['shared', cn('WASAPI 共享', 'WASAPI shared')],
                            ['exclusive', cn('WASAPI 独占', 'WASAPI exclusive')]
                          ])}
                        {check('restoreOutput', cn('重连后恢复所选设备', 'Restore reconnected output'))}
                        {check('pauseOnDisconnect', cn('所选设备断开时暂停', 'Pause on output loss'))}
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
                        {p.output !== 'browser' ? (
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
                                '协商失败时回退到系统共享输出。',
                                'Falls back to shared playback on error.'
                              )}
                            </p>
                            <p>{s.outputInfo}</p>
                          </>
                        ) : (
                          selectOne('device', cn('输出设备', 'Output'), [
                            ['', cn('系统默认', 'System default')],
                            ...devices.map((d, i) => [d.deviceId, d.label || 'Device ' + (i + 1)]),
                            ...(p.device && !devices.some((d) => d.deviceId === p.device)
                              ? [[p.device, cn('已选设备暂不可用', 'Selected device unavailable')]]
                              : [])
                          ])
                        )}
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
                        {!p.autoRate && (
                          <SettingRow pref="rate" title={cn('处理采样率', 'Processing rate')} en={en}>
                            <select value={p.rate} onChange={(e) => set({ rate: +e.target.value })}>
                              {[44100, 48000, 88200, 96000, 192000].map((n) => (
                                <option key={n} value={n}>
                                  {n} Hz
                                </option>
                              ))}
                            </select>
                          </SettingRow>
                        )}
                      </>
                    )
                  }
                ],
                [
                  {
                    title: cn('扫描', 'Scanning'),
                    keywords: '本地音乐 递归 复扫 音乐目录 扫描 文件夹 时长 扫描 Scanning Folders',
                    body: (
                      <>
                        {check('recursive', cn('扫描子文件夹', 'Scan subfolders'))}
                        {range('minimum', cn('最短时长（秒）', 'Minimum seconds'), 0, 600)}
                        <p>
                          {cn(
                            '登记音乐目录后可重复扫描，更新标签并添加新曲目。移除目录或设备离线均会保留原歌单和文件。',
                            'Rescan registered folders to refresh tags and add new tracks. Removing or disconnecting a folder keeps tracks and files.'
                          )}
                        </p>
                        <div className="row">
                          <button
                            className="pill"
                            onClick={() => send({ type: 'catalogRoots', action: 'add' })}
                          >
                            <RootAdd size={16} />
                            {cn('登记目录', 'Add folder')}
                          </button>
                          <button
                            className="pill"
                            disabled={!s.catalogRoots.length}
                            onClick={() => send({ type: 'catalogRoots', action: 'scan' })}
                          >
                            <RootScan size={16} />
                            {cn('复扫全部', 'Rescan all')}
                          </button>
                        </div>
                        {s.catalogRoots.map(({ id, name }) => (
                          <div key={id} className="row">
                            <span className="grow" style={{ overflowWrap: 'anywhere' }}>
                              {name}
                            </span>
                            <button
                              className="pill"
                              onClick={() => send({ type: 'catalogRoots', action: 'scan', id })}
                            >
                              <RootScan size={15} />
                              {cn('复扫', 'Rescan')}
                            </button>
                            <button
                              className="pill"
                              onClick={() => send({ type: 'catalogRoots', action: 'remove', id })}
                            >
                              <RootRemove size={15} />
                              {cn('移除目录', 'Forget folder')}
                            </button>
                          </div>
                        ))}
                      </>
                    )
                  },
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
                        {p.rememberSort && (
                          <>
                            {selectOne('sort', cn('排序字段', 'Sort by'), [
                              ['', cn('导入顺序', 'Import order')],
                              ...sorts.map(([key, , zh, eng]) => [key, cn(zh, eng)])
                            ])}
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
                          </>
                        )}
                      </>
                    )
                  },
                  {
                    title: cn('历史', 'History'),
                    keywords: '播放历史 历史 History',
                    body: <>{range('historyLimit', cn('播放历史上限', 'History limit'), 0, 10000)}</>
                  },
                  {
                    title: cn('导入与备份', 'Import & backup'),
                    keywords:
                      'Java 迁移 旧版 config.lmd.bak JSON 恢复 快照 合并 歌单 收藏 回滚 历史 导入与备份 Import backup restore migration snapshot merge rollback',
                    body: (
                      <>
                        <p>
                          {cn(
                            '完整导入会替换队列和历史。只合并歌单与收藏可保留当前播放和设置。可回滚到最近两次导入前。',
                            'Full import replaces your queue and history. Merge only lists and favorites to keep playback and settings. Two pre-import snapshots are available after two imports.'
                          )}
                        </p>
                        {(
                          [
                            [
                              'legacyFolder',
                              FolderInput,
                              cn('导入旧版目录', 'Import legacy folder'),
                              cn(
                                '选择含 config.lmd 的旧版目录',
                                'Migrate from a Java folder with config.lmd'
                              )
                            ],
                            [
                              'legacy',
                              ArrowDownToLine,
                              cn('导入 LMD / JSON', 'Import LMD / JSON'),
                              cn(
                                '合并文件中 ID 相同的歌单',
                                'Merge playlists with matching IDs from a file'
                              )
                            ],
                            [
                              'backup',
                              ArrowUpFromLine,
                              cn('备份列表', 'Backup'),
                              cn(
                                '导出 JSON，音乐文件需另行复制',
                                'Export JSON and copy music files separately'
                              )
                            ],
                            [
                              'restore',
                              RotateCcw,
                              cn('回滚导入', 'Rollback'),
                              cn(
                                '选择导入前快照并重启',
                                'Choose a pre-import snapshot and restart'
                              )
                            ]
                          ] as const
                        ).map(([action, ActionIcon, label, summary]) => (
                          <SettingExplanation
                            key={action}
                            pref={action}
                            title={label}
                            en={en}
                            action={
                              <button
                                type="button"
                                className="pill import-action"
                                onClick={() => send({ type: action })}
                              >
                                <ActionIcon size={16} aria-hidden />
                                {label}
                              </button>
                            }
                          >
                            <span className="import-summary">{summary}</span>
                          </SettingExplanation>
                        ))}
                      </>
                    )
                  }
                ],
                [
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
                                <Icon name="collectionFolder" />
                                {cn('选择下载位置', 'Choose download folder')}
                              </button>
                              <button
                                className="folder-path"
                                onClick={() => send({ type: 'downloadFolder' })}
                              ><ActionMusic2 size={15} aria-hidden="true" className="action-symbol" />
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
                                <Icon name="videoFolder" />
                                {cn('选择 MV 下载位置', 'Choose MV folder')}
                              </button>
                              <button className="folder-path" onClick={() => send({ type: 'videoFolder' })}><ActionClapperboard size={15} aria-hidden="true" className="action-symbol" />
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
                    keywords: '音质 歌词 原格式 LRC YRC KRC 翻译 罗马音 逐字 音质与歌词 Quality & lyrics',
                    body: (
                      <>
                        {quality('downloadQuality', cn('下载音质偏好', 'Download quality'))}

                        {quality('mvDownloadQuality', cn('MV 下载画质上限', 'MV download limit'))}
                        {check('downloadLyrics', cn('随歌曲下载歌词', 'Download lyrics'))}
                        {check(
                          'downloadLyricTracks',
                          cn('保存独立译文和罗马音', 'Save translation and romanization files')
                        )}
                        {check('verbatimTimeline', cn('保留逐字时间轴', 'Keep word timing'))}
                        {p.verbatimTimeline &&
                          check('lyricLrcCopy', cn('额外保存逐行 LRC', 'Also save a line-timed LRC'))}
                      </>
                    )
                  }
                ],
                [
                  {
                    title: cn('启动', 'Startup'),
                    keywords: '启动界面 托盘 迷你 主窗口 记住 位置 大小 排序 启动 Startup',
                    body: (
                      <>
                        {segmented('startup', cn('启动界面', 'Start in'), [
                          ['restore', cn('上次界面', 'Previous')],
                          ['main', cn('主窗口', 'Main')],
                          ['mini', cn('迷你模式', 'Mini player')],
                          ['tray', cn('托盘', 'Tray')]
                        ])}
                        {check('rememberLibraryPage',cn('记住曲库页面和收藏分类','Remember library page and favorites tab'))}
                        {check('showMotto',cn('侧栏显示一言','Sidebar quotes'))}
                        {check('rememberWindow', cn('记住主窗口位置和大小', 'Remember window bounds'))}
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
                        {p.volumeMode === 'fixed' &&
                          range('fixedVolume', cn('固定音量', 'Fixed volume'), 0, 1, 0.01)}
                      </>
                    )
                  },
                  {
                    title: cn('关闭主窗口', 'On close'),
                    keywords: '退出 托盘 关闭 询问 迷你 确认 关闭主窗口 On close',
                    body: (
                      <>
                        {segmented('close', cn('关闭主窗口', 'On close'), [
                          ['ask', cn('询问', 'Ask')],
                          ['hide', cn('托盘', 'Tray')],
                          ['mini', cn('迷你模式', 'Mini player')],
                          ['exit', cn('退出', 'Quit')]
                        ])}
                        <p className="pref-note">
                          {cn(
                            '选择「询问」可在关闭时临时决定是否退出，并可记住这次选择。',
                            'Choose Ask to decide each time, with the option to remember your choice.'
                          )}
                        </p>
                      </>
                    )
                  },
                  {
                    title: cn('语言与更新', 'Language and updates'),
                    keywords:
                      'language 语言 中文 英文 更新 自动检查 下载 关于 语言与更新 Language update download',
                    body: (
                      <>
                        {segmented('language', '界面语言 / Language', [
                          ['zh', '简体中文'],
                          ['en', 'English']
                        ])}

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
                        <button className="pill" onClick={() => changeTab(13)}>
                          <Info size={16} aria-hidden />
                          {cn('关于与更新', 'About and updates')}
                        </button>
                      </>
                    )
                  }
                ],
                [
                  {
                    title: cn('来源', 'Sources'),
                    keywords: '默认搜索 音源 记住 分类 来源 Sources',
                    body: (
                      <>
                        {selectOne('defaultSource', cn('默认搜索来源', 'Default search source'), [
                          ['ALL', cn('全部', 'All')],
                          ...installedSources.map((id): [string, string] => [id, channels[id]])
                        ])}
                        {check('rememberSources', cn('记住各分类上次音源', 'Remember source per section'))}
                      </>
                    )
                  },
                  {
                    title: cn('建议与历史', 'Suggestions'),
                    keywords:
                      '分页 每页 条数 每批 评论 page size 搜索提示 热搜 历史 建议 建议与历史 Suggestions',
                    body: (
                      <>
                        {check('hotSearch', cn('显示热搜', 'Trending searches'))}
                        {check('suggest', cn('显示搜索建议', 'Search suggestions'))}

                        {range('searchLimit', cn('搜索历史上限', 'Search limit'), 0, 500)}
                        {range('pageSize', cn('搜索与推荐每批条数', 'Results per batch'), 10, 50, 5)}
                        {range('commentPageSize', cn('评论每批条数', 'Comments per batch'), 10, 50, 5)}
                      </>
                    )
                  }
                ],
                [
                  {
                    title: cn('连接', 'Connection'),
                    keywords: '超时 连接 网络缓冲 预读 时长 内存 磁盘缓存 Buffer Disk Connection',
                    body: (
                      <>
                        {range(
                          'mediaTimeout',
                          cn('媒体连接超时（秒）', 'Media connection timeout (s)'),
                          3,
                          120
                        )}
                        {range('bufferMiB', cn('网络缓冲容量（MiB）', 'Network buffer (MiB)'), 1, 64)}
                        {range(
                          'preloadSeconds',
                          cn('提前准备下一曲（秒）', 'Prepare next track (s)'),
                          5,
                          90
                        )}
                        {range('bufferSeconds', cn('预读时长（秒）', 'Read-ahead (s)'), 0, 30)}
                        {check('diskCache', cn('临时缓存在线音频到磁盘', 'Cache online audio on disk'))}
                      </>
                    )
                  },
                  {
                    title: cn('代理与缓存', 'Proxy & cache'),
                    entries: [
                      cn('媒体缓存', 'Media cache'),
                      cn('在线代理', 'Online proxy'),
                      cn('转码缓存清理', 'PCM cleanup')
                    ],
                    keywords:
                      'proxy http https 代理 PCM 转码 缓存 目录 路径 folder 上限 清理 代理与缓存 Proxy & cache',
                    body: (
                      <>
                        <Network {...sharedParts} />
                      </>
                    )
                  }
                ],
                [
                  {
                    title: cn('运行状态', 'Diagnostics'),
                    keywords:
                      '预读 命中 回退 最近一次衔接 输出 播放 状态 音频链路 基础延迟 信号处理 设备 WASAPI DSP 音频 引擎 engine output 运行状态 Diagnostics',
                    body: <EngineReport en={en} s={s} />
                  },
                  {
                    title: cn('解码与日志', 'Codecs & events'),
                    keywords:
                      '解码 检测 能力 MSE 报告 诊断 日志 播放事件 codec check log events report',
                    body: <EngineChecks s={s} en={en} />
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
                        {!t && (
                          <p className="pref-note">
                            {cn('播放歌曲时可查看曲目工具。', 'Play a song to see its tools.')}
                          </p>
                        )}
                      </>
                    )
                  }
                ],
                [
                  {
                    title: cn('项目与支持', 'Project & support'),
                    keywords:
                      '版本 检查更新 Java 许可 反馈 致谢 源码 GitHub guide license credits updates version 项目与支持 Project & support',
                    body: (
                      <>
                        <About {...sharedParts} />
                      </>
                    )
                  }
                ],
                [
                  {
                    title: cn('启用方式', 'Activation'),
                    keywords: '快捷键 开关 启用方式 Activation',
                    body: <>{check('shortcutsOn', cn('启用应用内快捷键', 'Enable shortcuts'))}</>
                  },
                  {
                    title: cn('按键绑定', 'Key bindings'),
                    keywords:
                      '快捷键 播放 暂停 上一首 下一首 恢复默认 全屏 音量 迷你 hotkey shortcuts reset keys 按键绑定 Key bindings',
                    body: (
                      <>
                        <Shortcuts {...sharedParts} />
                      </>
                    )
                  }
                ],
                [
                  {
                    title: cn('运行日志', 'Runtime log'),
                    keywords: '控制台 记录 采集 搜索 筛选 级别 模块 日志 写入本地文件 追加 覆盖 log console capture filter append overwrite Alt Shift D',
                    entries: [cn('采集运行日志','Capture runtime logs'),cn('日志写入本地文件','Write logs to file'),cn('日志写入模式','Log file mode')],
                    body: <RecordingPanel {...sharedParts} kind="runtime" />
                  },
                  {
                    title: cn('内存监控', 'Memory'),
                    keywords: '进程 性能 曲线 工作集 JS 堆 CPU 内存监控 采样间隔 采样写入本地文件 追加 覆盖 memory monitor heap sample interval Alt Shift M',
                    entries: [cn('监控内存与 CPU','Monitor memory and CPU'),cn('采样写入本地文件','Write samples to file'),cn('采样间隔','Sample interval'),cn('采样写入模式','Sample file mode')],
                    body: <RecordingPanel {...sharedParts} kind="memory" />
                  },
                  {
                    title: cn('运行环境', 'Runtime'),
                    keywords: '开发者 资源检查 诊断摘要 架构 版本 Developer resources diagnostics Electron Chromium Node.js GStreamer',
                    body: <RuntimeReport en={en} />
                  },
                  {
                    title: cn('调试工具', 'Debugging'),
                    keywords: '开发者工具 控制台 调试 播放引擎 DevTools console debugging engine',
                    body: <DeveloperTools en={en} engine={() => changeTab(12)} />
                  }
                ]
              ]}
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
              <RotateCcw size={16} aria-hidden />
              {cn('恢复默认', 'Reset')}
            </button>
            <button className="pill primary" onClick={close}><ActionCheck size={15} aria-hidden="true" className="action-symbol" />
              {cn('完成', 'Done')}
            </button>
          </div>
        )}
        {kind === 'settings' && (
          <div className="end" data-live={cn('更改即时生效', 'Changes apply immediately')}>
            <RevertSettings en={en} close={close} />
            <button className="pill primary" onClick={close}><ActionCheck size={15} aria-hidden="true" className="action-symbol" />
              {cn('完成', 'Done')}
            </button>
          </div>
        )}
        {kind === 'theme' && draft && (
          <div className="end">
            <button className="pill" onClick={() => preview('')}><ActionX size={15} aria-hidden="true" className="action-symbol" />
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
              <Save size={16} aria-hidden />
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
              <FileInput size={16} aria-hidden />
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
              <FolderInput size={16} aria-hidden />
              {cn('导入目录', 'Import folder')}
            </button>
            <button
              className="pill"
              {...helpTip('exportFolder', en)}
              onClick={() => send({ type: 'exportFolder' })}
            >
              <FolderOutput size={16} aria-hidden />
              {cn('导出目录', 'Export folder')}
            </button>
            <button
              className="pill"
              {...helpTip('exportTheme', en)}
              onClick={() => send({ type: 'exportTheme' })}
            >
              <FileOutput size={16} aria-hidden />
              {cn('导出当前主题', 'Export active')}
            </button>
            {theme.image&&<ResourceButton en={en} label={cn('导出主题背景','Save theme background')} src={'light://theme/'+theme.image}/>}
            {s.themes.some((t) => t.id === chosen) && (scope !== 3 || s.themeArchive.includes(chosen)) && (
              <button
                className="pill"
                {...helpTip(scope === 3 ? 'restoreTheme' : 'archiveTheme', en)}
                onClick={() => {
                  send({ type: 'archiveTheme', id: chosen })
                  close()
                }}
              >
                {scope === 3 ? <ArchiveRestore size={16} /> : <Archive size={16} />}
                {scope === 3 ? cn('恢复主题', 'Restore') : cn('归档', 'Archive')}
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
