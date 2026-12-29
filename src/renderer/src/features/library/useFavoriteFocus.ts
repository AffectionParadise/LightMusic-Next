import { useRef, useLayoutEffect } from 'react'
import type { useArtworkMotion } from '../../lib/entityMotion'
import type { useFavorites } from './Favorites'
import type { LibraryRows } from './useLibraryRows'

export function useFavoriteFocus(
  fav: ReturnType<typeof useFavorites>,
  saved: boolean,
  creditPage: boolean,
  v: LibraryRows['v'],
  covers: ReturnType<typeof useArtworkMotion>,
  input: React.RefObject<HTMLInputElement | null>
) {
  // 排序或移除详情项后也返回稳定条目。
  const favoriteFocus = useRef<{ key: string; index: number } | undefined>(undefined)
  const wasDetail = useRef(false)
  useLayoutEffect(() => {
    if (!fav.on) {
      favoriteFocus.current = undefined
      return
    }
    if (creditPage) {
      wasDetail.current = true
      return
    }
    const last = favoriteFocus.current
    const lost = last && !fav.rows.some((r) => r.key === last.key)
    const returning = wasDetail.current
    wasDetail.current = false
    if (!fav.target && !returning && (!lost || document.activeElement !== document.body)) return
    const key = fav.target || last?.key
    let pos = fav.rows.findIndex((r) => r.key === key)
    if (pos < 0) pos = Math.min(last?.index ?? 0, fav.rows.length - 1)
    if (!saved && pos >= 0) v.scrollToIndex(pos, { align: 'auto' })
    if (saved && pos >= fav.visible.length && !fav.mixed) {
      fav.more()
      return
    }
    let frame = 0
    const focus = (tries: number) => {
      const dest = fav.rows[pos]?.key
      const node = dest
        ? document.querySelector<HTMLElement>(
            '.favorites-page [data-favorite-key="' + CSS.escape(dest) + '"]'
          )
        : null
      if (!node && tries && dest) {
        frame = requestAnimationFrame(() => focus(tries - 1))
        return
      }
      const target = node?.matches('[data-row]') ? node : node?.querySelector<HTMLElement>('button')
      const focusable =
        target || document.querySelector<HTMLElement>('.favorite-tabs [aria-current]') || input.current
      focusable?.focus({ preventScroll: true })
      focusable?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      if (returning && fav.mixed) covers.arrive(node)
      if (!node) favoriteFocus.current = undefined
      fav.point('')
    }
    if (returning && fav.mixed) focus(4)
    else frame = requestAnimationFrame(() => focus(4))
    return () => cancelAnimationFrame(frame)
  }, [fav.on, fav.rows, fav.target, fav.visible.length, creditPage, saved, v, covers, fav.mixed])

  return (target: HTMLElement) => {
    if (!fav.on) return
    const key = target.closest<HTMLElement>('[data-favorite-key]')?.dataset.favoriteKey
    if (key || !target.closest('.entity-detail')) {
      favoriteFocus.current = key ? { key, index: fav.rows.findIndex((row) => row.key === key) } : undefined
    }
  }
}
