import type { ListeningReport } from '../../../../core/listening'

export const tau = Math.PI * 2

export type Ink = CanvasRenderingContext2D

export function circle(c: Ink, r: number, fill: string | CanvasGradient) {
  c.fillStyle = fill
  c.beginPath()
  c.arc(0, 0, r, 0, tau)
  c.fill()
}

function gradient(c: Ink, h: number, colors: string[]) {
  const fill = c.createLinearGradient(0, 0, 0, h)
  colors.forEach((v, i) => fill.addColorStop(i / (colors.length - 1), v))
  return fill
}

// 每个时间段提供一个山形控制点，插图和印刷纹理均可复现。
export function horizon(c: Ink, r: ListeningReport, paper: boolean) {
  const colors = paper ? ['#efe7d5', '#f5e6c4', '#f2b987'] : ['#101c3b', '#553964', '#cf695e', '#ffb771']
  c.fillStyle = gradient(c, 680, colors)
  c.fillRect(0, 0, 1200, 689)
  const sun = paper ? '#e36135' : '#fff0b5'
  const glow = c.createRadialGradient(906, 493, 130, 906, 493, 365)
  glow.addColorStop(0, paper ? '#ed754335' : '#ffc08688')
  glow.addColorStop(1, '#ff926000')
  c.fillStyle = glow
  c.fillRect(0, 0, 1200, 680)
  c.save()
  c.translate(906, 493)
  c.lineWidth = 1.5
  c.strokeStyle = paper ? '#a05c4240' : '#ffdfad66'
  for (const radius of [178, 197, 268, 336]) {
    c.beginPath()
    c.arc(0, 0, radius, 0, tau)
    c.stroke()
  }
  circle(c, 147, sun)
  c.restore()
  const max = Math.max(...r.buckets.map((m) => m.ms))
  const y = r.buckets.map((m) => m.ms / max)
  const inks = paper
    ? ['#d9885c', '#b65d3f', '#8e4734', '#642f2b', '#282126']
    : ['#c57273', '#a35063', '#793c5a', '#412c50', '#171d34']
  inks.forEach((color, i) => {
    c.fillStyle = color
    c.beginPath()
    c.moveTo(0, 690)
    for (let x = 0; x <= 1200; x += 2) {
      const z = (x / 1200) * (y.length - 1),
        j = Math.min(y.length - 2, Math.floor(z)),
        k = (1 - Math.cos((z - j) * Math.PI)) / 2
      const month = y[j] * (1 - k) + y[j + 1] * k
      const hills = 42 * Math.sin(x / 177 + i * 1.95) + 20 * Math.sin(x / 70 + i) + 8 * Math.cos(x / 23 + i)
      c.lineTo(x, 560 + i * 31 + (hills - month * 117 + Math.sin(x * 3.1) * 4) * (1 - i * 0.12))
    }
    c.lineTo(1200, 690)
    c.fill()
  })
  const fade = c.createLinearGradient(0, 685, 0, 934)
  fade.addColorStop(0, paper ? '#f8c98e' : '#ec9c78')
  fade.addColorStop(1, paper ? '#f6ead6' : '#10172b')
  c.fillStyle = fade
  c.fillRect(0, 685, 1200, 249)
  for (let i = 0; i < 430; i++) {
    const y = 686 + ((i * 79) % 225)
    const x = 906 + Math.sin(i * 112.3) * (y - 643) * 1.7
    c.fillStyle = i % 3 ? '#fff2b480' : '#7b354231'
    c.fillRect(x, y, 5 + 31 * (1 + Math.sin(i)), 1 + (i % 3))
  }
  c.fillStyle = paper ? '#f6ead6' : '#10172b'
  c.beginPath()
  c.moveTo(0, 711)
  c.quadraticCurveTo(320, 710, 720, 913)
  c.lineTo(1200, 934)
  c.lineTo(0, 934)
  c.fill()
}

