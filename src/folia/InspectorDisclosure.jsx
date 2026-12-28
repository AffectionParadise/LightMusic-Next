import React from 'react'
import { Reveal as Expand } from '../renderer/src/ui/Disclosure'

// 保留原工具包的行、帮助和持久分组接口。普通行仅在退场过渡中保留原内容。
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
