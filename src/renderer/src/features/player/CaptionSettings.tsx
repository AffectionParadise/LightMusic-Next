import { BusyIcon } from '../../ui/BusyIcon'
import { Reveal } from '../../ui/Disclosure'
import {
  FileText as ActionFileText,
  FilePlus2 as ActionFilePlus2,
  Captions as ActionCaptions,
  Eraser as ActionEraser
} from 'lucide-react'
import { active } from '../../../../shared/model'
import { captionEncodings } from '../../../../shared/lyricFiles'
import type { ToolCommand } from '../../../../shared/playbackTools'
import type { Shared } from '../../App'
import { Spinner } from '../../ui/Inputs'
import { ChoiceSetting, SettingExplanation, SettingRow } from '../settings/SettingExplanation'
import { helpTip } from '../settings/settingHelp'
import { ToolHeading } from './ToolHeading'

const fields = {
  offset: ['captionOffset', 0, -600, 600, 0.1],
  secondaryOffset: ['captionSecondaryOffset', 0, -600, 600, 0.1],
  scale: ['captionScale', 1, 0.5, 2, 0.0001],
  fps: ['captionFps', 25, 1, 120, 0.001],
  holdSeconds: ['captionDuration', 0, 0, 600, 0.05]
} as const

export function CaptionSettings({ s, en, send }: Pick<Shared, 's' | 'en' | 'send'>) {
  const t = active(s)!
  const tools = s.tools!
  const n = tools.notes
  const cn = (a: string, b: string) => (en ? b : a)
  const cmd = (action: ToolCommand['action'], value?: number, label?: string) =>
    send({ type: 'playbackTools', session: s.session, action, value, label })
  const tracks = (secondary: boolean) => {
    const key = secondary ? 'secondary' : 'primary'
    return (
      <SettingRow
        pref={secondary ? 'captionSecondary' : 'captionPrimary'}
        title={secondary ? cn('副字幕', 'Secondary') : cn('主字幕', 'Primary')}
        en={en}
      >
        <select
          className="caption-track"
          data-tip={tools.captionLabels[tools[key]]}
          value={tools[key]}
          onChange={(e) => cmd(key, +e.target.value)}
        >
          <option value={-1}>{cn('关闭', 'None')}</option>
          {tools.captionLabels.map((v, i) => (
            <option value={i} key={i}>
              {i + 1} · {v}
            </option>
          ))}
        </select>
      </SettingRow>
    )
  }

  function field(key: keyof typeof fields, title: string) {
    const [pref, initial, min, max, step] = fields[key]
    return (
      <SettingExplanation
        pref={pref}
        title={title}
        en={en}
        action={
          <Spinner
            label={title}
            min={min}
            max={max}
            step={step}
            value={n[key] ?? initial}
            change={(v) => cmd(key, v)}
          />
        }
      />
    )
  }
  return (
    <>
      <section className="tool-section">
        <ToolHeading pref="captionFiles" title={cn('字幕轨道', 'Caption tracks')} en={en} />
        <div className="media-actions">
          <button {...helpTip('loadPrimary', en)} onClick={() => send({ type: 'subtitle', id: t.id })}>
            <ActionFileText size={15} aria-hidden="true" className="action-symbol" />
            {cn('加载主字幕', 'Load primary')}
          </button>
          <button
            {...helpTip('loadSecondary', en)}
            onClick={() => send({ type: 'subtitle', id: t.id, name: 'secondary' })}
          >
            <ActionFilePlus2 size={15} aria-hidden="true" className="action-symbol" />
            {cn('添加副字幕', 'Add secondary')}
          </button>
          {!t.source && (
            <button
              {...helpTip('loadEmbedded', en)}
              onClick={() => send({ type: 'subtitle', id: t.id, name: 'embedded' })}
            >
              <ActionCaptions size={15} aria-hidden="true" className="action-symbol" />
              {cn('读取内嵌字幕', 'Read embedded tracks')}
            </button>
          )}
          <button {...helpTip('clearCaptions', en)} onClick={() => cmd('clearCaptions')}>
            <ActionEraser size={15} aria-hidden="true" className="action-symbol" />
            {cn('清除', 'Clear')}
          </button>
        </div>
        <Reveal>{tools.busy && <p role="status"><BusyIcon />{cn('正在解析…', 'Reading…')}</p>}</Reveal>
        <Reveal>{tools.issue && <p role="alert">{tools.issue}</p>}</Reveal>

        <div className="tool-grid">
          {tracks(false)}
          {tracks(true)}
        </div>
      </section>
      <section className="tool-section">
        <h3>{cn('时间与显示', 'Timing and display')}</h3>
        <div className="tool-grid">
          {field('offset', cn('共同偏移（秒）', 'Offset (s)'))}
          {field('secondaryOffset', cn('副字幕偏移（秒）', 'Secondary offset (s)'))}
          {field('scale', cn('字幕时间倍率', 'Clock ratio'))}
          <ChoiceSetting
            pref="captionSafeArea"
            title={cn('底部安全区', 'Bottom margin')}
            en={en}
            value={n.safeArea || 0}
            options={[0, 8, 15, 25, 40].map((v) => [v, v ? v + '%' : cn('自动', 'Auto')] as const)}
            change={(value) => cmd('safeArea', value)}
          />
          <SettingRow pref="highContrastCaptions" title={cn('高对比字幕', 'High contrast')} en={en}>
            <input
              type="checkbox"
              checked={s.prefs.highContrastCaptions}
              onChange={() => cmd('contrast')}
            />
          </SettingRow>
          <SettingRow pref="captionAss" title={cn('ASS 动态排版', 'Styled ASS')} en={en}>
            <input
              type="checkbox"
              checked={!n.plainAss && !s.prefs.highContrastCaptions}
              disabled={s.prefs.highContrastCaptions}
              onChange={() => cmd('plainAss')}
            />
          </SettingRow>
          <SettingRow pref="captionAnnounce" title={cn('读屏提示', 'Announce cues')} en={en}>
            <input type="checkbox" checked={!!n.announce} onChange={() => cmd('announce')} />
          </SettingRow>
        </div>
      </section>
      <section className="tool-section">
        <h3>{cn('下次导入时生效', 'Next import')}</h3>
        <div className="tool-grid">
          <SettingRow pref="captionEncoding" title={cn('导入编码', 'Encoding')} en={en}>
            <select value={n.encoding || 'auto'} onChange={(e) => cmd('encoding', 0, e.target.value)}>
              {captionEncodings.map((v) => (
                <option key={v} value={v}>
                  {v === 'auto' ? cn('自动', 'Auto') : v}
                </option>
              ))}
            </select>
          </SettingRow>
          {field('fps', cn('导入帧率', 'Import FPS'))}
          {field('holdSeconds', cn('固定时长（秒）', 'Duration (s)'))}
          <SettingRow pref="captionAnchor" title={cn('从终点倒推起点', 'Anchor to end')} en={en}>
            <input type="checkbox" checked={!!n.anchorEnd} onChange={() => cmd('anchorEnd')} />
          </SettingRow>
          <SettingRow
            pref="captionFrames"
            title={cn('PJS / 方括号按帧', 'PJS / brackets in frames')}
            en={en}
          >
            <input type="checkbox" checked={!!n.pjsFrames} onChange={() => cmd('pjsFrames')} />
          </SettingRow>
        </div>
      </section>
    </>
  )
}
