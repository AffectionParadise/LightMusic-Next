import { ChevronDown } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import catalog from '../../../../shared/catalog.json'
import { directorDefaults, type TempoState } from '../../../../shared/foliaDirector'
import type { Shared } from '../../lib/appContract'
import { changeStageRow, cinemaDefaults, stageBackgrounds, stageModes, type CinemaOptions, type FoliaDisplay } from '../../../../shared/foliaPresentation'
import { FoliaDirectorControls, strategyNames } from './FoliaDirectorControls'
import type { Prefs, Track } from '../../../../shared/model'
import { SegmentSetting } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { ClearField, Slider } from '../../ui/Inputs'
import './foliaDisplay.css'
import { FoliaFaces } from './FoliaFaces'

type Props = { prefs: Prefs; en: boolean; set: (patch: Partial<Prefs>) => void }

type DirectorProps = Props & { song?: Track; tempo?: TempoState; send: Shared['send']; session: number }

export function FoliaPool({ prefs, en, set, song, tempo, send, session, expanded, embedded }:
  DirectorProps & { expanded: boolean; embedded?: boolean }) {
  const [panel, select] = useState<'pool' | 'strategy' | undefined>(expanded ? 'strategy' : undefined)
  const [filter, search] = useState('')
  const editing = panel === 'pool'
  const display = prefs.foliaDisplay
  const config = display.director ?? directorDefaults
  const pool = config.emptyPool ? [] : display.pool.length ? display.pool : stageModes
  const save = (pool: string[], all = false) => set({ foliaDisplay: {
    ...display, pool, director: { ...config, emptyPool: !all && !pool.length }
  } })
  const act = (action: 'draw'|'detect'|'apply') => send({ type: 'styleDirector', action, session })
  const label = en ? 'Filter effects' : '筛选动效'
  const query = filter.trim().toLowerCase()
  const effects = editing ? catalog.styles.filter(item => item.id !== 'normal' &&
    [item.zh, item.en, item.id].some(name => name.toLowerCase().includes(query))) : []
  return (
    <FoliaDirectorControls {...{ prefs, en, set, song, tempo, act }} open={panel === 'strategy'}
      expand={embedded ? undefined : open => select(open ? 'strategy' : undefined)} tools={
      <div className="row folia-pool-actions">
        <button type="button" className="pill" onClick={() => select(editing ? (embedded ? 'strategy' : undefined) : 'pool')} aria-expanded={editing}>
          {en ? 'Choose shuffle pool' : '选择随机范围'}
          <span className="pill-value folia-pool-count"><span>{pool.length}</span> / <span>{stageModes.length}</span></span>
        </button>
        <button type="button" className="pill" disabled={!pool.length || pool.length === 1 && prefs.style === pool[0]}
          onClick={() => act('draw')}>
          {en ? 'Shuffle now' : '本曲换一个'}
        </button>
        <button type="button" className="pill" disabled={!display.pool.length && !config.emptyPool} onClick={() => save([], true)}>
          {en ? 'Include all' : '全部参与'}
        </button>
      </div>
      }>
      <Reveal>{editing && (
        <div>
          <div className="row folia-pool-options">
            <button type="button" className="pill" onClick={() => save(stageModes.filter(id => !id.startsWith('mod:')))}>{en ? 'Built-ins only' : '仅内建'}</button>
            <button type="button" className="pill" onClick={() => save(stageModes.filter(id => id.startsWith('mod:')))}>{en ? 'Mods only' : '仅模组'}</button>
            <button type="button" className="pill" disabled={!pool.length} onClick={() => save([])}>{en ? 'Clear pool' : '清空范围'}</button>
            <span>{pool.length ? en ? 'All follows the installed catalogue' : '全部参与会自动包含新样式' :
              en ? 'Empty pool keeps the current style' : '范围为空，切歌保留当前样式'}</span>
          </div>
        <div className="folia-pool-filter">
          <ClearField aria-label={label} placeholder={label} clearLabel={en ? 'Clear filter' : '清空筛选'}
            value={filter} change={search} />
          <span role="status">{en ? 'Matches · ' : '匹配 · '}{effects.length}</span>
        </div>
        <div className="folia-pool" role="group" aria-label={en ? 'Shuffle pool' : '随机范围'}>
          {effects.map(({ id, zh, en: title }) => {
            const on = pool.includes(id)
            return <label key={id}>
              <input type="checkbox" checked={on}
                onChange={() => save(on ? pool.filter(key => key !== id) : [...pool, id])} />
              <span>{en ? title : zh}</span>
            </label>
          })}
        </div>
        </div>
      )}</Reveal>
    </FoliaDirectorControls>
  )
}

