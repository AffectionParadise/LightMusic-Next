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
// 与紧凑布局的底栏预留一致。底栏占用此处空间时，会话面板、两行标签和结果整体滚动。
export const shortAccountQuery = '(max-height: 610px), (max-width: 843px) and (max-height: 720px)'
export const useShortAccount = breakpoint(shortAccountQuery)
export const useNarrowAccount = breakpoint('(max-width: 760px)')
