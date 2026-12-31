import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type RefObject,
  type InputHTMLAttributes
} from 'react'
import { snapValue } from '../../../core/componentMotion'
import { compositionKey } from '../../../shared/keys'
import { ExactValue } from './ExactValue'
import { numberDraftForm } from './ValidatedForm'
import { Icon, type IconName } from './Controls'
import { useRangeField } from './RangeField'
import { FieldClear } from './FieldClear'

export { FieldClear }
export { rangePosition } from './RangeField'
export { rangeStyle } from './rangeStyle'

type SliderProps = {
  signed?: boolean
  disabled?: boolean
  label: string
  value: number
  min: number
  max: number
  step?: number
  neutral?: number
  /** 单侧范围的默认值与填充起点不同时指定双击目标。 */
  resetValue?: number
  inputRef?: RefObject<HTMLInputElement | null>
  change: (n: number) => void
  vertical?: boolean
  /** 递增物理量对应从零开始的等距滑块位置。 */
  scale?: readonly number[]
  unit?: string
  active?: (on: boolean) => void
}
export function Slider({
  signed,
  disabled,
  label,
  min,
  max,
  value,
  step = 1,
  neutral,
  resetValue,
  inputRef,
  vertical,
  scale,
  change,
  unit = '',
  active
}: SliderProps) {
  const { field, displayed } = useRangeField({
    label, value, min, max, step, neutral, resetValue, inputRef, disabled, vertical, scale, unit, active, change
  })
  const setPhysicalValue = (amount: number) => {
    if (!scale) return change(amount)
    change(
      scale.reduce((best, x, i) => (Math.abs(x - amount) < Math.abs(scale[best] - amount) ? i : best), 0)
    )
  }
  const suffix = vertical ? '' : unit
  const readout = (
    <output onFocus={() => active?.(true)} onBlur={() => active?.(false)}>
      <ExactValue
        label={label}
        min={scale?.[0] ?? min}
        max={scale?.at(-1) ?? max}
        step={step}
        disabled={disabled}
        value={displayed}
        change={setPhysicalValue}
        unit={suffix}
        display={(vertical || signed) && displayed > 0 ? '+' + displayed + suffix : undefined}
      />
    </output>
  )
  return vertical ? (
    <>
      {readout}
      {field}
    </>
  ) : (
    <label className="slider-row">
      <span>{label}</span>
      {field}
      {readout}
    </label>
  )
}

type SpinnerProps = {
  label: string
  min: number
  max: number
  step?: number
  disabled?: boolean
}