const sections = {
  strategy: ['切换策略与范围', 'Switching and shuffle pool', '切换策略 随机范围 随机池 本曲固定 校正 记忆 速度 BPM 导演 自动检测 在线音频 置信度门槛 分析时长 文件上限 切换样式 switching strategy shuffle pool pin memory tempo confidence threshold detect size limit'],
  backdrop: ['舞台背景', 'Stage background', '通用 使用封面背景 封面不透明度 几何背景 边缘暗角 隐现 莫奈 漫游 星空 模糊播放页标题栏背景 分享码舞台配色 common cover opacity geometric vignette latent monet nomand sora blur title bar colors'],
  cinema: ['影厅放映', 'Cinema', '3D 影厅座位 座位声场 影厅清晰度 影厅开灯 暂停后落幕 灯光 seat acoustics spatial quality house lights curtains on pause'],
  lyrics: ['歌词与和声', 'Lyrics and harmony', '主题关键词着色 主题歌词图标 显示和声 和声底色 theme word colors theme lyric icons backing vocal background show backing vocals'],
  fonts: ['舞台字体与字重', 'Stage fonts and weight', '主词字体 副轨字体 主词字形 副轨字形 主词字重 副轨字重 备用字体 font family subtitle faces lyric faces subtitle weight lyric weight fallback style'],
  subtitles: ['底部字幕', 'Bottom subtitles', '副轨偏好 字幕排版 当前句 译文 罗马音 音译 下一句 缺行时预告后续歌词 模糊预告歌词 字幕底色 字幕不透明度 字幕缩放 subtitle layout subtitle preference translation romanization next preview blur upcoming lyrics subtitle background subtitle opacity subtitle scale rows']
} as const

type GroupKey = keyof typeof sections

export function stageBackgroundOptions(en: boolean) {
  const names = en ? ['LightMusic', 'Common', 'Latent', 'Monet', 'Nomand', 'Sora'] : ['轻音', '通用', '隐现', '莫奈', '漫游', '星空']
  return stageBackgrounds.map((key, index) => [key, names[index]])
}

export function foliaDisplayEntries(en: boolean) {
  return Object.values(sections).map(([zh, english, aliases]) => ({
    label: en ? english : zh, pref: 'foliaDisplay', aliases: [zh, english, aliases].join(' ')
  }))
}

function StageGroup({ name, en, summary, children }: {
  name: GroupKey; en: boolean; summary: string; children: ReactNode
}) {
  const [open, expand] = useState(false)
  const id = useId()
  const title = sections[name][en ? 1 : 0]
  return (
    <div className="folia-group" data-group={name}>
      <button type="button" className="folia-group-heading"
        data-setting-label={title} aria-label={title} aria-describedby={id + '-summary'}
        aria-controls={id} aria-expanded={open} onClick={() => expand(!open)}>
        <span>{title}</span>
        <span id={id + '-summary'}>{summary}</span>
        <ChevronDown size={16} aria-hidden />
      </button>
      <div id={id}>
        <Reveal keepTriggerVisible>{open && <div className="folia-presentation-fields">{children}</div>}</Reveal>
      </div>
    </div>
  )
}

