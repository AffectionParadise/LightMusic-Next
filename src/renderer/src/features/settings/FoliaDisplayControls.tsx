import { useState } from 'react'
import catalog from '../../../../shared/catalog.json'
import { directorDefaults, type TempoState } from '../../../../shared/foliaDirector'
import type { Shared } from '../../App'
import { cinemaDefaults, stageModes, type CinemaOptions, type FoliaDisplay } from '../../../../shared/foliaPresentation'
import { FoliaDirectorControls } from './FoliaDirectorControls'
import type { Prefs, Track } from '../../../../shared/model'
import { SegmentSetting } from '../../ui/Controls'
import { DisclosureLabel, Reveal } from '../../ui/Disclosure'
import { Slider } from '../../ui/Inputs'
import './foliaDisplay.css'
import { FoliaFaces } from './FoliaFaces'

type Props = { prefs: Prefs; en: boolean; set: (patch: Partial<Prefs>) => void }

export function FoliaPool({ prefs, en, set, song, tempo, send, session, expanded }: Props & {
  song?: Track; tempo?: TempoState; send: Shared['send']; session: number; expanded: boolean
}) {
  const [panel, select] = useState<'pool' | 'strategy' | undefined>(expanded ? 'strategy' : undefined)
  const editing = panel === 'pool'
  const display = prefs.foliaDisplay
  const config = display.director ?? directorDefaults
  const pool = config.emptyPool ? [] : display.pool.length ? display.pool : stageModes
  const save = (pool: string[], all = false) => set({ foliaDisplay: {
    ...display, pool, director: { ...config, emptyPool: !all && !pool.length }
  } })
  const act = (action: 'draw'|'detect'|'apply') => send({ type: 'styleDirector', action, session })
  return (
    <FoliaDirectorControls {...{ prefs, en, set, song, tempo, act }} open={panel === 'strategy'}
      expand={open => select(open ? 'strategy' : undefined)} tools={
      <div className="row folia-pool-actions">
        <button type="button" className="pill" onClick={() => select(editing ? undefined : 'pool')} aria-expanded={editing}>
          <DisclosureLabel expanded={editing} more={en ? 'Choose shuffle pool' : '选择随机范围'} less={en ? 'Done' : '完成选择'} />
          <span className="folia-pool-count">{pool.length} / {stageModes.length}</span>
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
        <div className="folia-pool" role="group" aria-label={en ? 'Shuffle pool' : '随机范围'}>
          {catalog.styles.filter(item => item.id !== 'normal').map(({ id, zh, en: title }) => {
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

export function FoliaDisplayControls({ prefs, en, set }: Props) {
  const [open, expand] = useState(false)
  const d = prefs.foliaDisplay
  const cinema = d.cinema ?? cinemaDefaults
  const updateCinema = (change: Partial<CinemaOptions>) => patch({ cinema:{ ...cinema, ...change } })
  const patch = (delta: Partial<FoliaDisplay>) => set({ foliaDisplay: { ...d, ...delta } })
  const t = (zh: string, english: string) => en ? english : zh
  function toggle(key: keyof FoliaDisplay, label: string) {
    return <label><span>{label}</span>
      <input type="checkbox" checked={!!d[key]} onChange={() => patch({ [key]: !d[key] })} />
    </label>
  }
  function slider(key: 'opacity' | 'subtitleOpacity' | 'subtitleScale', label: string) {
    return <label><span>{label}</span>
      <Slider label={label} min={key === 'subtitleScale' ? 50 : 0} max={key === 'subtitleScale' ? 200 : 100}
        value={Math.round(d[key] * 100)} step={1} change={v => patch({ [key]: v / 100 })} />
    </label>
  }
  const rows = d.rows.split('+')
  const auto = ['auto', t('自动', 'Auto')]
  const extra = [['translation', t('译文', 'Translation')], ['romanization', t('音译', 'Romanization')]]
  const row = (index: number) => (
    <SegmentSetting title={t('副轨第 ' + (index + 1) + ' 行', 'Subtitle row ' + (index + 1))}
      value={rows[index] ?? 'off'}
      options={index ? [['off', t('关闭', 'Off')], ['next', t('下一句', 'Next')], ...extra]
        : [auto, ['current', t('当前句', 'Current')], ...extra]}
      change={value => {
        const next = rows.slice()
        if (value === 'off') next.splice(index)
        else next[index] = value
        patch({ rows: value === 'auto' ? 'auto' : next.join('+') })
      }} />
  )
  return (
    <div className="folia-presentation">
      <button type="button" className="pill" aria-expanded={open} onClick={() => expand(!open)}>
        <DisclosureLabel expanded={open} more={t('背景、和声和副轨', 'Backgrounds, harmony and subtitles')}
          less={t('收起舞台选项', 'Collapse stage options')} />
      </button>
      <Reveal>{open && <div className="folia-presentation-fields">
        <SegmentSetting title={t('舞台背景', 'Stage background')} value={d.background}
          options={[[ 'host', t('轻音', 'LightMusic')], ['common', t('通用', 'Common')], ['latent', t('隐现', 'Latent')],
            ['monet', t('莫奈', 'Monet')], ['nomand', t('漫游', 'Nomand')], ['sora', t('星空', 'Sora')]]}
          change={background => patch({ background })} />
        <Reveal>{d.background === 'common' && <>
          {toggle('coverColor', t('使用封面背景', 'Use cover background'))}
          <Reveal>{d.coverColor && slider('opacity', t('封面不透明度 (%)', 'Cover opacity (%)'))}</Reveal>
          {toggle('shapes', t('几何背景', 'Geometric shapes'))}
          {toggle('vignette', t('边缘暗角', 'Vignette'))}
        </>}</Reveal>
        {toggle('headerBlur', t('模糊播放页标题栏背景','Blur the player title bar'))}
        <label><span>{t('影厅放映','Cinema')}</span>
          <input type="checkbox" checked={cinema.enabled} onChange={()=>updateCinema({enabled:!cinema.enabled})} />
        </label>
        <Reveal>{cinema.enabled && <>
          <small>{t('在主窗口播放页拖动可转头，双击回正。显卡不可用时恢复平面舞台。',
            'Drag on the player to look around. Double-click to reset. The flat stage is used if graphics are unavailable.')}</small>
          <SegmentSetting title={t('影厅座位','Seat')} value={cinema.seat}
            options={[[ 'front', t('前排','Front')],['middle',t('中排','Middle')],['back',t('后排','Back')]]}
            change={seat=>updateCinema({seat:seat as CinemaOptions['seat']})} />
          <SegmentSetting title={t('影厅清晰度','Cinema quality')} value={cinema.quality}
            options={[[ 'low', t('标准','Standard')],['medium',t('清晰','Clear')],['high',t('精细','Fine')]]}
            change={quality=>updateCinema({quality:quality as CinemaOptions['quality']})} />
          <label><span>{t('影厅开灯','House lights')}</span>
            <input type="checkbox" checked={cinema.houseLights} onChange={()=>updateCinema({houseLights:!cinema.houseLights})} />
          </label>
          <label><span>{t('暂停后落幕','Curtains on pause')}</span>
            <input type="checkbox" checked={cinema.curtainsOnPause} onChange={()=>updateCinema({curtainsOnPause:!cinema.curtainsOnPause})} />
          </label>
          <label><span>{t('座位声场','Seat acoustics')}</span>
            <input type="checkbox" checked={cinema.spatial} onChange={()=>updateCinema({spatial:!cinema.spatial})} />
          </label>
          <small>{t('在立体声和音效开启时，根据座位与影厅材质加入早期反射。退出影厅恢复原声场。',
            'With stereo and effects enabled, add early reflections based on seat and room materials. Leaving the cinema restores your previous sound.')}</small>
        </>}</Reveal>
        <Reveal>{d.pair && <button className="pill" type="button" onClick={()=>{
          const next = {...d}
          delete next.pair
          set({ foliaDisplay: next })
        }}>{t('移除分享码舞台配色','Remove imported stage colors')} · {d.pair[prefs.appearanceMode==='dark'?'dark':'light'].name}</button>}</Reveal>
        {toggle('keywords', t('主题关键词着色', 'Theme word colors'))}
        {toggle('icons', t('主题歌词图标', 'Theme lyric icons'))}
        <FoliaFaces fonts={d.fonts ?? {}} en={en} save={fonts => {
          const next = { ...d }
          if (Object.keys(fonts).length) next.fonts = fonts
          else delete next.fonts
          set({ foliaDisplay: next })
        }} />
        {toggle('harmony', t('显示和声', 'Show backing vocals'))}
        <Reveal>{d.harmony && toggle('harmonyShade', t('和声底色', 'Backing vocal background'))}</Reveal>
        {toggle('subtitles', t('显示底部字幕', 'Bottom subtitles'))}
        <Reveal>{d.subtitles && <>
          <SegmentSetting title={t('副轨偏好', 'Subtitle preference')} value={d.content}
            options={[auto, ...extra]} change={content => patch({ content })} />
          {row(0)}
          <Reveal>{d.rows !== 'auto' && row(1)}</Reveal>
          <Reveal>{rows.length >= 2 && row(2)}</Reveal>
          {toggle('upcoming', t('缺行时预告后续歌词', 'Preview upcoming lyrics for missing rows'))}
          {toggle('blur', t('模糊预告歌词', 'Blur upcoming lyrics'))}
          {toggle('shade', t('字幕底色', 'Subtitle background'))}
          {slider('subtitleOpacity', t('字幕不透明度 (%)', 'Subtitle opacity (%)'))}
          {slider('subtitleScale', t('字幕缩放 (%)', 'Subtitle scale (%)'))}
        </>}</Reveal>
      </div>}</Reveal>
    </div>
  )
}
