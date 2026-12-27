import { useSyncExternalStore } from 'react'

function breakpoint(query: string) {
  const watch = (notify: () => void) => {
    const media = window.matchMedia(query)
    media.addEventListener('change', notify)
    return () => media.removeEventListener('change', notify)
  }
  const read = () => window.matchMedia(query).matches
  return function useBreakpoint() {
    return useSyncExternalStore(watch, read)
  }
}
export const useCompactLibrary = breakpoint('(max-width: 640px)')
// Match the reserved dock in compactLayout.css. A session panel, two rows
// of tabs and the results must scroll as one when the dock takes this space.
export const useShortAccount = breakpoint('(max-height: 610px), (max-width: 843px) and (max-height: 720px)')
export const useNarrowAccount = breakpoint('(max-width: 760px)')
