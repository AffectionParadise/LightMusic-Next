import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ComponentPropsWithRef,
  type PointerEvent,
  type InputHTMLAttributes
} from 'react'
import { snapValue } from '../../../core/componentMotion'
import { ExactValue } from './ExactValue'
import { numberDraftForm } from './ValidatedForm'
import { Icon, type IconName } from './Controls'

// A fractional device-pixel diameter makes Chromium round the two moving
// edges independently (17/18px at 125%). Keep paint and hit testing in sync.
function thumbDiameter() {
  const size = location.hash === '#island-card' ? 9 : location.hash === '#mini' ? 12 : 14
  return Math.round(size * devicePixelRatio) / devicePixelRatio
}
export function rangeStyle(fraction: number, origin = 0): CSSProperties {
  return { '--knob': thumbDiameter() + 'px', '--value': fraction, '--origin': origin } as CSSProperties
}

export function rangePosition(e: PointerEvent<HTMLInputElement>, vertical = false) {
  const r = e.currentTarget.getBoundingClientRect()
  const length = vertical ? r.height : r.width
  const position = vertical ? r.bottom - e.clientY : e.clientX - r.left
  const thumbSize = thumbDiameter()
  return Math.max(0, Math.min(1, (position - thumbSize / 2) / Math.max(1, length - thumbSize)))
}

type SliderProps = {
  signed?: boolean
  disabled?: boolean
  label: string
  value: number
  min: number
  max: number
  step?: number
  neutral?: number
  change: (n: number) => void
  vertical?: boolean
  /** Increasing physical values for equally spaced zero-based slider positions. */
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
  vertical,
  scale,
  change,
  unit = '',
  active
}: SliderProps) {
  const [draft, preview] = useState<number>()
  const drag = useRef<
    { pointer: number; start: number; last: number; sent: number; timer: number } | undefined
  >(undefined)
  const handler = useRef(change)
  handler.current = change
  const el = useRef<HTMLInputElement>(null)
  const read = (e: PointerEvent<HTMLInputElement>) => {
    const fraction = rangePosition(e, vertical)
    return snapValue(min + fraction * (max - min), min, max, step)
  }
  function flush() {
    const d = drag.current
    if (!d) return
    clearTimeout(d.timer)
    d.timer = 0
    if (d.sent !== d.last) {
      d.sent = d.last
      handler.current(d.last)
    }
  }
  function move(n: number) {
    const d = drag.current
    if (!d || n === d.last) return
    d.last = n
    preview(n)
    if (!d.timer) d.timer = window.setTimeout(flush, 32)
  }
  function finish(cancel: boolean) {
    const d = drag.current
    if (!d) return
    if (cancel) d.last = d.start
    flush()
    drag.current = undefined
    preview(undefined)
    if (el.current?.hasPointerCapture(d.pointer)) el.current.releasePointerCapture(d.pointer)
  }
  useEffect(() => {
    const blur = () => finish(true)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('blur', blur)
      if (drag.current) clearTimeout(drag.current.timer)
    }
  }, [])
  const n = draft ?? value
  const displayed = scale?.[Math.round(n)] ?? n
  const setPhysicalValue = (amount: number) => {
    if (!scale) return change(amount)
    change(
      scale.reduce((best, x, i) => (Math.abs(x - amount) < Math.abs(scale[best] - amount) ? i : best), 0)
    )
  }
  const fraction = (x: number) => Math.max(0, Math.min(1, (x - min) / (max - min)))
  const style = rangeStyle(fraction(n), fraction(neutral ?? min))
  const field = (
    <input
      ref={el}
      type="range"
      disabled={disabled}
      className="lm-slider"
      aria-label={label}
      step={step}
      aria-valuetext={displayed + unit}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      min={min}
      max={max}
      value={n}
      style={style}
      data-neutral={neutral !== undefined || undefined}
      data-dragging={draft !== undefined || undefined}
      onPointerEnter={() => active?.(true)}
      onFocus={() => active?.(true)}
      onPointerLeave={(e) => {
        if (!e.currentTarget.matches(':focus')) active?.(false)
      }}
      onBlur={() => {
        finish(true)
        active?.(false)
      }}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return
        e.preventDefault()
        e.currentTarget.focus({ preventScroll: true })
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { pointer: e.pointerId, start: value, last: value, sent: value, timer: 0 }
        preview(value)
        move(read(e))
      }}
      onPointerMove={(e) => {
        if (e.pointerId === drag.current?.pointer) move(read(e))
      }}
      onPointerUp={(e) => {
        if (e.pointerId === drag.current?.pointer) {
          move(read(e))
          finish(false)
        }
      }}
      onPointerCancel={() => finish(true)}
      onLostPointerCapture={() => finish(true)}
      onDoubleClick={() => {
        if (neutral !== undefined) change(neutral)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && drag.current) {
          e.preventDefault()
          e.stopPropagation()
          finish(true)
          return
        }
        const steps: Record<string, number> = {
          ArrowUp: 1,
          ArrowRight: 1,
          ArrowLeft: -1,
          ArrowDown: -1,
          PageUp: 10,
          PageDown: -10
        }
        if (e.key in steps || e.key === 'Home' || e.key === 'End') {
          e.preventDefault()
          e.stopPropagation()
          if (!drag.current)
            change(
              e.key === 'Home'
                ? min
                : e.key === 'End'
                  ? max
                  : snapValue(value + steps[e.key] * step, min, max, step)
            )
        }
      }}
      onChange={(e) => {
        if (!drag.current) change(+e.currentTarget.value)
      }}
    />
  )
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

