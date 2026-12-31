import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'

// 仅在选项间移动，相邻溢出菜单独立处理按键。
export function moveSegment(e: KeyboardEvent<HTMLDivElement> | (globalThis.KeyboardEvent & { currentTarget: HTMLDivElement })) {
  // 内嵌编辑器保留原版的按钮和点击绑定，直接传入该组的 DOM 事件。
  if (e.altKey || e.ctrlKey || e.metaKey || ('nativeEvent' in e ? e.nativeEvent : e).isComposing) return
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
  // 换行后的下一行可能位于矮面板可见区下方。
  buttons[next].focus({ preventScroll: buttons[next].offsetTop === buttons[index].offsetTop })
  buttons[next].click()
}

// 分段控件每组只有一个滑动选中标记和一个制表焦点。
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
  // 自定义值如 1.1 倍可能不在预设中。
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
