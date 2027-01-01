import { sourceIcon } from '../tracks/TrackBadges'
import { audioLevels, audioNames, choosePlaybackQuality, qualityMarks } from '../../../../shared/quality'
import { videoLimits } from '../../../../shared/sources'
import type { ReactNode } from 'react'
import { SettingExplanation } from './SettingExplanation'
import { privateMode } from '../../../../shared/playHistory'
import { active, type Prefs } from '../../../../shared/model'
import type { SettingsTab, SectionRequest } from './SettingsPanel'
import { SegmentSetting } from '../../ui/Controls'
import { Slider } from '../../ui/Inputs'

import type { Shared } from '../../lib/appContract'

export type SettingsNavigation = {
  linkTo: (page: SettingsTab, target?: SectionRequest) => void
  settingLink: (page: SettingsTab, pref: keyof Prefs, label: string) => ReactNode
}

// 搜索索引读取声明式行的标题和偏好键。生成行时不挂载页面，也不启动设备或网络请求。
export function settingControls({ s, en, send, set, open }: Shared) {
  const sharedParts = { s, en, send, set }
  const p = s.prefs
  const t = active(s)
  const privateSong = privateMode(s) || !!s.privateTrack
  const cn = (a: string, b: string) => (en ? b : a)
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
        <input type="checkbox" disabled={disabled} checked={!!p[k]} onChange={(e) => set({ [k]: e.target.checked })} />
      </label>
    )
  const shuffleStyles = check(
    'foliaRandom',
    cn('切歌时自动切换 Folia 样式', 'Switch Folia styles on track change')
  )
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
              set(
                k === 'playQuality'
                  ? choosePlaybackQuality(tier, p.preferLossless)
                  : { downloadQuality: tier }
              )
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

  return {
    s,
    en,
    set,
    send,
    open,
    sharedParts,
    cn,
    p,
    t,
    privateSong,
    explain,
    range,
    check,
    shuffleStyles,
    quality,
    segmented,
    selectOne
  }
}
export type SettingControls = ReturnType<typeof settingControls>