// Committed settings keep incomplete numbers out of the audio pipeline.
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

// Forms also need the raw value, including an empty field, before blur.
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
    // Named fields in cue and metadata forms must stay with their real owner.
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
    // Keep sub-step precision for imported timestamps and two-point calibration.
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

// Keep wall-clock values in local HH:mm format. An empty part remains
// incomplete until the user chooses it, including when the other part is 00.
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
}

// Keep IME preedit local. Applying it to a list can discard the selection,
// scroll position or focused row even if the user cancels composition.
export function FilterInput({ value, onValue, onKeyDown, ...props }: FilterInputProps) {
  const [draft, compose] = useState<string>()
  const commit = (text: string) => {
    if (text !== value) onValue(text)
  }
  return (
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
        if (draft !== undefined || e.nativeEvent.isComposing || e.keyCode === 229) e.stopPropagation()
        else onKeyDown?.(e)
      }}
    />
  )
}

// Keep the slot mounted so the input width and caret do not jump on the first
// keystroke. The sibling input also receives focus after keyboard activation.
export function FieldClear({
  visible,
  label,
  onClear,
  size = 15,
  icon = 'clearInput'
}: {
  visible: boolean
  label: string
  onClear: () => void
  size?: number
  icon?: 'clearInput' | 'clearFilters'
}) {
  return (
    <button
      type="button"
      className="field-clear"
      aria-label={label}
      data-tip={label}
      disabled={!visible}
      aria-hidden={!visible}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.currentTarget.parentElement?.querySelector('input')?.focus({ preventScroll: true })
        onClear()
      }}
    >
      <Icon name={icon} size={size} />
    </button>
  )
}

export function ClearField({
  value,
  change,
  clearLabel,
  searchIcon,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'type'> & {
  value: string
  change: (v: string) => void
  clearLabel: string
  searchIcon?: IconName
}) {
  return (
    <span className={searchIcon ? 'clear-field filter' : 'clear-field'}>
      {searchIcon && <Icon name={searchIcon} />}
      <input
        {...props}
        type={searchIcon ? 'search' : 'text'}
        value={value}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value && !props.readOnly && !e.nativeEvent.isComposing) {
            e.stopPropagation()
            e.preventDefault()
            change('')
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
