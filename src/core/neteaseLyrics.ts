export function stamp(ms: number) {
  const n = Math.max(0, Math.trunc(ms))
  return (
    '[' +
    String(Math.floor(n / 60000)).padStart(2, '0') +
    ':' +
    String(Math.floor(n / 1000) % 60).padStart(2, '0') +
    '.' +
    String(n % 1000).padStart(3, '0') +
    ']'
  )
}
// 空时间戳结束当前行，不延长末音节。
export function withLineEnd(start: number, duration: number, line: string) {
  if (!duration || !Number.isSafeInteger(duration)) return line
  let stop = 0
  for (const tag of line.matchAll(/<(-?\d+),(\d+)>/g)) stop = Math.max(stop, +tag[1] + +tag[2])
  return stop > 0 && duration > stop ? line + '\n' + stamp(start + duration) : line
}
// 网易云 YRC 使用绝对逐字时间，轻音存储行内毫秒偏移。
export function netEaseLyric(raw?: string) {
  if (!raw) return ''
  return raw
    .split(/\r\n?|\n/)
    .map((line) => {
      if (line.startsWith('{')) {
        try {
          const row = JSON.parse(line)
          if (!Array.isArray(row.c)) return ''
          const parts: string[] = []
          for (const c of row.c) if (typeof c?.tx === 'string') parts.push(c.tx)
          return (Number.isSafeInteger(row.t) && row.t >= 0 ? stamp(row.t) : '') + parts.join('')
        } catch {
          return ''
        }
      }
      const prefix = line.match(/^\[(\d{1,10}),(\d+)\]/)
      if (!prefix) return line
      const base = Number(prefix[1])
      const words = line
        .slice(prefix[0].length)
        .replace(
          /\((\d{1,10}),(\d{1,10}),\d+\)/g,
          (_, start, duration) => '<' + (Number(start) - base) + ',' + duration + '>'
        )
      return withLineEnd(base, Number(prefix[2]), stamp(base) + words)
    })
    .join('\n')
}
