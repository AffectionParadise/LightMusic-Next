import type { MouseEventHandler, ReactNode } from 'react'

export function Btn({
  title,
  hint,
  pressed,
  children,
  click,
  cls = '',
  disabled = false
}: {
  title: string
  hint?: string
  pressed?: boolean
  children: ReactNode
  click: MouseEventHandler<HTMLButtonElement>
  cls?: string
  disabled?: boolean
}) {
  return (
    <button
      aria-label={title}
      aria-description={hint}
      aria-pressed={pressed}
      data-tip={hint ? title + ' · ' + hint : title}
      className={'btn ' + cls}
      disabled={disabled}
      onClick={click}
    >
      {children}
    </button>
  )
}
