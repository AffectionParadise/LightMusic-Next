import type { ReactNode } from 'react'
import './catalogueFilters.css'

// 下拉框、分段组和搜索框保留各自的无障碍名称。
export function FilterField({
  label,
  children,
  size = 'choice'
}: {
  label: string
  children: ReactNode
  size?: 'choice' | 'switch' | 'wide' | 'query'
}) {
  return (
    <div className={'catalogue-field field-' + size}>
      <span className="field-caption" aria-hidden="true">
        {label}
      </span>
      {children}
    </div>
  )
}
