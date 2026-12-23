import React from 'react'
import { Reveal as Expand } from '../renderer/src/ui/Disclosure'

// Keep the kit's API for rows, help text and persistent groups. Ordinary rows
// retain the previous content only while its actual exit transition runs.
export function Unfold({ open, keep, instant, className = '', children }) {
  if (keep || instant) {
    if (!keep && !open) return null
    return (
      <div className={'reveal-block ' + className} inert={!open} data-instant={instant || undefined}>
        {children}
      </div>
    )
  }
  return <Expand className={className}>{open && children}</Expand>
}

export function Reveal({ when, children }) {
  return <Expand>{when && children}</Expand>
}

export default Reveal
