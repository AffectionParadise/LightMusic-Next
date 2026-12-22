import { useRef, useState, type KeyboardEvent, type WheelEvent } from 'react'
import { compositionKey } from '../../../../shared/keys'
import type { Line } from '../../../../core/lyrics'

// Reading position belongs to this window. Never move the playback clock.
export function useReadingLine(lines: Line[], session: number, en: boolean, locked = false) {
  const [cursor, move] = useState({ session, index: 0 })
  const reading = lines[0]?.time < 0
  const index = reading ? Math.min(cursor.session === session ? cursor.index : 0, lines.length - 1) : -1
  const choose = (next: number) => move({ session, index: Math.max(0, Math.min(next, lines.length - 1)) })
  const page = useRef<((step: number) => boolean) | null>(null)
  const advance = (step: number) => {
    if (!page.current?.(step)) choose(index + step)
  }
  const hint =
    (en ? 'Unsynced lyrics · scroll to read' : '歌词暂无时间轴，可滚动阅读') +
    ' · ' +
    (index + 1) +
    ' / ' +
    lines.length
  const props =
    !reading || locked
      ? {}
      : {
          tabIndex: 0,
          'data-tip': hint,
          'aria-label': hint,
          onWheel(e: WheelEvent) {
            if (!e.deltaY || e.ctrlKey) return
            e.stopPropagation()
            advance(Math.sign(e.deltaY))
          },
          onKeyDown(e: KeyboardEvent) {
            if (compositionKey(e.nativeEvent) || e.ctrlKey || e.altKey || e.metaKey) return
            const key = e.key
            if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return
            e.preventDefault()
            e.stopPropagation()
            if (key === 'Home' || key === 'End') {
              const next = key === 'Home' ? 0 : lines.length - 1
              if (next === index) page.current?.(key === 'Home' ? -Infinity : Infinity)
              else choose(next)
            } else advance(key === 'ArrowDown' ? 1 : -1)
          }
        }
  return { index, reading, props, choose, page }
}
