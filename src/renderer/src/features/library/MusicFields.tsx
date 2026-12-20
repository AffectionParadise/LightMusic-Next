import { useId, useState } from 'react'
import { CircleAlert } from 'lucide-react'
import { SpinnerField } from '../../ui/Inputs'

const pairs = [
  ['yearFrom', 'yearTo'],
  ['min', 'max'],
  ['minBpm', 'maxBpm']
] as const
function numericIssue(input: HTMLInputElement, en: boolean) {
  const v = input.validity
  if (v.badInput || v.stepMismatch) return en ? 'Enter a whole number.' : '请输入整数'
  if (v.rangeUnderflow || v.rangeOverflow)
    return en
      ? 'Enter a value from ' + input.min + ' to ' + input.max + '.'
      : '请输入 ' + input.min + ' 到 ' + input.max + ' 之间的整数'
  return ''
}
type Issues = Record<string, string>

// The browser still parses numeric input. Keep the same bounds on both submit
// paths, including controls inside a collapsed set of filters.
export function useMusicValidation(en: boolean) {
  const [issues, setIssues] = useState<Issues>({})
  function clear(key?: string) {
    if (!key) {
      setIssues({})
      return
    }
    const pair = pairs.find(([a, b]) => a === key || b === key)
    setIssues((prev) => {
      if (!prev[key] && (!pair || !prev[pair[1]])) return prev
      const next = { ...prev }
      delete next[key]
      if (pair) delete next[pair[1]]
      return next
    })
  }
  function check(form: HTMLFormElement, extra: Issues = {}) {
    const found = { ...extra }
    const inputs = [...form.querySelectorAll<HTMLInputElement>('input[name]:enabled')]
    for (const input of inputs) {
      if (input.type !== 'number') continue
      const issue = numericIssue(input, en)
      if (issue) found[input.name] = issue
    }
    for (const [min, max] of pairs) {
      const a = inputs.find((el) => el.name === min),
        b = inputs.find((el) => el.name === max)
      if (a && b && !found[min] && !found[max] && a.valueAsNumber > b.valueAsNumber)
        found[max] = en ? 'Enter ' + a.value + ' or more.' : '不能小于 ' + a.value
    }
    setIssues(found)
    const first = inputs.find((input) => found[input.name])
    if (!first) return true
    const details = first.closest('details')
    if (details) details.open = true
    requestAnimationFrame(() => {
      if (!first.isConnected || first.closest('[inert]')) return
      first.focus({ preventScroll: true })
      first.closest('.music-field')?.scrollIntoView({ block: 'nearest' })
    })
    return false
  }
  return { issues, clear, check }
}
export type MusicValidation = ReturnType<typeof useMusicValidation>

export function FieldMessage({ id, text }: { id: string; text?: string }) {
  return text ? (
    <span className="music-error" role="alert" id={id}>
      <CircleAlert aria-hidden="true" size={15} />
      {text}
    </span>
  ) : null
}
export function MusicNumber({
  name,
  label,
  value,
  change,
  limit = 999999,
  en,
  validation
}: {
  name: string
  label: string
  value: string | number
  change: (v: string) => void
  limit?: number
  en: boolean
  validation: MusicValidation
}) {
  const id = useId()
  const issue = validation.issues[name]
  return (
    <div className="music-field">
      <label htmlFor={id}>{label}</label>
      <SpinnerField
        id={id}
        label={label}
        name={name}
        min={0}
        max={limit}
        aria-invalid={issue ? true : undefined}
        aria-describedby={issue ? id + '-error' : undefined}
        placeholder={en ? 'Any' : '不限'}
        value={typeof value === 'number' && !value ? '' : String(value)}
        change={(v) => {
          validation.clear(name)
          change(v)
        }}
      />
      <FieldMessage id={id + '-error'} text={issue} />
    </div>
  )
}