// 光轨按所选范围在时间段之间插值。
export function auroraArt(c: Ink, r: ListeningReport) {
  c.fillStyle = gradient(c, 895, ['#070d25', '#26205a', '#133554', '#0a122a'])
  c.fillRect(0, 0, 1200, 895)
  const max = Math.max(...r.buckets.map((b) => b.ms))
  const data = r.buckets.map((b) => b.ms / max)
  c.save()
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 300; i++) {
    const x = (i * 923.43) % 1200,
      y = 120 + ((i * i * 37.753) % 610)
    c.fillStyle = i % 3 ? '#d7ecff77' : '#f9e8bdcc'
    c.fillRect(x, y, i % 15 ? 1.6 : 3, i % 15 ? 1.6 : 3)
  }
  for (let i = 0; i < 160; i++) {
    const t = i / 159
    c.lineWidth = 1.7
    c.strokeStyle = i < 80 ? '#56efd739' : '#bf87ff48'
    c.beginPath()
    for (let x = 0; x <= 1200; x += 3) {
      const p = (x * (data.length - 1)) / 1200,
        j = Math.min(data.length - 2, Math.floor(p))
      const v = data[j] + ((data[j + 1] - data[j]) * (1 - Math.cos((p - j) * Math.PI))) / 2
      const y =
        602 -
        0.16 * x +
        105 * Math.sin(x / 194 - t * 3.4) +
        75 * Math.cos(x / 160 + t * 2) +
        118 * t -
        85 * v
      c.lineTo(x, y)
    }
    c.stroke()
  }
  c.restore()
  c.save()
  c.translate(889, 304)
  for (const radius of [113, 140, 205, 270]) {
    c.strokeStyle = '#dbceff3b'
    c.lineWidth = 1.4
    c.beginPath()
    c.arc(0, 0, radius, 0, tau)
    c.stroke()
  }
  const moon = c.createLinearGradient(0, -90, 0, 95)
  moon.addColorStop(0, '#fff9dc')
  moon.addColorStop(1, '#e6c4ff72')
  circle(c, 89, moon)
  c.restore()
}

export function orbits(c: Ink, r: ListeningReport) {
  const max = Math.max(...r.buckets.map((b) => b.ms))
  c.save()
  c.translate(820, 440)
  const halo = c.createRadialGradient(0, 0, 65, 0, 0, 495)
  halo.addColorStop(0, '#fb9b66')
  halo.addColorStop(0.32, '#933748')
  halo.addColorStop(0.68, '#412240')
  halo.addColorStop(1, '#180f2400')
  circle(c, 495, halo)
  for (let i = 0; i < 600; i++) {
    const x = ((i * 707.1) % 1200) - 820,
      y = ((i * i * 83.13) % 700) - 330
    c.fillStyle = i % 5 ? '#fffad54d' : '#ffd79bcb'
    c.fillRect(x, y, i % 5 ? 1.8 : 3, i % 5 ? 1.8 : 3)
  }
  c.rotate(-0.36)
  const sun = () => {
    const light = c.createRadialGradient(-79, -84, 12, -40, -46, 250)
    light.addColorStop(0, '#fffade')
    light.addColorStop(0.38, '#ffbc74')
    light.addColorStop(0.7, '#e5664c')
    light.addColorStop(1, '#79284c')
    circle(c, 170, light)
  }
  sun()
  c.save()
  c.beginPath()
  c.arc(0, 0, 170, 0, tau)
  c.clip()
  for (let i = -8; i < 9; i++) {
    const bucket = r.buckets[Math.floor(((i + 8) * r.buckets.length) / 17)]
    c.strokeStyle = '#84243536'
    c.lineWidth = 1 + (bucket.ms / max) * 7
    c.beginPath()
    c.ellipse(0, -530 + i * 21, 730, 560, 0, 0, tau)
    c.stroke()
  }
  c.restore()
  for (let j = 0; j < 44; j++) {
    const a = 240 + j * 9,
      b = 58 + j * 2.8
    c.strokeStyle = j % 6 === 0 ? '#ffe597ab' : j % 3 ? '#fea68459' : '#fff2c85c'
    c.lineWidth = j % 9 ? 1.2 : 3
    c.beginPath()
    c.ellipse(0, 0, a, b, 0, 0, Math.PI)
    c.stroke()
    const cut = b >= 170 ? 0 : Math.asin(Math.sqrt((170 * 170 - b * b) / (a * a - b * b)))
    c.beginPath()
    c.ellipse(0, 0, a, b, 0, Math.PI, Math.PI * 1.5 - cut)
    c.stroke()
    c.beginPath()
    c.ellipse(0, 0, a, b, 0, Math.PI * 1.5 + cut, tau)
    c.stroke()
  }
  const n = r.buckets.length
  r.buckets.forEach(({ ms }, i) => {
    const angle = (1 - (i + 0.5) / n) * Math.PI
    c.save()
    c.translate(531 * Math.cos(angle), 149 * Math.sin(angle))
    c.shadowColor = '#ffcc85'
    c.shadowBlur = ms ? 15 : 0
    circle(c, ms ? 4 + Math.sqrt(ms / max) * 10 : 2, ms === max ? '#ffffff' : '#ffe5a8')
    c.restore()
  })
  c.restore()
}
