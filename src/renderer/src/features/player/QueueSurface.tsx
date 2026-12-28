import { useLayoutEffect } from 'react'
import { useDialogFocus } from '../../ui/Popups'

export function QueueSurface({ en, video, close, children }: {
  en: boolean
  video: boolean
  close: () => void
  children: React.ReactNode
}) {
  const panel = useDialogFocus<HTMLElement>('queue', '.queue-trigger')
  useLayoutEffect(() => {
    // 影院工具栏位于顶部，音频控件位于底部。
    const box = panel.current!
    const surface = box.parentElement!
    function layout() {
      const trigger = [...document.querySelectorAll<HTMLElement>('.queue-trigger')].find(
        (b) => b.offsetWidth
      )
      const area = surface.getBoundingClientRect()
      const rect = trigger?.getBoundingClientRect()
      const w = surface.clientWidth
      const h = surface.clientHeight
      const right = rect ? rect.right - area.left : w - 12
      const above = rect ? rect.top - area.top - 12 : h - 12
      const below = rect ? rect.bottom - area.top + 12 : 12
      const down = h - below > above
      const edge = Math.max(12, down ? below : h - above)
      const space = h - edge - 12
      const inset = space < 230 ? 12 : edge
      box.style.left = Math.max(12, Math.min(w - box.offsetWidth - 12, right - box.offsetWidth)) + 'px'
      box.style.top = down ? inset + 'px' : 'auto'
      box.style.bottom = down ? 'auto' : inset + 'px'
      box.style.maxHeight = Math.max(0, h - inset - 12) + 'px'
      box.dataset.anchor = down ? 'above' : 'below'
    }
    layout()
    const observer = new ResizeObserver(layout)
    observer.observe(surface)
    for (const button of document.querySelectorAll('.queue-trigger')) observer.observe(button)

    return () => observer.disconnect()
  }, [video])
  return (
    <div
      className="backdrop queue-screen"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault()
          close()
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={en ? 'Play queue' : '播放队列'}
        ref={panel}
        tabIndex={-1}
        className="queue-panel queue-shell"
      >
        {children}
      </section>
    </div>
  )
}
