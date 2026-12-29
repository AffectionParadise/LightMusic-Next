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

// 用五种纯色绘制剪纸海岸。按目标分辨率复用路径，保证屏幕和导出图的封套清晰。
const coast = [
  // 天空、太阳与远处岬角
  ['#f4e8c9', 'M0 0H268V268H0Z'],
  ['#ee5937', 'M98 111a67 67 0 1 0 134 0a67 67 0 1 0-134 0'],
  ['#f4e8c9', 'M80 88l53-2 7 1-5 1 26 1-69 1zM191 113l25-2 9 1 35-3 1 6z'],
  ['#8db6a5', 'M0 94l38 14 28 15 20-5 12 6 4-1 24 14 13 3 10 9H0zM155 149l21-5 12-6 8 2 15-6 42-31 15 1v50z'],
  ['#327c80', 'M0 110l68 20 9-2 19 11 6-1 22 10 5 8H0zM182 151l28-7 16-10 8-1 27-15 7-2v41z'],
  // 水面横切纹和日光倒影
  ['#8db6a5', 'M0 151H268V268H0z'],
  ['#f4e8c9', 'M0 149H268V151H0zM101 155l66-2 51 1-51 2zM93 161l47-2 18 2 44-1-9 2-57 1zM125 171l56-2 6 2 19 1-94 1zM136 182l23-3 48 1-40 3z'],
  ['#ee5937', 'M139 152h47l-22 2zM126 157h70l-13 2-40-1zM132 164l50-1 8 3-56 1zM157 168l29 1-15 1-28-1zM142 175h50l-22 4-24-1zM152 185l32-2 9 2-39 2zM144 193l24-3 14 3zM155 201l26-3 6 2z'],
  ['#327c80', 'M0 174l132-4-21 6 42 1-38 8 19 4-41 9 70 5 43-8-10-12 36-3-48-5 39-11 45-5v109H0z'],
  ['#8db6a5', 'M75 201l51-2 65 8-25 5 61-6-15 6-99 6 36-10zM128 230l57-6-13 5 77-8-14 10z'],
  // 灯塔、屋顶、栏杆、峭壁及前景
  ['#132f39', 'M52 146l5-43h12l6 44zM53 104v-3h3v-9h-2l8-6 1-7 1 7 9 6h-3v9h3v3z'],
  ['#f4e8c9', 'M54 145l4-40h8l3 42zM58 94h9v7h-9zM36 144v-12h19v12z'],
  ['#ee5937', 'M57 115h10l1 8H56zM32 132l6-6h16v6z'],
  ['#132f39', 'M60 137h3v6h-3zM40 135h3v4h-3zM0 120l19 9 4 7 11 2 7 5 24 1 18 8 3 5 14 4 9 8 14 3-34 5 2 4-54 3L0 200zM268 128l-17 9-9 10-12 5-6 6-17 5 41 2-9 5 29 1zM0 178l21-1 24 12 6 7 26 8 8 11 31 8-13 4 52 15 20 1 27 11 35-5 12-5 19-3v27H0z'],
  ['#327c80', 'M0 142l24 6 38 6-29 1 41 9-67-10 29 8L0 158zM33 203l37 12-23-3 41 16-46-11zM60 238l41 6 19 9z'],
  // 两只海鸥
  ['#132f39', 'M73 67q8-3 15 3 4-8 15-9-11 5-14 14-6-7-16-8M49 54q6-3 11 1 2-6 10-7-7 4-9 11-6-5-12-5']
] as const

