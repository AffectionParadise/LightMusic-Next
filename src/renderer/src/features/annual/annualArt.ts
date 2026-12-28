import type { ListeningReport } from '../../../../core/listening'

import { dayDate } from '../../../../core/listeningRange'
import {
  axisLabel,
  dayPeak,
  recordStamp,
  spanLabel,
  tickVisible,
  trendTitle,
  segmentLabel
} from './reportLabels'
import { tau, type Ink, circle, horizon, auroraArt, orbits } from './posterBackgrounds'

export function amount(ms: number, en: boolean) {
  const minutes = ms >= 60000
  const n = Math.max(1, Math.floor(ms / (minutes ? 60000 : 1000)))
  return [n.toLocaleString(en ? 'en-US' : 'zh-CN'), minutes ? (en ? 'min' : '分钟') : en ? 'sec' : '秒']
}

export const timeLabel = (ms: number, en: boolean) => (ms ? amount(ms, en).join(' ') : '—')

// 自适应封套和离线印刷共用刻纹唱片，绘制和保存均无需封面网址、字体或网络请求。
// 海报直接绘制唱片，屏幕上唱片独立滑动，轴心和角度与印刷构图一致。
export function sleeve(c: Ink, year: string, disc: Ink = c) {
  c.save()
  c.translate(448, 154)
  const glow = c.createRadialGradient(0, 0, 100, 0, 0, 285)
  glow.addColorStop(0, '#59f2db66')
  glow.addColorStop(1, '#1ea89c00')
  circle(c, 285, glow)
  c.lineWidth = 0.65
  for (const r of [151, 165, 218, 261]) {
    c.strokeStyle = '#b3fced30'
    c.beginPath()
    c.arc(0, 0, r, 0, tau)
    c.stroke()
  }
  for (let i = 0; i < 180; i++) {
    c.rotate(tau / 180)
    c.fillStyle = i % 5 === 0 ? '#d5f9d4b0' : '#affedd65'
    c.fillRect(151, -0.4, i % 5 === 0 ? 7 : 3, 0.8)
  }
  const wave = c.createLinearGradient(-448, 0, 251, 0)
  wave.addColorStop(0, '#60ddcd00')
  wave.addColorStop(0.38, '#71efd6b0')
  wave.addColorStop(0.7, '#b4f3c7')
  wave.addColorStop(1, '#ffe9a6aa')
  c.strokeStyle = wave
  for (let i = 0; i < 60; i++) {
    const t = i / 59
    c.beginPath()
    c.moveTo(-448, 118 - 68 * t)
    c.bezierCurveTo(-340, 126 - 161 * t, -320, -122 + 245 * t, -207, -52 + 117 * t)
    c.bezierCurveTo(-138 + t * 24, -18 - 90 * t, -93, -4 + 38 * t, -13, -6)
    c.bezierCurveTo(131, -57 + 210 * t, 160, 85 - 251 * t, 258, -102 + 64 * t)
    c.stroke()
  }
  if (disc !== c) disc.setTransform(c.getTransform())
  record(disc, year)
  c.restore()
}

export function record(c: Ink, year: string) {
  c.save()
  c.shadowColor = '#011616cf'
  c.shadowBlur = 25
  c.shadowOffsetY = 11
  circle(c, 136, '#112e30')
  c.shadowColor = 'transparent'
  const surface = c.createConicGradient(-0.5, 0, 0)
  const shades = [
    '#07151e',
    '#13282d',
    '#356460',
    '#122c33',
    '#05131b',
    '#0e222a',
    '#365856',
    '#152e37',
    '#07151e'
  ]
  shades.forEach((v, i) => surface.addColorStop(i / 8, v))
  circle(c, 135, surface)
  for (let i = 0; i < 75; i++) {
    const r = 134 - i * 1.06
    c.strokeStyle =
      i % 14 < 2 ? '#031620db' : i === 0 ? '#dfecd7cc' : i % 3 === 0 ? '#adefdd5c' : '#79dac537'
    c.beginPath()
    c.arc(0, 0, r, 0, tau)
    c.stroke()
  }
  const label = c.createLinearGradient(-35, -40, 32, 49)
  label.addColorStop(0, '#ffe4a6')
  label.addColorStop(0.44, '#ffab73')
  label.addColorStop(1, '#fc6747')
  circle(c, 53, label)
  c.fillStyle = '#542623'
  c.textAlign = 'center'
  c.font = 'bold 8px "Segoe UI", sans-serif'
  c.fillText('L I G H T M U S I C', 0, -25)
  c.font = year.length > 4 ? 'italic bold 12px Georgia, serif' : 'italic bold 21px Georgia, serif'
  c.fillText(year, 0, 30)
  circle(c, 8, '#f48659')
  circle(c, 5, '#14232b')
  c.restore()
}

