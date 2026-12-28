import type { MouseEventHandler, ReactNode } from 'react'

export function Btn({
  type,
  title,
  hint,
  pressed,
  children,
  click,
  cls = '',
  disabled = false
}: {
  type?: 'button'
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
      type={type}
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