// 仅使用已提交的设置，避免不完整的数值进入音频链。
export function Spinner({
  value,
  change,
  rejectInvalid = false,
  ...props
}: SpinnerProps & { value: number; change: (n: number) => void; rejectInvalid?: boolean }) {
  const [draft, edit] = useState<string>()
  function submit(n: number) {
    edit(undefined)
    if (n !== value) change(n)
  }
  return (
    <SpinnerField
      {...props}
      value={draft ?? String(value)}
      change={edit}
      onStep={submit}
      onBlur={(e) => {
        const { valueAsNumber: n, validity } = e.currentTarget
        if (!draft || !Number.isFinite(n) || (rejectInvalid && !validity.valid)) edit(undefined)
        else if (props.step === undefined) submit(snapValue(n, props.min, props.max, 1))
        else submit(Math.max(props.min, Math.min(props.max, n)))
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && draft !== undefined) {
          edit(undefined)
          e.stopPropagation()
          e.preventDefault()
        } else if (e.key === 'Enter') {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
    />
  )
}

// 表单在失焦前也需取得原始值，包括空字段。
export function SpinnerField({
  label,
  min,
  max,
  step = 1,
  value,
  change,
  onStep,
  onBlur,
  onKeyDown,
  disabled,
  ...props
}: SpinnerProps &
  Pick<
    InputHTMLAttributes<HTMLInputElement>,
    'id' | 'name' | 'required' | 'placeholder' | 'onBlur' | 'onKeyDown' | 'aria-invalid' | 'aria-describedby'
  > & {
    value: string
    change: (v: string) => void
    onStep?: (n: number) => void
  }) {
  const timer = useRef(0),
    input = useRef<HTMLInputElement>(null),
    current = useRef(+value)
  useLayoutEffect(() => {
    const field = input.current
    // 提示点和元数据表单中的具名字段须归实际表单所有。
    if (!field || field.form) return
    field.setAttribute('form', numberDraftForm)
    return () => field.removeAttribute('form')
  }, [])
  const applyStep = onStep ?? ((n: number) => change(String(n)))
  const latest = useRef(applyStep)
  latest.current = applyStep
  if (!timer.current) current.current = +value
  const stop = () => {
    clearTimeout(timer.current)
    timer.current = 0
  }
  useEffect(() => {
    window.addEventListener('blur', stop)
    return () => {
      stop()
      window.removeEventListener('blur', stop)
    }
  }, [])
  useEffect(() => {
    if (disabled) stop()
  }, [disabled])
  function nudge(delta: number) {
    // 导入时间戳和两点校准时保留小于步长的精度。
    const next = Number((current.current + delta * step).toFixed(8))
    current.current = Math.max(min, Math.min(max, step === 1 ? Math.round(next) : next))
    latest.current(current.current)
  }
  const arrow = (d: number) => (
    <button
      type="button"
      disabled={disabled}
      tabIndex={-1}
      aria-label={label + (d > 0 ? ' +' : ' −')}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return
        e.preventDefault()
        input.current?.focus({ preventScroll: true })
        e.currentTarget.setPointerCapture(e.pointerId)
        nudge(d)
        const repeat = () => {
          nudge(d)
          timer.current = window.setTimeout(repeat, 75)
        }
        timer.current = window.setTimeout(repeat, 380)
      }}
      onLostPointerCapture={stop}
      onPointerUp={stop}
      onPointerCancel={stop}
      onClick={(e) => {
        if (!e.detail) nudge(d)
      }}
    >
      <Icon name="down" cls={d > 0 ? 'spin-up' : ''} />
    </button>
  )
  return (
    <span className="lm-spinner">
      <input
        {...props}
        ref={input}
        aria-label={label}
        type="number"
        disabled={disabled}
        min={min}
        max={max}
        step={step === 1 ? 1 : 'any'}
        value={value}
        onChange={(e) => change(e.target.value)}
        onBlur={(e) => {
          stop()
          onBlur?.(e)
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(e.key)) {
            e.preventDefault()
            e.stopPropagation()
            nudge((e.key.endsWith('Up') ? 1 : -1) * (e.key.startsWith('Page') ? 10 : 1))
          } else onKeyDown?.(e)
        }}
      />
      <span>
        {arrow(1)}
        {arrow(-1)}
      </span>
    </span>
  )
}

// 按本地 HH:mm 格式保存时刻，未选择的部分保持为空，即使另一部分为 00。
export function TimeField({
  en,
  label,
  value,
  change
}: {
  en: boolean
  label: string
  value: string
  change: (value: string) => void
}) {
  const [hour, minute = ''] = value.split(':')
  function part(name: string, count: number, selected: string, set: (v: string) => void) {
    return (
      <select aria-label={name} value={selected} onChange={(e) => set(e.currentTarget.value)}>
        {!selected && (
          <option value="" disabled>
            --
          </option>
        )}
        {Array.from({ length: count }, (_, n) => {
          const digits = String(n).padStart(2, '0')
          return (
            <option key={digits} value={digits}>
              {digits}
            </option>
          )
        })}
      </select>
    )
  }
  return (
    <span className="time-field" role="group" aria-label={label}>
      {part(en ? 'Hour' : '小时', 24, hour, (h) => change(h + ':' + minute))}
      <span aria-hidden="true">:</span>
      {part(en ? 'Minute' : '分钟', 60, minute, (m) => change(hour + ':' + m))}
    </span>
  )
}

type FilterInputProps = Omit<ComponentPropsWithRef<'input'>,
  'value' | 'onChange' | 'onCompositionStart' | 'onCompositionEnd'> & {
  value: string
  onValue: (value: string) => void
  clearLabel?: string
  onClear?: () => void
}

// 输入法预编辑仅留在本地，避免取消组词后列表仍丢失选择、滚动位置或焦点行。
export function FilterInput({ value, onValue, onKeyDown, clearLabel, onClear, ...props }: FilterInputProps) {
  const [draft, compose] = useState<string>()
  // 队列等页面有独立的清空键。外部筛选变化时，旧组字不能盖住新值。
  useLayoutEffect(() => compose(undefined), [value])
  const commit = (text: string) => {
    if (text !== value) onValue(text)
  }
  const field = (
    <input
      {...props}
      value={draft ?? value}
      onCompositionStart={() => compose(value)}
      onCompositionEnd={(e) => {
        compose(undefined)
        commit(e.currentTarget.value)
      }}
      onChange={(e) => {
        if (draft !== undefined || (e.nativeEvent as InputEvent).isComposing) compose(e.currentTarget.value)
        else commit(e.currentTarget.value)
      }}
      onKeyDown={(e) => {
        if (draft !== undefined || compositionKey(e.nativeEvent)) e.stopPropagation()
        else onKeyDown?.(e)
      }}
    />
  )
  if (!clearLabel) return field
  return (
    <>
      {field}
      <FieldClear
        visible={!!(draft ?? value) && !props.disabled && !props.readOnly}
        label={clearLabel}
        onClear={() => {
          // 首次组字时外部值仍为空，单独重置筛选条件不会取消预编辑。
          compose(undefined)
          onClear?.()
          commit('')
        }}
      />
    </>
  )
}

