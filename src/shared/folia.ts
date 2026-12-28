import type { timeline } from '../core/lyrics'
import type { Line } from './lyricLine'
import { stageModes as effects } from './foliaPresentation'

/** 每次队列切换只选择一次，桌面与播放器共用同一具体模式。 */
export function nextFoliaStyle(current: string, random = Math.random, pool: readonly string[] = []) {
  if (current === 'normal') return current
  const choices = pool.length ? effects.filter(id => pool.includes(id)) : effects
  const candidates = choices.filter((id) => id !== current)
  return candidates[Math.floor(random() * candidates.length)] ?? current
}

export function supportsFolia(style: string) {
  return effects.includes(style)
}

// 纯阅读行不分配播放位置。混合歌词在舞台上按真实时间显示，散文可在全文阅读器中查看。
export function foliaContent(lines: Line[]) {
  let timed = false
  let reading = false
  for (const line of lines) {
    if (line.before?.some(text => text.trim()) || line.after?.some(text => text.trim())) reading = true
    if (line.kind === 'instrumental' || !line.text.trim()) continue
    if (line.time >= 0 && Number.isFinite(line.time)) timed = true
    else reading = true
  }
  if (timed) return reading ? 'mixed' : 'timed'
  return reading ? 'reading' : 'empty'
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
function caption(value?: string) {
  const text = value?.replace(/\s+/g, ' ').trim() ?? ''
  if (text.length <= 36) return text
  let count = 0
  for (const { index } of graphemes.segment(text)) {
    if (++count === 36) return text.slice(0, index) + '…'
  }
  return text
}

// 无歌词曲目和直播使用短周期展示，避免把一个字拉伸到整首歌曲而让部分渲染器数分钟停在单字上。
export function foliaPlaceholder(title?: string, artist?: string, album?: string) {
  const labels = new Set([caption(title) || 'LightMusic', caption(artist), caption(album)])
  labels.delete('')
  const lines: ReturnType<typeof timeline>['lines'] = Array.from(labels, (fullText, index) => {
    const startTime = index * 8
    return {
      id: String(index), fullText, startTime, endTime: startTime + 8,
      words: [{ text: fullText, startTime, endTime: startTime + 2 }],
      translation: undefined,
      romanization: undefined
    }
  })
  return { lines, duration: lines.length * 8 }
}