// 海报直接绘制唱片，屏幕上唱片独立滑动，轴心和角度与印刷构图一致。
export function sleeve(c: Ink, year: string, disc: Ink = c) {
  c.save()
  c.translate(250, 165)
  c.rotate(-0.095)
  c.translate(-250, -165)
  c.save()
  c.translate(349, 165)
  if (disc !== c) disc.setTransform(c.getTransform())
  record(disc, year)
  c.restore()

  c.translate(23, 31)
  c.fillStyle = '#071621'
  c.shadowColor = '#050f17b0'
  c.shadowOffsetY = 10
  c.shadowBlur = 23
  c.fillRect(2, 2, 268, 268)
  c.shadowColor = 'transparent'
  for (const [ink, path] of coast) {
    c.fillStyle = ink
    c.fill(new Path2D(path))
  }
  c.fillStyle = '#132f39'
  c.font = 'bold 10px "Segoe UI", sans-serif'
  c.fillText('L I G H T M U S I C', 15, 23)
  c.textAlign = 'right'
  c.font = '600 8px "Segoe UI", sans-serif'
  c.fillText('STEREO', 251, 22)
  c.strokeStyle = '#132f39'
  c.lineWidth = 1
  for (const x of [209, 213]) {
    c.beginPath()
    c.arc(x, 19, 4, 0, tau)
    c.stroke()
  }
  // 固定随机种子，切换模板不改变印刷颗粒。
  grain(c, 268, 268, 8200, 0.85, 17)
  c.fillStyle = '#12303a26'
  c.fillRect(0, 0, 3, 268)
  c.restore()
}

function grain(c: Ink, w: number, h: number, count: number, size: number, seed: number) {
  function random() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let i = 0; i < count; i++) {
    c.fillStyle = i % 2 ? '#ffffff16' : '#080e1a17'
    c.fillRect(random() * w, random() * h, size, size)
  }
}

export function record(c: Ink, year: string) {
  c.save()
  circle(c, 136, '#080f16')
  const wax = c.createConicGradient(-0.35, 0, 0)
  const shades = ['#111820', '#38444a', '#151d24', '#0a121a']
  for (let i = 0; i <= 8; i++) wax.addColorStop(i / 8, shades[i % 4])
  circle(c, 134, wax)
  c.lineWidth = 0.8
  for (let i = 0; i < 33; i++) {
    c.strokeStyle = i === 0 ? '#f2e8ce6b' : i % 8 === 0 ? '#050c12' : '#cdd7c72b'
    c.beginPath()
    c.arc(0, 0, 133 - i * 2.28, 0, tau)
    c.stroke()
  }
  circle(c, 56, '#050e15')
  circle(c, 52, '#f4e8c9')
  circle(c, 49, '#ee5937')
  c.beginPath()
  c.arc(0, 0, 50, 0, Math.PI)
  c.fillStyle = '#f4e8c9'
  c.fill()
  c.textAlign = 'center'
  c.font = 'bold 8px "Segoe UI", sans-serif'
  c.fillText('STEREO', 0, -21)
  c.fillStyle = '#132f39'
  c.font = 'bold ' + (year.length > 4 ? 12 : 21) + 'px "Segoe UI", sans-serif'
  c.fillText(year, 0, 29, 76)
  circle(c, 6, '#f4e8c9')
  circle(c, 4, '#0b151e')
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
    soft = paper ? '#574f40' : vinyl ? '#cdd9d7' : '#dbd6e4'
  const accent = orbit ? '#ffd594' : aurora ? '#95f0e4' : paper ? '#97381e' : vinyl ? '#ffac81' : '#ffb58c'
  c.fillStyle = orbit ? '#180f24' : aurora ? '#0a122a' : vinyl ? '#172832' : paper ? '#f6ead6' : '#10172b'
  c.fillRect(0, 0, 1200, 1600)
  if (orbit) orbits(c, report)
  else if (aurora) auroraArt(c, report)
  else if (vinyl) {
    c.save()
    c.translate(123, 173)
    c.scale(1.91, 1.91)
    sleeve(c, recordStamp(report))
    c.restore()
  } else horizon(c, report, paper)
  // 印刷颗粒仅覆盖插图，避开文字。
  grain(c, 1200, 932, 37500, 1.5, report.year)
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
  if (vinyl) {
    c.textAlign = 'center'
    text(h.span, 600, 181, 32, soft, 1050, '500')
    c.textAlign = 'left'
  } else {
    text(stamp, 64, 304, stamp.length === 4 ? 184 : 96, fg, 580, 'italic')
    text(h.span, 80, 375, 31, fg, 513, '500')
  }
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
      ms === max ? accent : aurora ? '#65669c' : paper ? '#b69972' : vinyl ? '#669d9c' : '#766485'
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
