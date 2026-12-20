import type { ReactNode } from 'react'
import './catalogueFilters.css'

// Selects, segment groups and search boxes keep their own accessible names.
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
