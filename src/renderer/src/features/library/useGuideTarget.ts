import { useRef, useLayoutEffect, useMemo } from 'react'
import { active } from '../../../../shared/model'
import { canAttemptPlayback as canPlay } from '../../../../shared/sources'
import type { Shared } from '../../lib/appContract'
import { guidedStart, type Guide } from './useQuickStart'
import { candidate } from '../../../../core/quickStart'
import type { LibraryRows } from './useLibraryRows'

type Options = Pick<Shared, 's'> & {
  page: string
  filter: string
  list?: Shared['s']['lists'][number]
  guide: Guide
  guiding: boolean
  rows: LibraryRows
  scroll: React.RefObject<HTMLDivElement | null>
}

export function useGuideTarget({ s, page, filter, list, guide, guiding, rows, scroll }: Options) {
  const { tracks, v } = rows
  const { task } = guide
  const queue = page === 'queue'
  const invite = guidedStart && !guide.dismissed && page === 'local' && !filter && !list?.ids.length &&
    (task.phase === 'idle' || task.phase === 'choose')
  const showHint = guiding && !invite && task.phase !== 'idle' && task.phase !== 'explore' && task.phase !== 'done'
  const highlighted = useMemo(() => {
    if (!showHint) return -1
    if (task.target) return tracks.findIndex(({ t }) => t.id === task.target && candidate(t))
    return task.phase === 'search' ? tracks.findIndex(({ t }) => candidate(t)) : -1
  }, [showHint, task.target, task.phase, tracks])
  const guidedTrack = tracks[highlighted]?.t
  const targetHidden = useMemo(() => !!filter && !!task.target && !guidedTrack && !!list?.ids.includes(task.target),
    [filter, task.target, guidedTrack, list])
  const queueWarning = useMemo(() => {
    if (!guidedTrack || active(s)?.id === guidedTrack.id || queue || !s.queue.length) return false
    const items = tracks.filter(({ t }) => canPlay(t))
    return items.length !== s.queue.length || items.some(({ t }, i) => t.id !== s.queue[i].id)
  }, [guidedTrack, queue, tracks, s.queue, s.current])
  const lastFocus = useRef<Guide['task'] | undefined>(undefined)
  useLayoutEffect(() => {
    if (!guidedTrack || task.failed || task.phase !== 'pick' || lastFocus.current === task || !scroll.current) return
    const focused = document.activeElement
    if (focused !== document.body && !focused?.closest('.qs-start, .qs-hint, .library .nav, .guide, header')) return
    v.scrollToIndex(highlighted, { align: 'center' })
    const frame = requestAnimationFrame(() => {
      const row = scroll.current?.querySelector<HTMLElement>('[data-guide-track]')
      if (row && (document.activeElement === focused || document.activeElement === document.body)) {
        lastFocus.current = task
        row.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
        row.focus({ preventScroll: true })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [guidedTrack?.id, highlighted, task, v])
  return { invite, showHint, highlighted, guidedTrack, targetHidden, queueWarning }
}