export const dateLabel = (r: ListeningReport, index: number, en: boolean) =>
  dayDate(r.range.start + index).toLocaleDateString(en ? 'en-US' : 'zh-CN', {
    year:
      dayDate(r.range.start).getUTCFullYear() === dayDate(r.range.end).getUTCFullYear()
        ? undefined
        : 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC'
  })

export function highlights(r: ListeningReport, en: boolean) {
  const best = dayPeak(r)
  const day = r.daily.indexOf(best)
  const when = r.periods.indexOf(Math.max(...r.periods))
  const songPct = (100 * r.tracks[0].ms) / r.ms
  const weekday = r.weekdays.indexOf(Math.max(...r.weekdays))
  const hour = en ? ['Night', 'Morning', 'Afternoon', 'Evening'] : ['凌晨', '上午', '下午', '夜晚']
  const weekdayLabel = new Date(Date.UTC(2023, 0, 1 + weekday)).toLocaleDateString(en ? 'en-US' : 'zh-CN', {
    weekday: 'long',
    timeZone: 'UTC'
  })
  const date = (d: number) => dateLabel(r, d, en)
  const range = (a: number, b: number) => (a === b ? date(a) : date(a) + ' – ' + date(b))
  return {
    best,
    day: date(day),
    songShare: songPct < 0.1 ? '<0.1%' : Math.round(songPct * 10) / 10 + '%',
    span: spanLabel(r.range),
    streak: range(r.streakStart, r.streakStart + r.streak - 1),
    period: hour[when],
    when,
    weekday: weekdayLabel,
    weekdayMs: r.weekdays[weekday],
    avg: timeLabel(r.ms / r.days, en),
    share: Math.round((r.periods[when] * 100) / r.ms)
  }
}

export type PrintStyle = 'sea' | 'vinyl' | 'paper' | 'aurora' | 'orbit'

