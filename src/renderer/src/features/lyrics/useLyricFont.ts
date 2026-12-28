import { useLayoutEffect, useState } from 'react'
import { lyricFamily } from '../../../../shared/fonts'
import type { Prefs } from '../../../../shared/model'

// 字体替换不会自动刷新画布测量值。
export function useLyricFont(p: Prefs) {
  const family = lyricFamily(p)
  const [loaded, setLoaded] = useState<string>()
  useLayoutEffect(() => {
    if (!family || family === loaded) return
    let active = true
    document.fonts
      .load('16px "' + family + '"')
      .then(() => {
        if (active) setLoaded(family)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [family, loaded])
  return family && loaded === family ? family : 'system'
}
