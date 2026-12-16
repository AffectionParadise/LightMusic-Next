import { sourceIcon } from './TrackBadges'
import { audioLevels, audioNames, qualityMarks } from '../../shared/quality'
import { videoHeights } from '../../shared/sources'
import { supportsSheets } from '../../shared/sheets'
import type { Theme } from '../../core/theme'
import { useState, useEffect, type ReactNode } from 'react'
import { SettingExplanation } from './SettingExplanation'
import { QuickStart, RemovePlaylist } from './LibraryDialogs'
import { channels } from '../../shared/sources'
import { Star, Check, ChevronRight, ArrowUpFromLine, ArrowDownToLine } from 'lucide-react'
import { active, lyricSubtitle, spectrumDefaults, subtitlePrefs, type Prefs } from '../../shared/model'
import { TrackInfo } from './TrackInfo'
import { SpectrumSettings } from './SpectrumSettings'
import catalog from '../../shared/catalog.json'
import { Advanced, Details } from './Effects'
import { Shortcuts, Network } from './SettingsParts'
import { scenes } from '../../shared/appearance'
import { Background, About } from './Appearance'
import { Ambient } from './Ambient'
import { useSlidingSelection } from './Interactions'
import { Layer, useDialogFocus } from './Popups'
import { Icon, Segments } from './Controls'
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
    lyricFile: cn('查看歌词文件', 'View lyrics file'),
    spectrum: cn('频谱设置', 'Spectrum settings'),
    effects: cn('音效', 'Effects'),
    create: cn('新建歌单', 'New playlist'),
    rename: cn('管理歌单', 'Edit playlist'),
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
  }, [kind, s.session, s.lines.length])
  const [tab, changeTab] = useState(0)
  const settingsNav = useSlidingSelection(kind + tab)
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
  const explain = (k: keyof Prefs, label: string, control: ReactNode) =>
    kind === 'settings' ? (
      <SettingExplanation key={k} pref={k} title={label} en={en}>
        {control}
      </SettingExplanation>
    ) : (
      control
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
  ) => (
    <label>
      {label}
      <select
        aria-label={label}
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
                className={qualityMarks[i] ? 'source-option' : undefined}
                style={qualityMarks[i] ? sourceIcon(qualityMarks[i], 'quality') : undefined}
              >
                {cn(audioNames[i][0], audioNames[i][1])}
              </option>
            ))}
      </select>
    </label>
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
          <Btn title={kind === 'guide' || kind === 'info' ? cn('关闭', 'Close') : 'Close'} click={close}>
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
                    {cn('删除', 'Delete')}
                  </button>
                )}
                <div className="grow" />
                <button className="pill primary" type="submit" disabled={!name.trim()}>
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
          {kind === 'info' && <TrackInfo s={s} en={en} send={send} set={set} time={time} />}
          {kind === 'theme' && draft && (
            <>
              <input
                className="name"
                aria-label={cn('主题名称', 'Theme name')}
                maxLength={80}
                value={draft.zh}
                onChange={(e) => patchTheme({ ...draft, zh: e.target.value })}
              />
              <label>
                {cn('外观', 'Mode')}
                <select value={draft.mode} onChange={(e) => patchTheme({ ...draft, mode: e.target.value })}>
                  <option value="DARK">{cn('深色', 'Dark')}</option>
                  <option value="LIGHT">{cn('浅色', 'Light')}</option>
                </select>
              </label>
              {original.image && (
                <label>
                  {cn('保留背景图片', 'Keep background image')}
                  <input
                    type="checkbox"
                    checked={!!draft.image}
                    onChange={(e) =>
                      patchTheme({ ...draft, image: e.target.checked ? original.image : '' })
                    }
                  />
                </label>
              )}
              <label>
                {cn('背景', 'Background')}
                <input
                  type="color"
                  value={draft.background.slice(0, 7)}
                  onChange={(e) => patchTheme({ ...draft, background: e.target.value })}
                />
              </label>
              {(['textPrimary', 'accent', 'lyricHighlight', 'spectrum'] as const).map((key, i) => (
                <label key={key}>
                  {
                    (en
                      ? ['Text', 'Accent', 'Active lyric', 'Spectrum']
                      : ['正文', '强调色', '歌词高亮', '频谱'])[i]
                  }
                  <input
                    data-color={key}
                    type="color"
                    value={(draft.colors[key] || draft.colors.accent).slice(0, 7)}
                    onChange={(e) =>
                      patchTheme({ ...draft, colors: { ...draft.colors, [key]: e.target.value } })
                    }
                  />
                </label>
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
                  {cn('保存并应用', 'Save and apply')}
                </button>
              </div>
            </>
          )}
          {kind === 'theme' && !draft && (
            <>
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
                      {s.themeStars.includes(chosen)
                        ? cn('★ 已收藏', '★ Saved')
                        : cn('☆ 收藏主题', '☆ Favorite')}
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
            <div className="pref-grid">
              <nav ref={settingsNav} className="sliding">
                <i className="slide-mark" aria-hidden="true" />
                {headings.map((h, i) => (
                  <button key={h} className={tab === i ? 'chosen' : ''} onClick={() => changeTab(i)}>
                    {h}
                  </button>
                ))}
              </nav>
              <div className="pref-page" key={tab}>
                <h3>{headings[tab]}</h3>
                {tab === 0 && (
                  <>
                    {check('compact', cn('紧凑列表', 'Compact rows'))}
                    {check('coverBounce', cn('暂停时缩放封面', 'Animate cover on pause'))}
                    {check('coverTilt', cn('封面随指针倾斜', 'Tilt cover on hover'))}
                    {check('shadow', cn('窗口阴影', 'Window shadow'))}
                    {selectOne('corners', cn('界面圆角', 'Corner radius'), [
                      ['small', cn('小', 'Small')],
                      ['normal', cn('标准', 'Normal')],
                      ['large', cn('大', 'Large')]
                    ])}
                    {range('wheelStep', cn('滚轮步长（像素）', 'Wheel step (px)'), 40, 600, 10)}
                    {check('reduce', cn('减少动画', 'Reduce motion'))}
                    {range('blur', cn('背景模糊', 'Blur'), 0, 100)}
                    {range('shade', cn('背景遮罩', 'Shade'), 0, 95)}
                  </>
                )}
                {tab === 1 && (
                  <>
                    {selectOne('script', cn('歌词转换', 'Chinese lyrics'), [
                      ['original', cn('原文', 'Original')],
                      ['cn', cn('简体', 'Simplified')],
                      ['tw', cn('繁体', 'Traditional')]
                    ])}
                    {selectOne('lyricAlign', cn('歌词对齐', 'Lyric alignment'), alignment)}
                    {check('wordByWord', cn('逐字高亮', 'Word-by-word highlighting'))}
                    {check('simulateLyrics', cn('普通歌词模拟逐字', 'Simulate timing for line lyrics'))}
                    <label>
                      {cn('副歌词', 'Secondary lyrics')}
                      <select value={lyricSubtitle(p)} onChange={(e) => set(subtitlePrefs(e.target.value))}>
                        <option value="none">{cn('仅原文', 'Original only')}</option>
                        <option value="translation">{cn('翻译', 'Translation')}</option>
                        <option value="roman">
                          {cn('罗马音（缺失时自动注音）', 'Romanization (auto if missing)')}
                        </option>
                        <option value="traditional">{cn('繁体中文', 'Traditional Chinese')}</option>
                      </select>
                    </label>
                    {range('fontSize', cn('歌词字号', 'Font size'), 16, 52)}
                    {range('offset', cn('时间偏移（秒）', 'Offset (s)'), -10, 10, 0.1)}
                    {range(
                      'follow',
                      cn('恢复跟随（秒，0 为手动）', 'Follow delay (s), 0 for manual'),
                      0,
                      30
                    )}
                    <div className="desktop-options">
                      <DesktopLyricPreview p={p} en={en} image={theme.image} />
                      <div className="desk-actions-row">
                        <label>
                          {cn('显示桌面歌词', 'Show desktop lyrics')}
                          <input
                            type="checkbox"
                            checked={s.desktop}
                            onChange={() => send({ type: 'desktop' })}
                          />
                        </label>
                        <button
                          className="pill"
                          disabled={!s.desktop}
                          onClick={() => send({ type: 'recenter' })}
                        >
                          {cn('移回屏幕', 'Recenter')}
                        </button>
                      </div>
                      <div className="desk-layouts">
                        <DesktopChoices en={en} set={set} p={p} />
                      </div>
                      {range('deskSize', cn('桌面歌词字号', 'Desktop size'), 16, 70)}
                      {range('opacity', cn('桌面歌词透明度', 'Text opacity'), 15, 100)}
                      {p.deskBackground !== 'clear' &&
                        range('deskShade', cn('桌面歌词底衬', 'Backdrop opacity'), 10, 100)}
                      {check('desktopIndependent', cn('桌面歌词独立配色', 'Custom desktop lyric colors'))}
                      {p.desktopIndependent && (
                        <>
                          <label>
                            {cn('歌词文字', 'Lyric text')}
                            <input
                              type="color"
                              value={p.desktopText}
                              onChange={(e) => set({ desktopText: e.target.value })}
                            />
                          </label>
                          <label>
                            {cn('歌词高亮', 'Lyric highlight')}
                            <input
                              type="color"
                              value={p.desktopAccent}
                              onChange={(e) => set({ desktopAccent: e.target.value })}
                            />
                          </label>
                          {p.deskBackground === 'contrast' && (
                            <p>
                              {cn('高对比度模式会自动提亮文字。', 'High contrast mode brightens the text.')}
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
                  </>
                )}
                {tab === 2 && (
                  <>
                    {['theme', 'effects', 'style', 'spectrum'].map((k) => (
                      <button className="link" key={k} onClick={() => open(k)}>
                        {title[k]}
                        <ChevronRight />
                      </button>
                    ))}
                    <Background {...sharedParts} theme={theme} bins={bins} />
                  </>
                )}
                {tab === 3 && (
                  <>
                    {check('showSeekButtons', cn('显示快进和快退按钮', 'Show seek buttons'))}
                    {check('showSheetButton', cn('显示曲谱按钮', 'Show sheet music button'))}
                    {range('miniWidth', cn('迷你窗宽度', 'Mini player width'), 340, 640, 1)}
                    {check('miniLyric', cn('迷你窗显示歌词', 'Mini player lyrics'))}
                    {check('miniHide', cn('迷你窗贴边收起', 'Collapse mini player at screen edge'))}
                    {check('miniTop', cn('迷你窗口置顶', 'Mini player always on top'))}
                  </>
                )}
                {tab === 4 && (
                  <>
                    {selectOne('doubleClick', cn('双击歌曲时', 'Double-click a track'), [
                      ['source', cn('跟随来源列表', 'Follow source')],
                      ['replace', cn('替换队列', 'Replace queue')],
                      ['next', cn('插入下一首并播放', 'Insert next and play')],
                      ['append', cn('追加到队尾并播放', 'Append and play')]
                    ])}
                    {check('preload', cn('预加载下一首本地音乐', 'Preload next local track'))}
                    {check('autoResume', cn('启动时自动继续播放', 'Resume playback at startup'))}
                    {check('autoSwitch', cn('播放失败时匹配其他音源', 'Match another source on failure'))}
                    {check(
                      'downloadSwitch',
                      cn('下载地址不可用时匹配其他音源', 'Match other sources for unavailable downloads')
                    )}
                    {check(
                      'skipFailed',
                      cn('连续播放时跳过失败曲目', 'Skip unplayable tracks during continuous playback')
                    )}
                    {p.skipFailed && range('skipLimit', cn('连续跳过上限', 'Maximum skips'), 1, 20)}
                    {check('spectrum', cn('显示频谱', 'Spectrum'))}
                    {range('fade', cn('曲首曲尾淡化 ms', 'Fade duration ms'), 0, 5000, 100)}
                    {range('seekStep', cn('快进步长（秒）', 'Seek step (s)'), 1, 60)}
                    {range('connectionRetries', cn('网络重试', 'Network retries'), 0, 5)}

                    {check('savePosition', cn('记住播放进度', 'Remember position'))}

                    {selectOne('videoMode', cn('视频结束时', 'On video end'), [
                      ['stop', cn('停止', 'Stop')],
                      ['repeat', cn('单条循环', 'Repeat')],
                      ['next', cn('连续观看', 'Next video')]
                    ])}
                    {check('separateVideoVolume', cn('视频独立音量', 'Separate video volume'))}
                    {check('videoOnly', cn('视频播放页隐藏专辑信息', 'Hide video details during playback'))}
                    {range('videoSeek', cn('视频快进步长（秒）', 'Video seek (s)'), 1, 60)}
                    {range(
                      'videoHideMs',
                      cn('隐藏视频控件（毫秒，0 为常显）', 'Hide video controls (ms), 0 to keep'),
                      0,
                      15000,
                      100
                    )}
                    {check('resumeVideo', cn('关闭视频后恢复原曲', 'Resume music after video'))}
                    {range('videoSpeed', cn('视频播放速度', 'Video speed'), 0.5, 2, 0.05)}
                    {range('subtitleOffset', cn('字幕偏移（秒）', 'Subtitle offset'), -30, 30, 0.1)}
                    {range('subtitleSize', cn('字幕字号', 'Subtitle size'), 12, 56)}

                    {quality('playQuality', cn('播放音质偏好', 'Playback quality'))}
                    <section className="lx-panel">
                      <h3>{cn('LX 自定义音源', 'LX custom source')}</h3>
                      {s.lxSource && (
                        <div className="lx-current">
                          <strong>
                            {s.lxSource.name} {s.lxSource.version}
                          </strong>
                          <span>
                            {s.lxSource.enabled ? cn('已启用', 'Enabled') : cn('已停用', 'Disabled')} ·{' '}
                            {s.lxSource.providers.join(' / ')}
                          </span>
                        </div>
                      )}
                      <p>
                        {cn(
                          '只导入可信的 .js 脚本。脚本可访问公网 HTTPS 服务，并收到匹配的在线歌曲信息。解析失败时自动使用内置音源。',
                          'Only import trusted .js files. Scripts can contact public HTTPS services and receive matching online track details. Built-in sources handle failures.'
                        )}
                      </p>
                      <div className="source-buttons">
                        <button className="pill" onClick={() => send({ type: 'lxImport' })}>
                          {s.lxSource ? cn('替换脚本', 'Replace script') : cn('导入脚本', 'Import script')}
                        </button>
                        {s.lxSource && (
                          <>
                            <button className="pill" onClick={() => send({ type: 'lxToggle' })}>
                              {s.lxSource.enabled ? cn('停用', 'Disable') : cn('启用', 'Enable')}
                            </button>
                            <button className="pill" onClick={() => send({ type: 'lxRemove' })}>
                              {cn('移除', 'Remove')}
                            </button>
                          </>
                        )}
                      </div>
                    </section>
                    {check('preferLossless', cn('播放时优先无损', 'Prefer lossless playback'))}

                    {quality('mvQuality', cn('MV 播放画质上限', 'MV resolution limit'))}
                  </>
                )}
                {tab === 5 && (
                  <>
                    {check('autoRate', cn('自动选择采样率（重启生效）', 'Automatic sample rate (restart)'))}
                    {!p.autoRate && (
                      <label>
                        {cn('处理采样率', 'Processing rate')}
                        <select value={p.rate} onChange={(e) => set({ rate: +e.target.value })}>
                          {[44100, 48000, 88200, 96000, 192000].map((n) => (
                            <option key={n} value={n}>
                              {n} Hz
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    {selectOne('output', cn('输出模式', 'Output mode'), [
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
                            ? [[p.nativeDevice, cn('已选设备暂不可用', 'Selected endpoint unavailable')]]
                            : [])
                        ])}
                        {range('resampleQuality', cn('重采样质量', 'Resampling quality'), 0, 10)}
                        {check('lowLatency', cn('低延迟', 'Low latency'))}
                        {selectOne('depth', cn('请求格式', 'Requested format'), [
                          ['auto', cn('自动协商', 'Negotiate')],
                          ...['S16LE', 'S24LE', 'S24_32LE', 'S32LE', 'F32LE'].map((x) => [x, x])
                        ])}
                        <p>
                          {cn('协商失败时回退到系统共享输出。', 'Falls back to shared playback on error.')}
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
                )}
                {tab === 6 && (
                  <>
                    {range('historyLimit', cn('播放历史上限', 'History limit'), 1, 10000)}

                    {check('recursive', cn('扫描子文件夹', 'Scan subfolders'))}
                    {range('minimum', cn('最短时长（秒）', 'Minimum seconds'), 0, 600)}

                    <div className="row wrap">
                      <button className="pill" onClick={() => send({ type: 'legacyFolder' })}>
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
                        {cn('回滚导入', 'Rollback')}
                      </button>
                    </div>
                  </>
                )}
                {tab === 7 && (
                  <>
                    {range('concurrency', cn('最大并发数', 'Concurrent downloads'), 1, 6)}
                    {selectOne('duplicate', cn('同名文件', 'Conflicts'), [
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
                            if (e.target.value.includes('{title}')) set({ downloadPattern: e.target.value })
                            else e.target.value = p.downloadPattern
                          }}
                        />
                      </label>
                    )}
                    <div className="download-folders">
                      <div className="row">
                        <button className="pill" onClick={() => send({ type: 'chooseFolder' })}>
                          {cn('选择下载位置', 'Choose download folder')}
                        </button>
                        <button className="folder-path" onClick={() => send({ type: 'downloadFolder' })}>
                          {cn('音频和歌词', 'Audio and lyrics')} · {s.downloadDestination || '…'}
                        </button>
                      </div>
                      <div className="row">
                        <button className="pill" onClick={() => send({ type: 'chooseVideoFolder' })}>
                          {cn('选择 MV 下载位置', 'Choose MV folder')}
                        </button>
                        <button className="folder-path" onClick={() => send({ type: 'videoFolder' })}>
                          MV · {s.videoDestination || cn('跟随音频目录', 'Same as audio')}
                        </button>
                        {s.videoDestination && (
                          <button className="pill" onClick={() => send({ type: 'defaultVideoFolder' })}>
                            {cn('跟随音频目录', 'Use audio folder')}
                          </button>
                        )}
                      </div>
                    </div>

                    {quality('downloadQuality', cn('下载音质偏好', 'Download quality'))}

                    {quality('mvDownloadQuality', cn('MV 下载画质上限', 'MV download limit'))}
                    {check('downloadLyrics', cn('随歌曲下载歌词', 'Download lyrics'))}
                    {check(
                      'verbatimTimeline',
                      cn('下载歌词时保留逐字时间轴（LML）', 'Keep word timing in downloads (LML)')
                    )}
                  </>
                )}
                {tab === 8 && (
                  <>
                    {selectOne('startup', cn('启动界面', 'Start in'), [
                      ['restore', cn('上次界面', 'Previous window')],
                      ['main', cn('主窗口', 'Main window')],
                      ['mini', cn('迷你模式', 'Mini player')],
                      ['tray', cn('系统托盘', 'System tray')]
                    ])}
                    {check('rememberWindow', cn('记住主窗口位置和大小', 'Remember window bounds'))}
                    {check('rememberSort', cn('记住列表排序', 'Remember sorting'))}
                    {selectOne('volumeMode', cn('启动音量', 'Startup volume'), [
                      ['last', cn('沿用上次', 'Last volume')],
                      ['fixed', cn('固定', 'Fixed')],
                      ['muted', cn('静音', 'Muted')]
                    ])}
                    {p.volumeMode === 'fixed' &&
                      range('fixedVolume', cn('固定音量', 'Fixed volume'), 0, 1, 0.01)}
                    {selectOne('language', '界面语言 / Language', [
                      ['zh', '简体中文'],
                      ['en', 'English']
                    ])}

                    {selectOne('close', cn('关闭主窗口', 'On close'), [
                      ['ask', cn('询问', 'Ask')],
                      ['hide', cn('隐藏到托盘', 'Hide')],
                      ['exit', cn('退出', 'Quit')]
                    ])}
                    <button className="pill" onClick={() => changeTab(12)}>
                      {cn('关于与更新', 'About and updates')}
                    </button>
                  </>
                )}
                {tab === 9 && (
                  <>
                    {selectOne('defaultSource', cn('默认搜索来源', 'Default search source'), [
                      ['ALL', cn('全部', 'All')],
                      ...Object.entries(channels)
                    ])}
                    {check('rememberSources', cn('记住各分类上次音源', 'Remember source per section'))}
                    {check('hotSearch', cn('显示热搜', 'Trending searches'))}
                    {check('suggest', cn('显示搜索建议', 'Search suggestions'))}

                    {range('searchLimit', cn('搜索历史上限', 'Search limit'), 1, 500)}
                  </>
                )}
                {tab === 10 && (
                  <>
                    {range(
                      'mediaTimeout',
                      cn('媒体连接超时（秒）', 'Media connection timeout (s)'),
                      3,
                      120
                    )}
                    <Network {...sharedParts} />
                  </>
                )}
                {tab === 11 && (
                  <>
                    <Details s={s} en={en} />
                    {t && (
                      <div className="row wrap">
                        {!t.video && (
                          <button className="pill" onClick={() => open('mv:' + t.id)}>
                            {cn('查找 MV', 'Find music videos')}
                          </button>
                        )}
                        {supportsSheets(t) && (
                          <button className="pill" onClick={() => open('sheets:' + t.id)}>
                            {cn('查看曲谱', 'Sheet music')}
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
                {tab === 12 && <About {...sharedParts} />}
                {tab === 13 && (
                  <>
                    {check('shortcutsOn', cn('启用应用内快捷键', 'Enable shortcuts'))}
                    <Shortcuts {...sharedParts} />
                  </>
                )}
              </div>
            </div>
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
              {cn('恢复默认', 'Reset')}
            </button>
            <button className="pill primary" onClick={close}>
              {cn('完成', 'Done')}
            </button>
          </div>
        )}
        {kind === 'settings' && (
          <div className="end">
            <button
              className="pill"
              onClick={() => {
                set(saved)
                for (const key of scenes) send({ type: 'picture', key, value: originalScenes[key] })
                close()
              }}
            >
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
              {cn('导入 LMT', 'Import LMT')}
            </button>
            <button
              className="pill"
              onClick={() => {
                send({ type: 'themeFolder' })
                close()
              }}
            >
              {cn('导入目录', 'Import folder')}
            </button>
            <button className="pill" onClick={() => send({ type: 'exportFolder' })}>
              {cn('导出目录', 'Export folder')}
            </button>
            <button className="pill" onClick={() => send({ type: 'exportTheme' })}>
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
              {cn('应用主题', 'Apply')}
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