// 音源示例可能放不下，测量输入框内容宽度时不改值或替换节点。
export function useSearchHint(
  ref: RefObject<HTMLInputElement | null>,
  example: string,
  label: string,
  short: string
) {
  const [placeholder, setPlaceholder] = useState(example)
  useLayoutEffect(() => {
    const field = ref.current
    const ctx = document.createElement('canvas').getContext('2d')
    if (!field || !ctx) return
    const fit = () => {
      const css = getComputedStyle(field)
      const font = getComputedStyle(field, '::placeholder')
      const room = field.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)
      ctx.font = font.fontWeight + ' ' + font.fontSize + ' ' + font.fontFamily
      const fits = (text: string) => ctx.measureText(text).width <= room - 1
      setPlaceholder(fits(example) ? example : fits(label) ? label : short)
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(field)
    return () => observer.disconnect()
  }, [ref, example, label, short])
  return {
    placeholder,
    'aria-label': label,
    'aria-description': placeholder === example ? undefined : example
  }
}

// 表单提交时从 DOM 读取凭据。按钮只跟踪是否有内容，不复制密码或令牌。
export function FormInput({
  clearLabel,
  onChange,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue' | 'onChange' | 'type'> & {
  type?: 'text' | 'url' | 'password'
  clearLabel: string
  onChange?: () => void
}) {
  const field = useRef<HTMLInputElement>(null)
  const [filled, setFilled] = useState(false)
  return (
    <>
      <input
        type="text"
        {...props}
        ref={field}
        onKeyDown={(e) => {
          if (compositionKey(e.nativeEvent)) e.stopPropagation()
          else props.onKeyDown?.(e)
        }}
        onInput={(e) => {
          setFilled(!!e.currentTarget.value)
          onChange?.()
          props.onInput?.(e)
        }}
      />
      <FieldClear
        visible={filled && !props.disabled && !props.readOnly}
        label={clearLabel}
        onClear={() => {
          if (!field.current) return
          field.current.value = ''
          field.current.dispatchEvent(new Event('input', { bubbles: true }))
        }}
      />
    </>
  )
}

export function ClearTextArea({
  value,
  change,
  clearLabel,
  ...props
}: Omit<ComponentPropsWithRef<'textarea'>, 'onChange' | 'value'> & {
  value: string
  change: (value: string) => void
  clearLabel: string
}) {
  return (
    <div className="clear-textarea">
      <textarea
        {...props}
        value={value}
        onChange={(e) => change(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (compositionKey(e.nativeEvent)) e.stopPropagation()
          else props.onKeyDown?.(e)
        }}
      />
      <FieldClear
        visible={!!value && !props.disabled && !props.readOnly}
        label={clearLabel}
        onClear={() => change('')}
      />
    </div>
  )
}

export function ClearField({
  clearOnEscape = true,
  value,
  change,
  clearLabel,
  searchIcon,
  escapeValue = '',
  ...props
}: Omit<ComponentPropsWithRef<'input'>, 'onChange' | 'value' | 'type'> & {
  type?: 'text' | 'search' | 'password' | 'url' | 'email'
  value: string
  change: (v: string) => void
  clearLabel: string
  clearOnEscape?: boolean
  searchIcon?: IconName
  /** 搜索框默认清空，设置草稿回到已保存值。值未变时把 Esc 留给上层。 */
  escapeValue?: string
}) {
  return (
    <span className={searchIcon ? 'clear-field filter' : 'clear-field'}>
      {searchIcon && <Icon name={searchIcon} />}
      <input
        type={searchIcon ? 'search' : 'text'}
        {...props}
        value={value}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (compositionKey(e.nativeEvent)) e.stopPropagation()
          else if (clearOnEscape && e.key === 'Escape' && value !== escapeValue && !props.readOnly) {
            e.stopPropagation()
            e.preventDefault()
            change(escapeValue)
          } else props.onKeyDown?.(e)
        }}
      />
      <FieldClear
        visible={!!value && !props.disabled && !props.readOnly}
        label={clearLabel}
        size={14}
        onClear={() => change('')}
      />
    </span>
  )
}
