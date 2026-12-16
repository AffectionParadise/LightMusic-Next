import { sourceIcon } from './TrackBadges'
import { audioLevels, audioNames, qualityMarks } from '../../shared/quality'
import { videoHeights } from '../../shared/sources'
import { supportsSheets } from '../../shared/sheets'
import type { Theme } from '../../core/theme'
import { useState, useEffect, type ReactNode } from 'react'
import { LxSourceSettings } from './LxSourceSettings'
import { SettingExplanation, SettingRow } from './SettingExplanation'
import { QuickStart, RemovePlaylist } from './LibraryDialogs'
import { channels } from '../../shared/sources'
import {
  Star,
  Check,
  ChevronRight,
  ArrowUpFromLine,
  ArrowDownToLine,
  Copy,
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
import { active, spectrumDefaults, type Prefs } from '../../shared/model'
import { TrackInfo } from './TrackInfo'
import { SourcePicker } from './SourcePicker'
import { SpectrumSettings } from './SpectrumSettings'
import catalog from '../../shared/catalog.json'
import { Advanced, Details } from './Effects'
import { Shortcuts, Network } from './SettingsParts'
import { scenes } from '../../shared/appearance'
import { Background, About, backgroundFields } from './Appearance'
import { Ambient } from './Ambient'
import { windowPresets } from '../../core/layout'
import { SettingsPanel, FontPicker } from './SettingsPanel'
import { Layer, useDialogFocus } from './Popups'
import { Icon, Segments, SegmentSetting } from './Controls'
import { DesktopChoices, DesktopLyricPreview } from './DesktopLyrics'
import { Equalizer } from './Equalizer'
import { Slider, ClearField } from './Inputs'
import { Btn, type Shared } from './App'
export function Options({
  s,
  en,
  send,
  set,
  open,
  panel,
  theme,
  bins,
  preview,
  time
}: Shared & {
  theme: Theme
  bins: number[]
  panel: string
  preview: (v: string | Theme) => void
  time: number
}) {
  const p = s.prefs,
    t = active(s),
    cn = (a: string, b: string) => (en ? b : a)
  const [kind, id] = panel.split(':'),
    list = s.lists.find((l) => l.id === id)
  const [removing, confirmRemoval] = useState(false)
  const [name, text] = useState(list?.title || ''),
    [nativeDevices, nativeOutputs] = useState<import('../../shared/output').Endpoint[]>([]),
    [devices, outputs] = useState<MediaDeviceInfo[]>([]),
    [chosen, select] = useState(p.theme)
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
  const [draft, edit] = useState<Theme>()
  const all: Theme[] = [...catalog.themes, ...s.themes]
  const original = all.find((x) => x.id === chosen) || all[0]
  const listIds =
    scope === 1
      ? s.themeStars
      : scope === 2
        ? s.themeRecent
        : scope === 3
          ? s.themeArchive
          : all.map((t) => t.id)
  const filtered = listIds.flatMap((id) =>
    all.filter((t) => t.id === id && s.themeArchive.includes(id) === (scope === 3))
  )
  function patchTheme(t: Theme) {
    edit(t)
    preview(t)
  }
  const title: Record<string, string> = {
    settings: cn('设置', 'Settings'),
    guide: cn('首次使用指南', 'Quick start'),
    theme: cn('主题与配色', 'Themes'),
    style: cn('歌词样式', 'Lyric style'),
    lyricFile:
      cn('查看歌词文件', 'View lyrics file') + (s.lyricFormat ? ' · ' + s.lyricFormat.toUpperCase() : ''),
    spectrum: cn('频谱设置', 'Spectrum settings'),
    effects: cn('音效', 'Effects'),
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
  useEffect(() => {
    if (kind !== 'settings' || tab !== 5 || p.output === 'browser') return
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
  const [saved] = useState(p)
  const [originalScenes] = useState(s.scenes)
  const sharedParts = { s, set, en, send }
  const headings = en
    ? [
        'Appearance',
        'Lyrics',
        'Themes',
        'Mini player',
        'Playback',
        'Audio output',
        'Local music',
        'Downloads',
        'General',
        'Search',
        'Network & cache',
        'Engine',
        'About',
        'Shortcuts'
      ]
    : [
        '外观',
        '歌词',
        '主题与配色',
        '迷你模式',
        '播放',
        '音频输出',
        '本地音乐',
        '下载',
        '常规',
        '搜索与推荐',
        '网络与缓存',
        '播放引擎',
        '关于',
        '快捷键'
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
  return (
    <div
      className={'backdrop ' + kind}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        ref={dialog}
        className="dialog"
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        aria-label={title[kind]}
      >
        {!s.materialActive && kind !== 'guide' && <Ambient s={s} scene="dialog" theme={theme} />}
        <div className="row">
          <h2>{title[kind]}</h2>
          <div className="grow" />
          <Btn
            title={
              kind === 'guide' || kind === 'info' || kind === 'sourceChoice' ? cn('关闭', 'Close') : 'Close'
            }
            click={close}
          >
            <Icon name="close" />
          </Btn>
        </div>
        <div className="body">
          {kind === 'lyricFile' && (
            <>
              <button
                className="pill"
                disabled={!lyricSource}
                onClick={() => void navigator.clipboard.writeText(lyricSource)}
              >
                <Copy size={16} aria-hidden />
                {cn('复制全部歌词', 'Copy all lyrics')}
              </button>
              <pre>{lyricSource || cn('暂无歌词', 'No lyrics available')}</pre>
            </>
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
                changeTab(6)
                open('settings')
              }}
              settings={() => {
                changeTab(headings.length - 1)
                open('settings')
              }}
            />
          )}
          {(kind === 'create' || kind === 'rename') && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (name.trim()) {
                  send(list ? { type: 'rename', id, name } : { type: 'create', name })
                  close()
                }
              }}
            >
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
                  <button type="button" className="pill delete-list" onClick={() => confirmRemoval(true)}>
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
              <Layer portal>
                {removing && list && (
                  <RemovePlaylist
                    en={en}
                    list={list}
                    cancel={() => confirmRemoval(false)}
                    remove={() => {
                      confirmRemoval(false)
                      send({ type: 'delete', id })
                      close()
                    }}
                  />
                )}
              </Layer>
            </form>
          )}
          {kind === 'info' && <TrackInfo s={s} en={en} send={send} set={set} time={time} open={open} />}
          {kind === 'sourceChoice' && <SourcePicker s={s} en={en} open={open} />}
          {kind === 'theme' && draft && (
            <>
              <input
                className="name"
                aria-label={cn('主题名称', 'Theme name')}
                maxLength={80}
                value={draft.zh}
                onChange={(e) => patchTheme({ ...draft, zh: e.target.value })}
              />
              <SettingExplanation pref="themeMode" title={cn('外观', 'Mode')} en={en}>
                <SegmentSetting
                  title={cn('外观', 'Mode')}
                  value={draft.mode}
                  change={(mode) => patchTheme({ ...draft, mode })}
                  options={[
                    ['DARK', cn('深色', 'Dark')],
                    ['LIGHT', cn('浅色', 'Light')]
                  ]}
                />
              </SettingExplanation>
              {original.image && (
                <SettingRow pref="themeImage" title={cn('保留背景图片', 'Keep background image')} en={en}>
                  <input
                    type="checkbox"
                    checked={!!draft.image}
                    onChange={(e) =>
                      patchTheme({ ...draft, image: e.target.checked ? original.image : '' })
                    }
                  />
                </SettingRow>
              )}
              <SettingRow pref="background" title={cn('背景', 'Background')} en={en}>
                <input
                  type="color"
                  value={draft.background.slice(0, 7)}
                  onChange={(e) => patchTheme({ ...draft, background: e.target.value })}
                />
              </SettingRow>
              {(['textPrimary', 'accent', 'lyricHighlight', 'spectrum'] as const).map((key, i) => (
                <SettingRow
                  key={key}
                  pref={key === 'spectrum' ? 'themeSpectrum' : key}
                  title={
                    (en
                      ? ['Text', 'Accent', 'Active lyric', 'Spectrum']
                      : ['正文', '强调色', '歌词高亮', '频谱'])[i]
                  }
                  en={en}
                >
                  <input
                    data-color={key}
                    type="color"
                    value={(draft.colors[key] || draft.colors.accent).slice(0, 7)}
                    onChange={(e) =>
                      patchTheme({ ...draft, colors: { ...draft.colors, [key]: e.target.value } })
                    }
                  />
                </SettingRow>
              ))}
              <div className="end">
                <button
                  className="pill"
                  onClick={() => {
                    edit(undefined)
                    preview(chosen)
                  }}
                >
                  {cn('取消', 'Cancel')}
                </button>
                <button
                  className="pill primary"
                  disabled={!draft.zh.trim()}
                  onClick={() => {
                    const { accent, textPrimary, lyricHighlight, spectrum } = draft.colors
                    send({
                      type: 'copyTheme',
                      id: chosen,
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
            </>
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
                    sortThemes(i)
                    select(p.theme)
                    preview(p.theme)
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
                        patchTheme({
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
              {!filtered.length && <p>{cn('这个分类还没有主题', 'No themes in this category')}</p>}
              <div className="themes">
                {filtered.map((th) => (
                  <button
                    key={th.id}
                    className={chosen === th.id ? 'chosen' : ''}
                    onClick={() => {
                      preview(th.id)
                      select(th.id)
                    }}
                    onDoubleClick={() => {
                      if (scope === 3) return
                      set({ theme: th.id })
                      close()
                    }}
                  >
                    {th.image ? (
                      <img src={'light://theme/' + th.image} />
                    ) : (
                      <span style={{ background: th.background, width: '100%', height: 74 }} />
                    )}
                    <span>
                      {en ? th.en : th.zh}
                      {chosen === th.id && <Check />}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
          {kind === 'style' && (
            <>
              <SettingExplanation pref="style" title={cn('显示效果', 'Lyric layout')} en={en} />
              <div className="row style-tools">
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
              {!styleRows.length && <p>{cn('暂无符合条件的样式', 'No matching styles')}</p>}
            </>
          )}
          {kind === 'settings' && (
            <SettingsPanel
              tab={tab}
              changeTab={changeTab}
              en={en}
              headings={headings}
              reduce={p.reduce}
              pages={[
                [
                  {
                    title: cn('字体', 'Fonts'),
                    entries: [cn('界面字体', 'Interface font'), cn('歌词字体', 'Lyrics font')],
                    keywords:
                      '鸿蒙 小米 像素 思源黑体 字体 字型 HarmonyOS MiSans Source Han Sans Pixel Typefaces 字体 Fonts',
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
                    title: cn('动效', 'Motion'),
                    keywords: '封面 减少动画 动效 Motion',
                    body: (
                      <>
                        {check('coverBounce', cn('暂停时缩放封面', 'Animate cover on pause'))}
                        {check('coverTilt', cn('封面随指针倾斜', 'Tilt cover on hover'))}
                        {check('reduce', cn('减少动画', 'Reduce motion'))}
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
                    keywords: '文字 副歌词 翻译 繁体 罗马音 歌词字号 逐字 歌词对齐 显示 Display',
                    body: (
                      <>
                        {check('translation', cn('显示翻译', 'Show translation'))}
                        {check('romaji', cn('显示罗马音', 'Show romanization'))}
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
                              <SettingRow pref="desktopText" title={cn('歌词文字', 'Lyric text')} en={en}>
                                <input
                                  type="color"
                                  value={p.desktopText}
                                  onChange={(e) => set({ desktopText: e.target.value })}
                                />
                              </SettingRow>
                              <SettingRow
                                pref="desktopAccent"
                                title={cn('歌词高亮', 'Lyric highlight')}
                                en={en}
                              >
                                <input
                                  type="color"
                                  value={p.desktopAccent}
                                  onChange={(e) => set({ desktopAccent: e.target.value })}
                                />
                              </SettingRow>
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
                      '系统材质 背景材质 system material blur opacity mica acrylic 云母 毛玻璃 亚克力 透明度 模糊 图片 壁纸 主题色 渐变 窗口 高级 配色 背景 folia 背景与配色 Colors & backdrop',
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
                        {check('showSheetButton', cn('显示曲谱按钮', 'Show sheet music button'))}
                      </>
                    )
                  }
                ],
                [
                  {
                    title: cn('播放行为', 'Behavior'),
                    keywords: '双击 歌曲 自动继续 预加载 频谱 快进 淡化 记住进度 播放行为 Behavior',
                    body: (
                      <>
                        {selectOne('doubleClick', cn('双击歌曲时', 'Double-click a track'), [
                          ['source', cn('跟随来源列表', 'Follow source')],
                          ['replace', cn('替换队列', 'Replace queue')],
                          ['next', cn('插入下一首并播放', 'Insert next and play')],
                          ['append', cn('追加到队尾并播放', 'Append and play')]
                        ])}
                        {check('preload', cn('预加载下一首本地音乐', 'Preload next local track'))}
                        {check('smoothPause', cn('平滑播放与暂停', 'Smooth play and pause'))}
                        {check('keepEffects', cn('切歌时保留音效参数', 'Keep effects between songs'))}
                        {check('autoResume', cn('启动时自动继续播放', 'Resume playback at startup'))}
                        {check('spectrum', cn('显示频谱', 'Spectrum'))}
                        {range('fade', cn('曲首曲尾淡化 ms', 'Fade duration ms'), 0, 5000, 100)}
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
                          cn('下载地址不可用时自动换源', 'Match other sources for unavailable downloads')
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
                    keywords: '脚本 导入 自定义 链接 直链 URL HTTPS import script LX 音源 LX source',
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
                    keywords: '设备 低延迟 重采样 独占 共享 wasapi latency 输出格式 输出设备 Devices',
                    body: (
                      <>
                        {s.nativeOutput &&
                          selectOne('output', cn('输出模式', 'Output mode'), [
                            ['browser', cn('系统共享', 'Shared')],
                            ['shared', cn('WASAPI 共享', 'WASAPI shared')],
                            ['exclusive', cn('WASAPI 独占', 'WASAPI exclusive')]
                          ])}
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
                            ...devices.map((d, i) => [d.deviceId, d.label || 'Device ' + (i + 1)])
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
                    keywords: '本地音乐 递归 扫描 文件夹 时长 扫描 Scanning',
                    body: (
                      <>
                        {check('recursive', cn('扫描子文件夹', 'Scan subfolders'))}
                        {range('minimum', cn('最短时长（秒）', 'Minimum seconds'), 0, 600)}
                      </>
                    )
                  },
                  {
                    title: cn('历史', 'History'),
                    keywords: '播放历史 历史 History',
                    body: <>{range('historyLimit', cn('播放历史上限', 'History limit'), 1, 10000)}</>
                  },
                  {
                    title: cn('导入与备份', 'Import & backup'),
                    keywords: 'Java 迁移 旧版 LMD JSON 回滚 历史 导入与备份 Import & backup',
                    body: (
                      <>
                        <div className="row wrap">
                          <button className="pill" onClick={() => send({ type: 'legacyFolder' })}>
                            <FolderInput size={16} aria-hidden />
                            {cn('导入旧版目录', 'Import legacy folder')}
                          </button>
                          <button className="pill" onClick={() => send({ type: 'legacy' })}>
                            <ArrowDownToLine />
                            {cn('导入 LMD / JSON', 'Import LMD / JSON')}
                          </button>
                          <button className="pill" onClick={() => send({ type: 'backup' })}>
                            <ArrowUpFromLine />
                            {cn('备份列表', 'Backup')}
                          </button>
                          <button className="pill" onClick={() => send({ type: 'restore' })}>
                            <RotateCcw size={16} aria-hidden />
                            {cn('回滚导入', 'Rollback')}
                          </button>
                        </div>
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
                              >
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
                              <button className="folder-path" onClick={() => send({ type: 'videoFolder' })}>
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
                          'downloadPattern',
                          cn('文件名模板', 'Filename'),
                          <label>
                            <span>{cn('文件名模板', 'Filename')}</span>
                            <input
                              className="pattern"
                              maxLength={100}
                              defaultValue={p.downloadPattern}
                              onBlur={(e) => {
                                if (e.target.value.includes('{title}'))
                                  set({ downloadPattern: e.target.value })
                                else e.target.value = p.downloadPattern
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
                        {check('lyricLrcCopy', cn('额外保存逐行 LRC', 'Also save a line-timed LRC'))}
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
                        {check('rememberWindow', cn('记住主窗口位置和大小', 'Remember window bounds'))}
                        {check('rememberSort', cn('记住列表排序', 'Remember sorting'))}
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
                        <button className="pill" onClick={() => changeTab(12)}>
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
                          ...Object.entries(channels)
                        ])}
                        {check('rememberSources', cn('记住各分类上次音源', 'Remember source per section'))}
                      </>
                    )
                  },
                  {
                    title: cn('建议与历史', 'Suggestions'),
                    keywords: '搜索提示 热搜 历史 建议 建议与历史 Suggestions',
                    body: (
                      <>
                        {check('hotSearch', cn('显示热搜', 'Trending searches'))}
                        {check('suggest', cn('显示搜索建议', 'Search suggestions'))}

                        {range('searchLimit', cn('搜索历史上限', 'Search limit'), 1, 500)}
                      </>
                    )
                  }
                ],
                [
                  {
                    title: cn('连接', 'Connection'),
                    keywords: '超时 连接 连接 Connection',
                    body: (
                      <>
                        {range(
                          'mediaTimeout',
                          cn('媒体连接超时（秒）', 'Media connection timeout (s)'),
                          3,
                          120
                        )}
                      </>
                    )
                  },
                  {
                    title: cn('代理与缓存', 'Proxy & cache'),
                    keywords: 'proxy http https 代理 PCM 转码 缓存 上限 清理 代理与缓存 Proxy & cache',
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
                      '输出 播放 状态 解码器 诊断 设备 gst gstreamer 音频 引擎 engine output 运行状态 Diagnostics',
                    body: (
                      <>
                        <Details s={s} en={en} />
                      </>
                    )
                  },
                  {
                    title: cn('曲目工具', 'Track tools'),
                    keywords: 'MV 曲谱 音频信息 曲目工具 Track tools',
                    body: (
                      <>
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
                ]
              ]}
            />
          )}
          {kind === 'spectrum' && <SpectrumSettings s={s} en={en} set={set} />}
          {kind === 'effects' && (
            <>
              {range('speed', cn('播放速度', 'Speed'), 0.5, 2, 0.05)}
              {check('tape', cn('磁带模式', 'Tape'))}
              <Equalizer p={p} en={en} set={set} />
              {range('pan', cn('左右平衡', 'Pan'), -1, 1, 0.01)}
              {check('mono', cn('单声道', 'Mono'))}
              {check('compress', cn('压缩器', 'Compressor'))}
              {range('echo', cn('回声', 'Echo'), 0, 0.7, 0.01)}
              {range('high', cn('高通 Hz', 'High pass'), 20, 4000, 10)}
              {range('low', cn('低通 Hz', 'Low pass'), 1000, 20000, 100)}
              <Advanced s={s} en={en} send={send} set={set} />
            </>
          )}
        </div>
        {kind === 'spectrum' && (
          <div className="end">
            <button className="pill" onClick={() => set(spectrumDefaults)}>
              <RotateCcw size={16} aria-hidden />
              {cn('恢复默认', 'Reset')}
            </button>
            <button className="pill primary" onClick={close}>
              {cn('完成', 'Done')}
            </button>
          </div>
        )}
        {kind === 'settings' && (
          <div className="end" data-live={cn('更改即时生效', 'Changes apply immediately')}>
            <button
              className="pill"
              onClick={() => {
                set(saved)
                for (const key of scenes) send({ type: 'picture', key, value: originalScenes[key] })
                close()
              }}
            >
              <RotateCcw size={16} aria-hidden />
              {cn('还原设置', 'Revert')}
            </button>
            <button className="pill primary" onClick={close}>
              {cn('完成', 'Done')}
            </button>
          </div>
        )}
        {kind === 'theme' && !draft && (
          <div className="end">
            <button
              className="pill"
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
              onClick={() => {
                send({ type: 'themeFolder' })
                close()
              }}
            >
              <FolderInput size={16} aria-hidden />
              {cn('导入目录', 'Import folder')}
            </button>
            <button className="pill" onClick={() => send({ type: 'exportFolder' })}>
              <FolderOutput size={16} aria-hidden />
              {cn('导出目录', 'Export folder')}
            </button>
            <button className="pill" onClick={() => send({ type: 'exportTheme' })}>
              <FileOutput size={16} aria-hidden />
              {cn('导出当前主题', 'Export active')}
            </button>
            {s.themes.some((t) => t.id === chosen) && (scope !== 3 || s.themeArchive.includes(chosen)) && (
              <button
                className="pill"
                onClick={() => {
                  send({ type: 'archiveTheme', id: chosen })
                  close()
                }}
              >
                {scope === 3 ? <ArchiveRestore size={16} /> : <Archive size={16} />}
                {scope === 3 ? cn('恢复主题', 'Restore') : cn('归档', 'Archive')}
              </button>
            )}
            <div className="grow" />
            <button className="pill" onClick={close}>
              {cn('取消', 'Cancel')}
            </button>
            <button
              className="pill primary"
              disabled={scope === 3}
              onClick={() => {
                set({ theme: chosen })
                close()
              }}
            >
              <Icon name="apply" />
              {cn('应用主题', 'Apply')}
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
