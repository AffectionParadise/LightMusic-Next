import type { Line } from './lyrics'
import { linePattern, type playerChoices } from '../shared/playerChoices'

type Filter = Pick<typeof playerChoices, 'lyricKeywords' | 'lyricPattern' | 'hideLyricCredits'> & { lyricRulesPaused?: boolean }
const credits =
  /^(?:作[词詞曲]|填[词詞]|[词詞曲]|编曲|編曲|制作人|製作人|录音|混音|母带|发行|出品|监制|和声|演唱|翻译|企划|制作|词曲|歌曲|原唱|lyrics?(?: by)?|music(?: by)?|composer|producer|arrang(?:ed by|ement)|vocals?)\s*[:：]/i
export function displayLines(lines: Line[], filter: Filter) {
  if (filter.lyricRulesPaused) return { lines, hidden: [], fallback: false }
  const words = filter.lyricKeywords
    .split(/[,，]/)
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean)
  const pattern = linePattern(filter.lyricPattern)
  if (!words.length && !pattern && !filter.hideLyricCredits) return { lines, hidden: [], fallback: false }
  const hidden: string[] = []
  let opening = filter.hideLyricCredits
  function include(text: string) {
    const value = text.trim()
    const credit = opening && credits.test(value)
    if (value && !credit) opening = false
    if (credit || pattern?.test(value) || words.some((w) => value.toLowerCase().includes(w))) {
      hidden.push(text)
      return false
    }
    return true
  }
  const result: Line[] = []
  let pending: string[] = []
  for (const line of lines) {
    if (line.before) pending.push(...line.before.filter(include))
    const show = include(line.text)
    const after = line.after?.filter(include)
    if (show) {
      result.push({ ...line, before: pending.length ? pending : undefined, after })
      pending = []
    } else {
      // A hidden cue still ends the previous line. Do not stretch a simulated
      // word sweep across the time occupied by filtered credits.
      const previous = result[result.length-1]
      if (previous && previous.time >= 0 && previous.time < line.time && previous.endTime == null)
        previous.endTime = line.time
      if (after) pending.push(...after)
    }
  }
  if (pending.length && result.length) {
    const last = result[result.length - 1]
    last.after = [...(last.after ?? []), ...pending]
  }
  const fallback = !result.length && !!lines.length
  return { lines: !hidden.length || fallback ? lines : result, hidden, fallback }
}
