import { ListViewport } from '../../ui/ListViewport'
import { useDisclosureViewport } from '../../ui/Disclosure'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import { Check as ActionCheck } from 'lucide-react'
import { Acoustics } from './Acoustics'
import { SoundScenes, StageStatus } from './SoundScenes'
import './listening.css'
import { useRef, useState, type RefObject } from 'react'
import { sound } from '../../../../shared/effects'
import { ddcDefaults } from '../../../../shared/ddc'
import type { Shared } from '../../lib/appContract'
import { Icon, type IconName } from '../../ui/Controls'
import { moveTabFocus } from '../../ui/PageTabs'
import { SlidingMark } from '../../ui/SlidingMark'
import { engine } from '../../audio/dsp'
import { SettingRow } from '../settings/SettingExplanation'
import { SectionTips } from '../settings/SectionTips'
import { helpTip } from '../settings/settingHelp'
import { ToneControls, speedControl } from '../settings/ToneControls'
import { Advanced, Channels } from './Effects'
import { studioSettings } from './presetSettings'
import { Equalizer } from './Equalizer'
import { ViperPanel } from './ViperPanel'
import './studio.css'

type Props = Pick<Shared, 's' | 'en' | 'set' | 'send'> & {
  dialog: RefObject<HTMLElement | null>
  bins: number[]
  close: () => void
}
export type StudioPage = 'scenes' | 'acoustics' | 'equalizer' | 'space' | 'dynamics' | 'viper' | 'saved'

export function SoundStudio({ dialog, bins, close, ...shared }: Props) {
  const { s, en, set } = shared
  const p = s.prefs
  const { reduce, overlays } = useMotion(p)
  const tr = (zh: string, english: string) => (en ? english : zh)
  const [page, select] = useState<StudioPage>('equalizer')
  const [spectrum, display] = useState(true)
  const [tuningSession, resetTuning] = useState(0)
  const [taps, write] = useState(p.taps.join(', '))
  const area = useRef<HTMLDivElement>(null)
  useDisclosureViewport(area, page)
  usePaneMotion(area, page, overlays)
  const tabs: [StudioPage, IconName, string][] = [
    ['scenes', 'soundScenes', tr('推荐音效', 'Scenes')],
    ['acoustics', 'acousticFit', tr('声学适配', 'Acoustics')],
    ['equalizer', p.parametric ? 'eqParametric' : 'eqGraphic', tr('均衡与音调', 'EQ & pitch')],
    ['space', 'spatial', tr('声场与空间', 'Space')],
    ['dynamics', 'dynamics', tr('动态与滤波', 'Dynamics & filters')],
    ['viper', 'viperFx', tr('ViPER 风格', 'ViPER style')],
    ['saved', 'fxPreset', tr('我的预设', 'My presets')]
  ]
  const go = (id: StudioPage) => {
    select(id)
    area.current?.scrollTo(0, 0)
  }
  const title = tr('音效', 'Effects')
  const reset = tr('恢复全部音效默认值', 'Reset all effects')
  const rate = engine.sampleRate
  return (
    <div
      className="backdrop effects"
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return
        // 弹窗归还焦点后避免背景再次夺取。
        e.preventDefault()
        close()
      }}
    >
      <section
        className="dialog studio"
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-bypass={!p.effectsOn}
      >
        <div className="studio-head">
          <span className="studio-logo">
            <Icon name="effects" />
          </span>
          <h2>{title}</h2>
          {!!rate && (
            <span className="studio-sample" data-tip={tr('音频处理采样率', 'Processing sample rate')}>
              {rate / 1000} kHz
            </span>
          )}
          <div className="effects-power">
            <SettingRow pref="effectsOn" en={en} title={tr('启用音效', 'Enable effects')}>
              <input
                type="checkbox"
                checked={p.effectsOn}
                onChange={() => set({ effectsOn: !p.effectsOn })}
              />
            </SettingRow>
          </div>
          <button
            type="button"
            className="btn studio-close"
            aria-label={tr('关闭', 'Close')}
            onClick={close}
          >
            <Icon name="close" />
          </button>
        </div>
        <nav className="studio-tabs page-tabs" aria-label={tr('音效分组', 'Effects sections')} onKeyDown={moveTabFocus}>
          <SlidingMark />
          {tabs.map(([id, icon, label]) => (
            <button key={id} data-page={id} aria-pressed={page === id} onClick={() => go(id)}>
              <Icon name={icon} />
              {label}
              {id === 'saved' && !!s.presets.length && <small>{s.presets.length}</small>}
            </button>
          ))}
        </nav>
        <ListViewport en={en} className="body studio-body" ref={area}>
          <StageStatus en={en} enabled={p.effectsOn} />
          <SectionTips key={page} page={'fx-'+page} en={en} mode={p.tipsMode} touch={p.tipsTouch}/>
          {page === 'scenes' && <SoundScenes {...shared} />}
          {page === 'acoustics' && <Acoustics key={tuningSession} {...shared} />}
          {page === 'equalizer' && (
            <div className="studio-mix">
              <Equalizer
                p={p}
                en={en}
                set={set}
                saved={s.presets}
                spectrum={spectrum}
                display={display}
                bins={s.playing && !reduce && !p.powerSave ? bins : undefined}
              />
              <div className="studio-side">
                <ToneControls {...shared} />
                <Channels {...shared} />
              </div>
            </div>
          )}
          {page === 'viper' && <ViperPanel {...shared} />}
          <Advanced {...shared} page={page} taps={taps} write={write} loaded={() => go('equalizer')} />
        </ListViewport>
        <div className="studio-footer">
          <button
            className="studio-reset"
            aria-label={reset}
            {...helpTip('resetEffects', en)}
            onClick={() => {
              speedControl(shared).resetWith({ ...studioSettings(sound), ...ddcDefaults, deviceVoice: 'flat', earEnabled: false })
              resetTuning((session) => session + 1)
              write(sound.taps.join(', '))
            }}
          >
            <Icon name="resetEffects" size={15} />
            {tr('全部重置', 'Reset all')}
          </button>
          <span className="studio-status" role="status">
            {s.mePlayback
              ? tr('受保护音轨不支持本地音效', 'Protected audio bypasses effects')
              : !p.effectsOn
                ? tr('音效已关闭，速度仍生效', 'Bypassed · Speed stays active')
                : engine.state === 'failed' || engine.state === 'unavailable'
                  ? tr('仅基础音效可用', 'Basic effects only')
                  : tr('调整即时生效', 'Changes apply live')}
          </span>
          {page !== 'saved' && (
            <button className="studio-save" onClick={() => go('saved')}>
              <Icon name="presetSave" size={16} />
              {tr('存为预设', 'Save preset')}
            </button>
          )}
          <button className="studio-done" onClick={close}><ActionCheck size={15} aria-hidden="true" className="action-symbol" />
            {tr('完成', 'Done')}
          </button>
        </div>
      </section>
    </div>
  )
}
