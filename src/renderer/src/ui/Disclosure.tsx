import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

export function DisclosureLabel({
  expanded,
  more,
  less
}: {
  expanded: boolean
  more: string
  less: string
}) {
  return (
    <span className="disclosure-label">
      <span aria-hidden={expanded}>{more}</span>
      <span aria-hidden={!expanded}>{less}</span>
    </span>
  )
}

// Keep the last rendered children inert during collapse. Interrupted transitions
// and reduced motion both settle without a separate timeout.
export function Disclosure({ children }: { children: ReactNode }) {
  const open = !!children
  const last = useRef<ReactNode>(null)
  const wrapper = useRef<HTMLDivElement>(null)
  const [mounted, keep] = useState(false)
  useLayoutEffect(() => {
    if (open) last.current = children
  }, [children, open])
  useLayoutEffect(() => {
    const el = wrapper.current
    if (!el) return
    if (open) keep(true)
    let current = true
    void Promise.allSettled(el.getAnimations().map((a) => a.finished)).then(() => {
      if (!current) return
      if (!open) {
        last.current = null
        keep(false)
      } else if (
        el.parentElement?.contains(document.activeElement) &&
        !el.parentElement.matches('details')
      ) {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    })
    return () => {
      current = false
    }
  }, [open])
  if (!open && !mounted) return null
  return (
    <div className="disclosure" ref={wrapper} inert={!open} aria-hidden={!open}>
      {open ? children : last.current}
    </div>
  )
}
