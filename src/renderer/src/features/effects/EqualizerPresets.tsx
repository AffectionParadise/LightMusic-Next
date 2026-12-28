import { SettingExplanation } from '../settings/SettingExplanation'
import { eqPresets, graphicPreset } from '../../../../shared/eqPresets'
import { MenuButton } from '../../ui/Popups'
import { Fragment } from 'react'
import { type Prefs } from '../../../../shared/model'
import type { Shared } from '../../lib/appContract'
import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'

export type EqualizerProps = { p: Prefs; en: boolean; set: Shared['set']; saved: Shared['s']['presets'] }

export function PresetCurve({ gains, centers }: { gains: readonly number[]; centers?: readonly number[] }) {
  const points = gains
    .map((gain, i) => ({
      x: 1 + 44 * (centers ? Math.log10(centers[i] / 20) / 3 : i / (gains.length - 1)),
      y: 11 - Math.max(-10, Math.min(10, gain * 1.65))
    }))
    .sort((a, b) => a.x - b.x)
    .map(({ x, y }) => x + ',' + y)
    .join(' ')
  return (
    <svg className="preset-curve" viewBox="0 0 46 22" aria-hidden="true">
      <path d="M1 11H45" stroke="currentColor" opacity=".24" />
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function PresetBar({ p, en, set, saved }: EqualizerProps) {
  const label = en ? 'Equalizer presets' : '均衡器预设'
  const index = p.parametric ? -1 : graphicPreset(p.eq)
  const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i])
  const match =
    index < 0
      ? saved.find(
          ({ values: v }) =>
            p.parametric === v.parametric &&
            (p.parametric
              ? same(p.peaks, v.peaks) && same(p.centers, v.centers) && same(p.widths, v.widths)
              : same(p.eq, v.eq))
        )
      : undefined
  const locale = en ? 'en' : 'zh'
  const name = eqPresets[index]?.[locale] ?? match?.name ?? (en ? 'Custom' : '自定义')
  const load = (i: number) => set({ parametric: false, eq: [...eqPresets[i].gains] })
  const n = eqPresets.length
  const list = (
    <>
      {eqPresets.map((item, i) => (
        <Fragment key={item.id}>
          {(i === 0 || i === 16) && (
            <div className="menu-heading">
              {i === 0 ? (en ? 'Music styles' : '音乐风格') : en ? 'Listening needs' : '听感调节'}
            </div>
          )}
          <button type="button" role="menuitemradio" aria-checked={index === i} onClick={() => load(i)}>
            <PresetCurve gains={item.gains} />
            <span>{item[locale]}</span>
            {index === i && <Check size={16} />}
          </button>
        </Fragment>
      ))}
      {!!saved.length && <div className="menu-heading">{en ? 'Saved equalizers' : '已保存的均衡器'}</div>}
      {saved.map((item) => {
        const { parametric, eq, peaks, centers, widths } = item.values
        return (
          <button
            key={item.name}
            type="button"
            role="menuitemradio"
            aria-checked={item === match}
            onClick={() => set(parametric ? { parametric, peaks, centers, widths } : { parametric, eq })}
          >
            <PresetCurve gains={parametric ? peaks : eq} centers={parametric ? centers : undefined} />
            <span>{item.name}</span>
            {item === match && <Check size={16} />}
          </button>
        )
      })}
    </>
  )
  return (
    <SettingExplanation
      pref="eqPreset"
      title={label}
      en={en}
      action={
        <div className="preset-picker">
          <button
            aria-label={en ? 'Previous preset' : '上一个预设'}
            onClick={() => load(index < 0 ? n - 1 : (index + n - 1) % n)}
          >
            <ChevronLeft size={16} />
          </button>
          <MenuButton title={label} cls="current-eq" menuClass="preset-menu" content={list}>
            <PresetCurve
              gains={p.parametric ? p.peaks : p.eq}
              centers={p.parametric ? p.centers : undefined}
            />
            <span>{name}</span>
            <ChevronDown size={15} />
          </MenuButton>
          <button aria-label={en ? 'Next preset' : '下一个预设'} onClick={() => load((index + 1) % n)}>
            <ChevronRight size={16} />
          </button>
        </div>
      }
    />
  )
}
