import type { Line } from '../../core/lyrics'
import { timedPart } from '../../core/lyrics'
import { normalizeLyricTags } from '../../core/lyricText'
import { enhanced, ms } from './subtitleTiming'
import { timeline } from './importTimeline'

// luxluth 的 Advanced LRC 使用命名标记和伴唱，与 JSON ALRC、LRC A2 共用后缀。
export function advancedLrc(input: string) {
  if (!/\{(?:@singer|#vocal):/i.test(input)) return
  const raw = normalizeLyricTags(input)
  if (!/^[ \t]*\{@singer:[^{}\n]+\}|^[ \t]*\[\d+:[\d.:]+\].*\{#vocal:/im.test(raw)) return
  let offset = 0,
    agent: string | undefined,
    size = 0
  for (const tag of raw.matchAll(/^\[offset:\s*([-+]?\d+)\s*\]/gim))
    if (Number.isSafeInteger(Number(tag[1]))) offset = Number(tag[1])
  const agents = new Map<string, 'start' | 'end'>()
  const entries: { at: number; anchor: number; text: string; agent?: string }[] = []
  for (const line of raw.split('\n')) {
    const marker = /^\s*\{@singer:([^{}\n]{1,128})\}\s*$/i.exec(line)
    if (marker) {
      agent = marker[1].trim()
      if (agent && !agents.has(agent)) agents.set(agent, agents.size % 2 ? 'end' : 'start')
      continue
    }
    const row = /^\s*((?:\[\d+:\d+(?:[.:]\d+)?\])+)(.*)$/.exec(line)
    if (!row) continue
    let anchor: number | undefined
    for (const tag of row[1].matchAll(/\[([^\]]+)\]/g)) {
      const at = ms(tag[1].replace(/^(\d+:\d+):/, '$1.'))
      if (!Number.isSafeInteger(at) || at > 604800000) continue
      if (entries.length >= 50000 || (size += row[2].length) > 4000000)
        throw Error('Oversized Advanced LRC')
      // 连续行标签只写一组绝对字时，后续复唱使用与首次相同的相对偏移。
      anchor ??= at
      entries.push({ at, anchor, text: row[2].trim(), agent })
    }
  }
  entries.sort((a, b) => a.at - b.at)
  const voices: Line[] = []
  let next = 0
  for (const [i, row] of entries.entries()) {
    if (!row.text || row.text === '#INSTRUMENTAL') continue
    const from = Math.max(0, row.at - offset)
    // 同一时刻的主唱不能互相截断，空行和间奏标记仍可结束前一句。
    if (next <= i) {
      next = i + 1
      while (entries[next]?.at === row.at) next++
    }
    const until = entries[next]?.at ?? NaN
    const shift = row.at - row.anchor - offset
    const part = (s: string) => timedPart(from, until - offset, enhanced(s.trim(), from - shift, until - offset - shift))
    const backing: Line[] = []
    const text = row.text.replace(/\{#vocal:([^{}\n]+)\}/gi, (_, value: string) => {
      const v = part(value)
      if (v.text.trim()) backing.push(v)
      return ''
    })
    const lead = text.trim() ? part(text) : backing.shift()
    if (!lead?.text.trim()) continue
    if (row.agent) {
      lead.agent = row.agent
      if (agents.size > 1) lead.side = agents.get(row.agent)
    }
    if (backing.length) lead.backing = backing
    voices.push(lead)
  }
  return timeline(voices)
}
