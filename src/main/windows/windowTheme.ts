import { resolvePalette } from '../../core/palette'
import catalog from '../../shared/catalog.json'
import type { State } from '../../shared/model'

export function windowTheme(s: State) {
  const p = s.prefs
  const selected =
    catalog.themes.find((x) => x.id === p.theme) ||
    s.themes.find((x) => x.id === p.theme) ||
    catalog.themes[0]
  return resolvePalette(selected, p, s.dark)
}
