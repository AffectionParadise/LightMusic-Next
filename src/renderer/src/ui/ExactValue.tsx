import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type AriaAttributes } from 'react'
import { snapValue } from '../../../core/componentMotion'
import { numberDraftForm } from './ValidatedForm'
import './precision.css'

// Only embedded editors need to distinguish a frame reset from a real
// move to another control. Other documents keep synchronous blur commits.
export const EditorFocus = createContext<(() => Promise<boolean>) | null>(null)

type Props = {
  value: number
  change: (value: number) => void
  label: string
  min: number
  max: number
  step?: number
  disabled?: boolean
  unit?: string
  display?: string
  aria?: Pick<AriaAttributes, 'aria-labelledby' | 'aria-describedby'>
}

export function ExactValue({
  value,
  change,
  label,
  min,
  max,
  step = 1,
  disabled,
  unit = '',
  display,
  aria
}: Props) {
  // Snapshot on open. A moving playhead must neither overwrite a draft nor seek on an untouched blur.
  const [initial, edit] = useState<number>()
  const button = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const exit = useRef<'apply' | 'cancel' | undefined>(undefined)
  const pointer = useRef(0)
  const recover = useContext(EditorFocus)
  const id = useId()
  const editing = initial !== undefined && !disabled
  const text = display ?? value + unit
  const namedBy = aria?.['aria-labelledby']
  useLayoutEffect(() => {
    if (disabled) edit(undefined)
    if (editing) {
      input.current?.focus({ preventScroll: true })
      input.current?.select()
    } else if (exit.current) {
      button.current?.focus({ preventScroll: true })
    }
    exit.current = undefined
  }, [editing, disabled])

  function close(action: 'apply' | 'cancel') {
    exit.current = action
    input.current?.blur()
  }

  return (
    <span
      className="exact-value"
      data-editing={editing || undefined}
      data-tip={editing ? undefined : label + ' · ' + min + ' – ' + max + unit}
    >
      <button
        ref={button}
        id={id}
        type="button"
        className="exact-readout"
        aria-label={namedBy ? undefined : label + ' ' + text}
        aria-labelledby={namedBy && namedBy + ' ' + id}
        aria-describedby={aria?.['aria-describedby']}
        aria-hidden={editing || undefined}
        disabled={disabled || editing}
        onPointerDown={(e) => {
          // Focus the editor directly. Moving focus through a button that is
          // about to disappear can send focus back to the embedding window.
          if (e.isPrimary && e.button === 0) e.preventDefault()
        }}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') e.stopPropagation()
        }}
        onClick={() => edit(value)}
      >
        {text}
      </button>
      {editing && (
        <span
          className="exact-editor"
          onPointerDown={(e) => {
            pointer.current = e.clientX
            if (e.target === e.currentTarget) e.preventDefault()
          }}
          onClick={(e) => {
            // The entire readout toggles, including its unit. A drag still selects digits.
            e.preventDefault()
            if (Math.abs(pointer.current - e.clientX) < 4) close('apply')
          }}
        >
          <input
            ref={input}
            type="number"
            form={numberDraftForm}
            min={min}
            max={max}
            step={step}
            aria-label={label}
            {...aria}
            defaultValue={initial}
            onBlur={async (e) => {
              const field = e.currentTarget
              const doc = field.ownerDocument
              if (recover && !exit.current && !e.relatedTarget && doc.activeElement === doc.body) {
                const resume = await recover()
                if (input.current !== field || doc.activeElement === field) return
                if (resume && doc.activeElement === doc.body) {
                  field.focus({ preventScroll: true })
                  if (doc.activeElement === field) return
                }
              }
              const n = field.valueAsNumber
              edit(undefined)
              if (exit.current === 'cancel' || !Number.isFinite(n) || n === initial) return
              const next = snapValue(n, min, max, step)
              if (next !== value) change(next)
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Tab') e.stopPropagation()
              if (e.key === 'Escape' || e.key === 'Enter') {
                e.preventDefault()
                close(e.key === 'Escape' ? 'cancel' : 'apply')
              }
            }}
          />
          {unit && <span aria-hidden="true">{unit}</span>}
        </span>
      )}
    </span>
  )
}
export function VolumeValue({
  value,
  change,
  en
}: {
  value: number
  change: (n: number) => void
  en: boolean
}) {
  return (
    <ExactValue
      min={0}
      max={100}
      value={Math.round(value * 100)}
      unit="%"
      label={en ? 'Volume percent' : '音量百分比'}
      change={(v) => change(v / 100)}
    />
  )
}
