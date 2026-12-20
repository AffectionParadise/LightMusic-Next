import { useState, type KeyboardEvent, type WheelEvent } from 'react'
import type { Line } from '../../../../core/lyrics'

// Reading position belongs to this window. Never move the playback clock.
export function useReadingLine(lines: Line[], session: number, en: boolean, locked = false) {
  const [cursor, move] = useState({ session, index: 0 })
  const reading = lines[0]?.time < 0
  const index = reading ? Math.min(cursor.session === session ? cursor.index : 0, lines.length - 1) : -1
  const choose = (next: number) => move({ session, index: Math.max(0, Math.min(next, lines.length - 1)) })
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
          title: hint,
          'aria-label': hint,
          onWheel(e: WheelEvent) {
            if (!e.deltaY || e.ctrlKey) return
            e.stopPropagation()
            choose(index + Math.sign(e.deltaY))
          },
          onKeyDown(e: KeyboardEvent) {
            if (e.ctrlKey || e.altKey || e.metaKey) return
            const key = e.key
            if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return
            e.preventDefault()
            e.stopPropagation()
            choose(
              key === 'Home' ? 0 : key === 'End' ? lines.length - 1 : index + (key === 'ArrowDown' ? 1 : -1)
            )
          }
        }
  return { index, reading, props, choose }
}
