import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type AriaAttributes } from 'react'
import { snapValue } from '../../../core/componentMotion'
import { numberDraftForm } from './ValidatedForm'
import './precision.css'

// 仅内嵌编辑器区分帧重置和真正转移焦点，其他文档仍在失焦时同步提交。
export const EditorFocus = createContext<{
  recover: (intent?: { signal: AbortSignal; pressedAt: number; confirm?: boolean }) => Promise<boolean>
  draft: { current: ((cancel: boolean) => void) | null }
} | null>(null)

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
  // 打开时记录快照。进度移动不能覆盖草稿，未编辑失焦时也不能跳转。
  const [initial, edit] = useState<number>()
  const button = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const exit = useRef<'apply' | 'cancel' | undefined>(undefined)
  const pointer = useRef(0)
  const inspector = useContext(EditorFocus)
  const finished = useRef<HTMLInputElement | null>(null)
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

  function finish(field: HTMLInputElement, cancel: boolean) {
    if (finished.current === field || input.current !== field) return
    finished.current = field
    const n = field.valueAsNumber
    edit(undefined)
    if (cancel || !Number.isFinite(n) || n === initial) return
    const next = snapValue(n, min, max, step)
    if (next !== value) change(next)
  }

  // 父级发出保存消息时当前文档可能尚未触发失焦，须同步读取当前字段。
  useLayoutEffect(() => {
    const field = input.current
    if (!inspector || !editing || !field) return
    const commit = (cancel: boolean) => finish(field, cancel || exit.current === 'cancel')
    inspector.draft.current = commit
    return () => {
      if (inspector.draft.current === commit) inspector.draft.current = null
    }
  })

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
          // 直接聚焦编辑器，避免先经过即将消失的按钮使焦点回到宿主窗口。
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
            // 整块读数含单位均可切换，拖动仍可选取数字。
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
              if (inspector && !exit.current && !e.relatedTarget) {
                // 整个文档失去激活时字段可能仍被选中，保留至真正转移焦点或保存。
                if (doc.activeElement === field) return
                const resume = await inspector.recover()
                if (input.current !== field || doc.activeElement === field) return
                if (resume && doc.activeElement === doc.body) {
                  field.focus({ preventScroll: true })
                  if (doc.activeElement === field) return
                }
              }
              finish(field, exit.current === 'cancel')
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
