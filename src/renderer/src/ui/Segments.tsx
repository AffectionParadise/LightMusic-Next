import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'

// Move within choices only. A neighboring overflow menu owns its own keys.
export function moveSegment(e: KeyboardEvent<HTMLDivElement>) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
  const buttons = Array.from(
    e.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button:enabled:is([aria-pressed],[role=tab])')
  )
  const index = buttons.indexOf(e.target as HTMLButtonElement)
  if (index < 0) return
  e.preventDefault()
  e.stopPropagation()
  const n = buttons.length
  const step = e.key === 'ArrowRight' ? 1 : -1
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (index + n + step) % n
  // A wrapped group may have its next row below the visible part of a short pane.
  buttons[next].focus({ preventScroll: buttons[next].offsetTop === buttons[index].offsetTop })
  buttons[next].click()
}

// SegmentedControl: one moving selection and one tab stop per group.
export function Segments({
  className,
  role = 'group',
  label,
  labelledBy,
  describedBy,
  items,
  icons,
  iconOnly,
  title,
  keys,
  disabled,
  value,
  change
}: {
  className?: string
  role?: 'group' | 'tablist'
  label: string
  labelledBy?: string
  describedBy?: string
  items: string[]
  icons?: ReactNode[]
  iconOnly?: boolean
  title?: string
  keys?: string[]
  disabled?: boolean[]
  value: number
  change: (i: number) => void
}) {
  // A custom value (e.g. 1.1×) may not be one of the available presets.
  const selected = value >= 0 && value < items.length
  const tabStop = selected && !disabled?.[value] ? value : items.findIndex((_, i) => !disabled?.[i])
  return (
    <div
      className={className ? 'segments ' + className : 'segments'}
      role={role}
      aria-label={label || undefined}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      data-unselected={!selected || undefined}
      style={{ '--count': items.length, '--index': selected ? value : 0 } as CSSProperties}
      onKeyDown={moveSegment}
    >
      {items.map((name, i) => (
        <button
          type="button"
          key={keys?.[i] ?? name}
          data-value={keys?.[i]}
          data-tip={iconOnly ? name : title}
          aria-label={iconOnly ? name : undefined}
          disabled={disabled?.[i]}
          role={role === 'tablist' ? 'tab' : undefined}
          aria-selected={role === 'tablist' ? value === i : undefined}
          aria-pressed={role === 'group' ? value === i : undefined}
          tabIndex={tabStop === i ? 0 : -1}
          onClick={() => change(i)}
        >
          {icons?.[i]}
          {!iconOnly && (
            <span className="segment-label" data-label={name}>
              {name}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}