export function FoliaDisplayControls({ prefs, en, set, dark, song, tempo, send, session }: DirectorProps & { dark: boolean }) {
  const d = prefs.foliaDisplay
  const cinema = d.cinema ?? cinemaDefaults
  const patch = (delta: Partial<FoliaDisplay>) => set({ foliaDisplay: { ...d, ...delta } })
  const updateCinema = (change: Partial<CinemaOptions>) => patch({ cinema: { ...cinema, ...change } })
  const t = (zh: string, english: string) => en ? english : zh
  const off = t('关闭', 'Off')
  const backgrounds = stageBackgroundOptions(en)
  const seats = [['front', t('前排', 'Front')], ['middle', t('中排', 'Middle')], ['back', t('后排', 'Back')]]
  const qualities = [['low', t('标准', 'Standard')], ['medium', t('清晰', 'Clear')], ['high', t('精细', 'Fine')]]
  const nameOf = (items: string[][], key: string) => items.find(([id]) => id === key)?.[1] ?? key
  const strategy = d.director?.strategy ?? 'random'
  const poolCount = d.director?.emptyPool ? 0 : d.pool.length || stageModes.length
  const voices = [d.keywords && t('着色', 'Colors'), d.icons && t('图标', 'Icons'), d.harmony && t('和声', 'Vocals')]
  const blurHelp = useId()
  const fonts = d.fonts
  const fontSummary = !fonts ? t('跟随样式', 'Follow style') : fonts.subtitleFontInheritsLyrics === false
    ? t('主副轨独立', 'Separate faces') : t('副轨跟随主词', 'Linked faces')
  function toggle(key: keyof FoliaDisplay, label: string, describedBy?: string) {
    return <label><span>{label}</span>
      <input type="checkbox" checked={!!d[key]} aria-describedby={describedBy} onChange={() => patch({ [key]: !d[key] })} />
    </label>
  }
  function slider(key: 'opacity' | 'subtitleOpacity' | 'subtitleScale', label: string) {
    return <Slider label={label} min={key === 'subtitleScale' ? 50 : 0} max={key === 'subtitleScale' ? 200 : 100}
      value={Math.round(d[key] * 100)} step={1} change={v => patch({ [key]: v / 100 })} />
  }
  const rows = d.rows.split('+')
  const auto = ['auto', t('自动', 'Auto')]
  const extra = [['translation', t('译文', 'Translation')], ['romanization', t('罗马音', 'Romanization')]]
  const first = [['current', t('当前句', 'Current')], ...extra]
  const following = [['off', off], ['next', t('下一句', 'Next')], ...extra]
  const subtitleSummary = d.rows === 'auto' ? nameOf([auto, ...extra], d.content)
    : rows.map((row, i) => nameOf(i ? following : first, row)).join(' · ')
  const row = (index: number) => (
    <SegmentSetting title={t('副轨第 ' + (index + 1) + ' 行', 'Subtitle row ' + (index + 1))}
      value={rows[index] ?? 'off'} options={index ? following : first}
      disabled={value => index > 0 && value !== 'next' && value !== 'off' &&
        rows.some((other, i) => i !== index && other === value)}
      change={value => patch({ rows: changeStageRow(d.rows, index, value) })} />
  )
  return (
    <div className="folia-presentation folia-groups" data-pref="foliaDisplay"
      data-setting-label={t('Folia 舞台设置', 'Folia stage settings')}>
      <StageGroup name="strategy" en={en} summary={strategyNames(en)[strategy] + ' · ' + poolCount + ' / ' + stageModes.length}>
        <FoliaPool {...{ prefs, en, set, song, tempo, send, session }} expanded embedded />
      </StageGroup>
      <StageGroup name="backdrop" en={en} summary={nameOf(backgrounds, d.background)}>
        <p>{t('选择「轻音」后，共用背景的样式使用「背景 → Folia」的设置。独立场景保留自己的画面。',
          'Choose LightMusic to use Background → Folia for shared backgrounds. Self-contained scenes keep their artwork.')}</p>
        <SegmentSetting title={t('背景样式', 'Background style')} value={d.background}
          options={backgrounds} change={background => patch({ background })} />
        <Reveal>{d.background === 'common' && <>
          {toggle('coverColor', t('使用封面背景', 'Use cover background'))}
          <Reveal>{d.coverColor && slider('opacity', t('封面不透明度 (%)', 'Cover opacity (%)'))}</Reveal>
          {toggle('shapes', t('几何背景', 'Geometric shapes'))}
          {toggle('vignette', t('边缘暗角', 'Vignette'))}
        </>}</Reveal>
        {toggle('headerBlur', t('模糊播放页标题栏背景', 'Blur the player title bar'), blurHelp)}
        <p id={blurHelp}>{t('仅模糊标题栏下方的画面。普通歌词和 Folia 播放页共用此设置。',
          'Blur only the area behind the title bar. This applies to both normal lyrics and Folia in the player.')}</p>
        <Reveal>{d.pair && <button className="pill" type="button" onClick={() => {
          const next = { ...d }
          delete next.pair
          set({ foliaDisplay: next })
        }}>{t('移除分享码舞台配色', 'Remove imported stage colors')} · {d.pair[dark ? 'dark' : 'light'].name}</button>}</Reveal>
      </StageGroup>
      <StageGroup name="cinema" en={en} summary={cinema.enabled ? nameOf(seats, cinema.seat) + ' · ' + nameOf(qualities, cinema.quality) : off}>
        <p>{t('在播放页拖动可转头，双击回正。显卡不可用时恢复平面舞台。',
          'Drag on the player to look around. Double-click to reset. The flat stage is used if graphics are unavailable.')}</p>
        <label><span>{t('影厅放映', 'Cinema')}</span>
          <input type="checkbox" checked={cinema.enabled} onChange={() => updateCinema({enabled: !cinema.enabled})} />
        </label>
        <Reveal>{cinema.enabled && <>
          <SegmentSetting title={t('影厅座位', 'Seat')} value={cinema.seat} options={seats}
            change={seat => updateCinema({ seat: seat as CinemaOptions['seat'] })} />
          <SegmentSetting title={t('影厅清晰度', 'Cinema quality')} value={cinema.quality} options={qualities}
            change={quality => updateCinema({ quality: quality as CinemaOptions['quality'] })} />
          <label><span>{t('影厅开灯', 'House lights')}</span>
            <input type="checkbox" checked={cinema.houseLights} onChange={() => updateCinema({houseLights: !cinema.houseLights})} />
          </label>
          <label><span>{t('暂停后落幕', 'Curtains on pause')}</span>
            <input type="checkbox" checked={cinema.curtainsOnPause} onChange={() => updateCinema({curtainsOnPause: !cinema.curtainsOnPause})} />
          </label>
          <label><span>{t('座位声场', 'Seat acoustics')}</span>
            <input type="checkbox" checked={cinema.spatial} onChange={() => updateCinema({spatial: !cinema.spatial})} />
          </label>
          <p role="status">{!prefs.effectsOn || prefs.mono
            ? t('座位声场需要开启音效并关闭单声道。', 'Enable effects and turn off mono to use seat acoustics.')
            : t('根据座位与影厅材质加入早期反射。退出影厅后恢复原声场。',
              'Adds early reflections based on your seat and the room. Leaving the cinema restores your previous sound.')}</p>
        </>}</Reveal>
      </StageGroup>
      <StageGroup name="lyrics" en={en} summary={voices.filter(Boolean).join(' · ') || off}>
        <p>{t('关键词和图标来自歌曲主题。和声仅在歌词含有独立和声轨时显示。',
          'Colors and icons come from the song theme. Backing vocals require a separate vocal part in the lyrics.')}</p>
        {toggle('keywords', t('主题关键词着色', 'Theme word colors'))}
        {toggle('icons', t('主题歌词图标', 'Theme lyric icons'))}
        {toggle('harmony', t('显示和声', 'Show backing vocals'))}
        <Reveal>{d.harmony && toggle('harmonyShade', t('和声底色', 'Backing vocal background'))}</Reveal>
      </StageGroup>
      <StageGroup name="fonts" en={en} summary={fontSummary}>
        <FoliaFaces fonts={fonts ?? {}} en={en} save={value => {
          const next = { ...d }
          if (Object.keys(value).length) next.fonts = value
          else delete next.fonts
          set({ foliaDisplay: next })
        }} />
      </StageGroup>
      <StageGroup name="subtitles" en={en} summary={d.subtitles ? subtitleSummary : off}>
        {toggle('subtitles', t('显示底部字幕', 'Bottom subtitles'))}
        <Reveal>{d.subtitles && <>
          <SegmentSetting title={t('字幕排版', 'Subtitle layout')} value={d.rows === 'auto' ? 'auto' : 'manual'}
            options={[auto, ['manual', t('自定义', 'Custom')]]}
            change={mode => patch({ rows: mode === 'manual' ? 'current' : 'auto' })} />
          <Reveal>{d.rows === 'auto' && <>
            <SegmentSetting title={t('副轨偏好', 'Subtitle preference')} value={d.content}
              options={[auto, ...extra]} change={content => patch({ content })} />
            <p>{t('自动时沿用歌词页的假名、罗马音和翻译设置。', 'Auto follows the kana, romanization and translation settings on the lyrics page.')}</p>
          </>}</Reveal>
          <Reveal>{d.rows !== 'auto' && <>
            <p>{t('按顺序添加至多三行。连续选择「下一句」可依次显示后两句。',
              'Choose up to three rows. Select Next twice to show the next two lines in order.')}</p>
            {row(0)}
            {row(1)}
            <Reveal>{rows.length >= 2 && row(2)}</Reveal>
          </>}</Reveal>
          {toggle('upcoming', t('缺行时预告后续歌词', 'Preview upcoming lyrics for missing rows'))}
          <Reveal>{(d.upcoming || rows.includes('next')) && toggle('blur', t('模糊预告歌词', 'Blur upcoming lyrics'))}</Reveal>
          {toggle('shade', t('字幕底色', 'Subtitle background'))}
          {slider('subtitleOpacity', t('字幕不透明度 (%)', 'Subtitle opacity (%)'))}
          {slider('subtitleScale', t('字幕缩放 (%)', 'Subtitle scale (%)'))}
        </>}</Reveal>
      </StageGroup>
    </div>
  )
}
