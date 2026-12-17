import type { Caption } from './extraText'

// Separate speaker/sequence fields before the generic transcript reader can
// mistake them for speech. Never strip a single free-form line as a speaker.
export function transcript(raw: string, clock: (s: string) => number): Caption[] {
  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const out: Caption[] = []
  const put = (start: number, text: string, speaker?: string) => {
    if (!Number.isFinite(start) || start < 0 || start > 604800 || !text.trim() || out.length >= 50000)
      return
    const last = out.at(-1)
    if (last && last.start < start) last.end = start
    out.push({ start, end: start + 4, text: text.trim(), ...(speaker ? { speaker: speaker.trim() } : {}) })
  }
  if (/^\[\d{1,3}:\d\d:\d\d\]/.test(raw) && /\S[ \t]+\[\d{1,3}:\d\d:\d\d\]/.test(raw)) {
    const stamps = /\[(\d{1,3}:\d\d:\d\d)\]/g
    let last = 0,
      time = NaN
    for (const m of raw.matchAll(stamps)) {
      if (last) put(time, raw.slice(last, m.index))
      last = m.index + m[0].length
      time = clock(m[1])
    }
    if (last) put(time, raw.slice(last))
  } else if (/^\d{1,3}:\d\d(?::\d\d)?\t[^\t\n]+:\t/.test(raw)) {
    for (const l of lines) {
      const m = l.match(/^(\d{1,3}:\d\d(?::\d\d)?)\t([^\t]+):\t(.+)/)
      if (m) put(clock(m[1]), m[3], m[2])
      else if (out.length) out.at(-1)!.text += '\n' + l
    }
  } else if (/^\d{1,3}:\d\d:\d\d[ \t]{2,}\d+[ \t]{2,}/.test(raw)) {
    let seq: number | undefined
    for (const l of lines) {
      const m = l.match(/^(\d{1,3}:\d\d:\d\d)[ \t]{2,}(\d+)[ \t]{2,}(.+)$/)
      if (!m || (seq !== undefined && +m[2] !== seq + 1)) return []
      seq = +m[2]
      put(clock(m[1]), m[3])
    }
    if (out.length < 2) return []
  } else if (/^\d{1,3}:\d\d\s+(?:speaker\b|[^:\n]{1,40}:\s*\n)/i.test(raw)) {
    for (const block of raw.split(/\n[ \t]*\n/)) {
      const m = block.match(/^(\d{1,3}:\d\d)[ \t]+(speaker(?:[ \t]+\d+)?|[^:\n]{1,40}:)[ \t]*\n([\s\S]+)$/i)
      if (!m) return []
      put(clock(m[1]), m[3], m[2].replace(/:$/, ''))
    }
  }
  return out
}

export function editList(raw: string, clock: (s: string) => number, fps: number, ext: string): Caption[] {
  const out: Caption[] = []
  const put = (start: number, end: number, text: string) => {
    if (start >= 0 && start <= 604800 && text.trim() && out.length < 50000)
      out.push({ start, end: end > start && end <= 604800 ? end : start + 3, text: text.trim() })
  }
  if (ext === 'utx') {
    let last = 0
    for (const m of raw.matchAll(/^#(\d+),(\d+)\s*$/gm)) {
      put(+m[1] / fps, +m[2] / fps, raw.slice(last, m.index))
      last = m.index + m[0].length
    }
  } else if (/^\d+\.\d+\n/.test(raw) && /\n\d+\.\d+\/$/m.test(raw)) {
    // Some 16-frame-foot exports encode the remainder as 24ths of
    // a foot. A remainder above 15 disambiguates the two representations.
    const scaled = /^\d+\.(?:1[6-9]|2[0-3])\/?$/m.test(raw)
    const toSec = (a: string, b: string) => (+a * 16 + (scaled ? Math.round((+b * 16) / 24) : +b)) / 24
    for (const block of raw.split(/\n[ \t]*\n+/)) {
      const m = block.match(/^(\d+)\.(\d+)\n([\s\S]+)\n(\d+)\.(\d+)\/$/)
      if (!m) return []
      put(toSec(m[1], m[2]), toSec(m[4], m[5]), m[3])
    }
  } else if (/^.+[ \t]{2,}\d+:\d\d:\d\d:\d\d[ \t]*\d*\n[ \t]+\d+:\d\d:\d\d:\d\d/.test(raw)) {
    const lines = raw.split('\n')
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^(.{1,4096}?\S)[ \t]{2,}(\d+:\d\d:\d\d:\d\d)[ \t]*\d*$/)
      if (!m) return []
      const end = lines[i + 1]?.trim()
      if (end && !/^\d+:\d\d:\d\d:\d\d$/.test(end)) return []
      const a = clock(m[2])
      const previous = out[0] ? out[0].end - out[0].start : NaN
      const consistent =
        !end && out.length >= 2 && out.every((c) => Math.abs(c.end - c.start - previous) < 0.001)
      put(a, end ? clock(end) : consistent ? a + previous : NaN, m[1])
      i++
    }
  }
  return out
}
