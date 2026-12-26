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
export const useShortAccount = breakpoint('(max-height: 445px)')
export const useNarrowAccount = breakpoint('(max-width: 760px)')
