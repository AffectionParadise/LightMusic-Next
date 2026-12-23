import type { Line } from '../core/lyrics'
import catalog from './catalog.json'

const effects = catalog.styles.map(({ id }) => id).filter((id) => id !== 'normal')

/** Choose once per queue transition. The desktop and player consume the same concrete mode. */
export function nextFoliaStyle(current: string, random = Math.random) {
  if (current === 'normal') return current
  const candidates = effects.filter((id) => id !== current)
  return candidates[Math.floor(random() * candidates.length)] ?? current
}

export function supportsFolia(style: string, lines: Line[]) {
  if (style === 'normal') return false
  if (!lines.length) return style.includes('52hz')
  return lines[0].time >= 0 && !lines.some((line) => line.before?.length || line.after?.length)
}