export function drawPoster(
  canvas: HTMLCanvasElement,
  report: ListeningReport,
  en: boolean,
  style: PrintStyle,
  privateMode: boolean
) {
  canvas.width = 1200
  canvas.height = 1600
  // 导出需回读预览，各次重绘统一使用 CPU 栅格化。
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  const orbit = style === 'orbit'
  const aurora = style === 'aurora'
  const paper = style === 'paper',
    vinyl = style === 'vinyl'
  const fg = paper ? '#282625' : '#fff9e9',
    soft = paper ? '#574f40' : vinyl ? '#bee7db' : '#dbd6e4'
  const accent = orbit ? '#ffd594' : aurora ? '#95f0e4' : paper ? '#97381e' : vinyl ? '#94ecd3' : '#ffb58c'
  c.fillStyle = orbit ? '#180f24' : aurora ? '#0a122a' : vinyl ? '#092328' : paper ? '#f6ead6' : '#10172b'
  c.fillRect(0, 0, 1200, 1600)
  if (orbit) orbits(c, report)
  else if (aurora) auroraArt(c, report)
  else if (vinyl) {
    c.save()
    c.translate(26, 207)
    c.scale(1.86, 1.86)
    sleeve(c, recordStamp(report))
    c.restore()
  } else horizon(c, report, paper)
  // 印刷颗粒仅覆盖插图，避开文字。
  let seed = report.year
  function random() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let i = 0; i < 37500; i++) {
    c.fillStyle = i % 2 ? '#ffffff13' : '#080e1a12'
    c.fillRect(random() * 1200, random() * 932, 1.5, 1.5)
  }
  const text = (
    value: string,
    x: number,
    y: number,
    size: number,
    color = fg,
    width = 1050,
    style = '600'
  ) => {
    c.fillStyle = color
    c.font =
      style === 'italic'
        ? 'italic ' + size + 'px Georgia, serif'
        : style + ' ' + size + 'px "Segoe UI", "Microsoft YaHei UI", sans-serif'
    if (c.measureText(value).width > width) {
      const chars = Array.from(value)
      let low = 0,
        high = chars.length
      while (low < high) {
        const mid = Math.ceil((low + high) / 2)
        if (c.measureText(chars.slice(0, mid).join('') + '…').width <= width) low = mid
        else high = mid - 1
      }
      value = chars.slice(0, low).join('') + '…'
    }
    c.fillText(value, x, y)
    return c.measureText(value).width
  }
  const rule = (y: number) => {
    c.fillStyle = paper ? '#28262552' : '#fffaec48'
    c.fillRect(74, y, 1052, 1.5)
  }
  const h = highlights(report, en)
  text('L I G H T M U S I C', 74, 87, 29)
  c.textAlign = 'right'
  text(report.scoped ? (en ? 'SELECTED PLAYS' : '所 选 播 放') : en ? 'LISTENING REPORT' : '听 歌 报 告', 1126, 87, 27)
  c.textAlign = 'left'
  rule(119)
  const stamp = recordStamp(report)
  text(stamp, 64, 304, stamp.length === 4 ? 184 : 96, fg, 580, 'italic')
  text(h.span, 80, 375, 31, fg, 513, '500')
  const [value, unit] = amount(report.ms, en)
  const width = text(value, 68, 939, 122)
  text(unit, 86 + width, 938, 39, accent)
  const summaries =
    report.daily.length === 1
      ? en
        ? [report.count + (report.count === 1 ? ' track' : ' tracks'), h.period + ' ' + h.share + '%']
        : ['听过 ' + report.count + ' 首', h.period + '占比 ' + h.share + '%']
      : en
        ? [
            report.days + ' listening ' + (report.days === 1 ? 'day' : 'days'),
            report.count + ' ' + (report.count === 1 ? 'track' : 'tracks'),
            report.streak + '-day streak'
          ]
        : [
            '听歌 ' + report.days + ' 天',
            '听过 ' + report.count + ' 首',
            '最长连续 ' + report.streak + ' 天'
          ]
  text(summaries.join('    /    '), 77, 1006, 34, soft, 1048, '500')
  rule(1052)
  const max = Math.max(...report.buckets.map((m) => m.ms))
  text(trendTitle(report.step, en), 76, 1099, 25, soft)
  c.textAlign = 'right'
  const strongest = report.breakdown.segments.reduce((a, b) => (b.ms > a.ms ? b : a))
  text(
    (en ? 'Peak · ' : '收听高峰 · ') +
      segmentLabel(report.breakdown.by, strongest.label, en) +
      '    /    ' +
      timeLabel(strongest.ms, en),
    1126,
    1099,
    25,
    accent
  )
  const pitch = 1052 / report.buckets.length
  report.buckets.forEach(({ ms }, i) => {
    const height = ms ? Math.max(8, (ms / max) * 76) : 2
    c.fillStyle =
      ms === max ? accent : aurora ? '#65669c' : paper ? '#b69972' : vinyl ? '#43867f' : '#766485'
    const bar = Math.min(pitch * 0.72, 64)
    c.beginPath()
    c.roundRect(
      76 + (i + 0.5) * pitch - bar / 2,
      1193 - height,
      bar,
      height,
      Math.min(bar / 2, height / 2, 10)
    )
    c.fill()
    c.textAlign = 'center'
    if (tickVisible(i, report.buckets.length))
      text(axisLabel(report, i, en), 76 + (i + 0.5) * pitch, 1236, 22, soft)
  })
  c.textAlign = 'left'
  rule(1273)
  if (privateMode) {
    text(en ? 'FAVORITE TIME' : '常 听 时 段', 76, 1338, 26, accent)
    text(h.period + '   /   ' + h.share + '%', 74, 1428, 66)
    text(en ? 'Average per active day   ' + h.avg : '每个听歌日，平均听了 ' + h.avg, 76, 1496, 35, soft)
  } else {
    text(en ? 'TOP TRACK' : '最 常 听 的 歌', 76, 1338, 26, accent)
    text(report.tracks[0].title, 74, 1428, 64)
    text(report.tracks[0].artist || timeLabel(report.tracks[0].ms, en), 76, 1496, 35, soft)
  }
  for (let i = 0; i < 72; i++) {
    const height = 6 + (26 * report.buckets[Math.floor((i * report.buckets.length) / 72)].ms) / max
    c.fillStyle = accent
    c.fillRect(76 + i * 4, 1547 - height / 2, 2, height)
  }
  c.textAlign = 'right'
  text('LIGHTMUSIC    /    ' + stamp, 1126, 1554, 22, soft)
}

export async function encodePoster(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw Error('PNG')
  return new Uint8Array(await blob.arrayBuffer())
}
