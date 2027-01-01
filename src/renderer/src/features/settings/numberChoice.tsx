import { SettingRow } from './SettingExplanation'
import type { Prefs } from '../../../../shared/model'

type NumberKey = { [K in keyof Prefs]-?: Prefs[K] extends number ? K : never }[keyof Prefs]

// 下拉框以字符串回报，按原选项取回数值，避免把秒数或毫秒数作为字符串写回。
export function numberChoice<T extends number>(
  en: boolean, pref: NumberKey, title: string, value: T,
  choices: readonly T[], label: (value: T) => string, change: (value: T) => void, disabled = false
) {
  return <SettingRow pref={pref} title={title} en={en}>
    <select aria-label={title} value={value} disabled={disabled} onChange={event => {
      const next = choices.find(item => String(item) === event.target.value)
      if (next !== undefined) change(next)
    }}>
      {choices.map(item => <option key={item} value={item}>{label(item)}</option>)}
    </select>
  </SettingRow>
}
