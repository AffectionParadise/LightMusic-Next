import type { SceneSource } from '../../../shared/sceneSource'
import { fluid, nebula, palette, linear, type RGB } from '../../../core/artwork'
import type { scenePicture } from '../../../shared/appearance'
export type Settings = ReturnType<typeof scenePicture>
export type Artwork = { image?: HTMLImageElement; colors: RGB[]; pair?: RGB[]; position?: [number, number] }
export const rgb = (str: string): RGB => [1, 3, 5].map((i) => parseInt(str.slice(i, i + 2), 16)) as RGB
const ink = (c: RGB, alpha = 1) => 'rgba(' + c.join(',') + ',' + alpha + ')'
const lighten = (c: RGB, amount: number) => c.map((n) => Math.round(n + (255 - n) * amount)) as RGB
export function surface(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas.getContext('2d', { willReadFrequently: true })!
}
// The main canvas, settings preview and accent share their most recent decode.
let last: { src: string; result: Promise<Artwork> } | undefined
export function sample(src: string) {
  if (last?.src !== src) {
    const result = decode(src)
    last = { src, result }
    result.catch(() => {
      if (last?.result === result) last = undefined
    })
  }
  return last.result
}
async function decode(src: string): Promise<Artwork> {
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.src = src
  await image.decode()
  const g = surface(64, 64)
  g.drawImage(image, 0, 0, 64, 64)
  return { image, ...palette(g.getImageData(0, 0, 64, 64).data) }
}

// Share one palette across the main canvas and the dialog surface. Bound
// concurrency during rapid switches and keep the image path as a fallback.
let theme: { src: string; result: Promise<Artwork> } | undefined
let sampling = false
function themeColors(src: string) {
  if (theme?.src === src) return theme.result
  if (sampling || typeof OffscreenCanvas === 'undefined') return sample(src)
  const result = new Promise<Artwork>((resolve, reject) => {
    const worker = new Worker(new URL('./palette.worker.ts', import.meta.url), { type: 'module' })
    sampling = true
    const stop = (art?: Artwork) => {
      clearTimeout(timer)
      worker.terminate()
      sampling = false
      if (art) resolve(art)
      else reject()
    }
    const timer = setTimeout(stop, 3000)
    worker.onmessage = ({ data }) => stop(data)
    worker.onerror = (event) => {
      event.preventDefault()
      stop()
    }
    worker.onmessageerror = () => stop()
    worker.postMessage(src)
  }).catch(() => {
    if (theme?.result === result) theme = undefined
    return sample(src)
  })
  theme = { src, result }
  return result
}

export async function loadArtwork({
  settings,
  url,
  fallback,
  base,
  accent,
  fg,
  imagePosition
}: SceneSource): Promise<Artwork> {
  if (settings.source === 'solid') return { colors: [rgb(settings.color)] }
  if (settings.source === 'gradient') return { colors: [rgb(base), rgb(accent), rgb(base)] }
  const position = (value: string | undefined): [number, number] => {
    const [x, y] = (value || '50% 50%').split(/\s+/).map((part) => Number.parseFloat(part))
    return [
      Number.isFinite(x) ? Math.max(0, Math.min(100, x)) / 100 : 0.5,
      Number.isFinite(y) ? Math.max(0, Math.min(100, y)) / 100 : 0.5
    ]
  }
  for (const src of new Set([url, fallback])) {
    if (!src) continue
    try {
      const colorsOnly = ['fluid', 'fbm', 'cloud'].includes(settings.texture)
      const art = colorsOnly && src.startsWith('light://theme/') ? await themeColors(src) : await sample(src)
      return { ...art, position: src === fallback ? position(imagePosition) : [0.5, 0.5] }
    } catch {
      // A missing cover can still use the theme image, then its palette.
    }
  }
  return { colors: [rgb(base), rgb(accent), rgb(fg)] }
}

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export const flowing = ['fluid', 'fbm', 'cloud', 'mesh', 'aurora']
// Artwork.java draws in normalized coordinates except for the circular grooves.
export function render(g: Pen, art: Artwork, p: Settings, t: number) {
  const { width: w, height: h } = g.canvas
  const { colors, image } = art,
    dominant = colors[0],
    style = p.texture === 'original' && p.source === 'gradient' ? 'linear' : p.texture
  const first = art.pair?.[0] ?? colors[1] ?? dominant
  const second = art.pair?.[1] ?? colors[2] ?? dominant
  const glow = (x: number, y: number, r: number, c: RGB, a: number) => {
    const gradient = g.createRadialGradient(x, y, 0, x, y, r)
    gradient.addColorStop(0, ink(c, a / 255))
    gradient.addColorStop(1, ink(c, 0))
    g.fillStyle = gradient
    g.fillRect(0, 0, 1, 1)
  }
  if (style === 'fluid' || style === 'fbm' || style === 'cloud') {
    const frame = g.createImageData(w, h)
    if (style === 'fluid') fluid(frame.data, w, h, colors, t * 1.5)
    else nebula(frame.data, w, h, colors, style === 'cloud' ? t * 0.55 : t)
    g.putImageData(frame, 0, 0)
    if (style !== 'cloud') return
  }
  g.save()
  g.scale(w, h)
  if (style === 'cloud') {
    glow(0.4 + 0.25 * Math.sin(t * 0.09), 0.32, 0.9, [255, 255, 255], 134)
    glow(0.8, 0.7 + 0.15 * Math.cos(t * 0.13), 0.75, first, 156)
  } else if (style === 'original' || style === 'soft' || style === 'solid') {
    g.fillStyle = ink(dominant)
    g.fillRect(0, 0, 1, 1)
    if (image && style !== 'solid') {
      const k = Math.max(w / image.width, h / image.height)
      const a = (image.width * k) / w,
        b = (image.height * k) / h
      const [x, y] = art.position || [0.5, 0.5]
      g.drawImage(image, (1 - a) * x, (1 - b) * y, a, b)
    }
    if (style === 'soft') {
      glow(0.18, 0.26, 0.82, lighten(first, 0.45), 170)
      glow(0.8, 0.77, 0.76, second, 155)
    }
  } else {
    const gradient = g.createLinearGradient(0, 0, 1, 1)
    gradient.addColorStop(0, ink(first))
    gradient.addColorStop(1, ink(second))
    g.fillStyle = style === 'radial' ? ink(second) : gradient
    g.fillRect(0, 0, 1, 1)
    if (style === 'radial') glow(0.36, 0.33, 0.86, first, 255)
    if (style === 'mesh') {
      glow(0.25 + 0.2 * Math.sin(0.16 * t), 0.72, 0.75, second, 240)
      glow(0.7, 0.32 + 0.24 * Math.cos(0.21 * t), 0.76, first, 235)
      glow(0.5 + 0.25 * Math.cos(0.2 * t), 0.5, 0.48, dominant, 210)
    }
    if (style === 'aurora') {
      g.fillStyle = 'rgba(4,9,26,.53)'
      g.fillRect(0, 0, 1, 1)
      const ribbon = (color: RGB, phase: number, offset: number) => {
        const a = 0.34 + 0.26 * Math.sin(0.26 * phase + offset),
          b = 0.65 + 0.18 * Math.cos(0.16 * phase + offset)
        g.lineWidth = 0.026
        for (let i = 0; i < 32; i++) {
          const y = i * 0.014
          g.strokeStyle = ink(lighten(color, 0.4), 0.18 * (1 - i / 32) ** 2)
          g.beginPath()
          g.moveTo(-0.1, b - y)
          g.bezierCurveTo(0.43, a - 0.55 - y, 0.53, b + 0.35 - y, 1.1, a - y)
          g.stroke()
        }
      }
      ribbon(first, t, 0)
      ribbon(second, t * 0.75, 2.7)
    }
    if (style === 'vinyl') {
      g.setTransform(1, 0, 0, 1, w * 0.35, h * 0.48)
      const radius = Math.max(w, h) * 0.65
      const circle = (r: number) => {
        g.beginPath()
        g.arc(0, 0, radius * r, 0, 2 * Math.PI)
      }
      g.fillStyle = 'rgba(0,0,0,.395)'
      circle(1)
      g.fill()
      g.strokeStyle = 'rgba(255,255,255,.126)'
      g.lineWidth = Math.max(0.5, w / 1800)
      for (let i = 0; i < 102; i++) {
        circle(0.34 + 0.0064 * i)
        g.stroke()
      }
      g.fillStyle = ink(dominant)
      circle(0.32)
      g.fill()
      g.fillStyle = ink(second)
      circle(0.025)
      g.fill()
    }
  }
  g.restore()
}

const luminance = (color: RGB) =>
  linear(color[0]) * 0.2126 + linear(color[1]) * 0.7152 + linear(color[2]) * 0.0722
// Local, smoothly interpolated readability mask, as in BackgroundReadability.
// Dialog text can have multiple translucent cards and highlights below it.
export const dialogMask = () => surface(32, 24)

function protect(g: Pen, mask: Pen, frame: ImageData, base: RGB, fg: RGB, target: number) {
  const text = luminance(fg) + 0.05
  const { width: w, height: h, data } = frame,
    { width: nx, height: ny } = mask.canvas
  const alpha = mask.createImageData(nx, ny)
  for (let y = 0, k = 0; y < ny; y++)
    for (let x = 0; x < nx; x++, k += 4) {
      let strength = 0
      for (let a = 1; a < 6; a += 2)
        for (let b = 1; b < 6; b += 2) {
          const pos = 4 * (Math.floor(((x + a / 6) * w) / nx) + w * Math.floor(((y + b / 6) * h) / ny))
          while (strength < 0.9) {
            const f = 1 - strength
            const lum =
              0.05 +
              0.2126 * linear(data[pos] * f + base[0] * strength) +
              0.7152 * linear(data[pos + 1] * f + base[1] * strength) +
              0.0722 * linear(data[pos + 2] * f + base[2] * strength)
            if (Math.max(text, lum) >= target * Math.min(text, lum)) break
            strength += 0.06
          }
        }
      alpha.data.set(base, k)
      alpha.data[k + 3] = 255 * strength
    }
  mask.putImageData(alpha, 0, 0)
  g.drawImage(mask.canvas, 0, 0, w, h)
}

export function filters(raw: Pen, out: Pen, mask: Pen, p: Settings, base: RGB, fg: RGB, dialog = false) {
  const { width: w, height: h } = raw.canvas
  const blur = Math.min(w, h) * (p.texture === 'fluid' ? 0.008 + p.blur / 2100 : p.blur / 950)
  // Draw beyond the crop so blur never exposes transparent edges.
  const bleed = blur * 2.5
  out.save()
  out.filter = 'blur(' + blur + 'px) hue-rotate(' + p.hue + 'deg)'
  out.drawImage(raw.canvas, -bleed, -bleed, w + 2 * bleed, h + 2 * bleed)
  out.restore()
  const frame = out.getImageData(0, 0, w, h),
    data = frame.data
  const contrast = 1 + p.contrast / 100,
    sat = p.saturation / 100,
    shade = p.shade / 100
  const offset = 127.5 * (1 - contrast) + (p.brightness - 100) * 2.55
  const warmth = p.temperature * 0.65
  // A low-resolution frame is magnified to fill the window. Keep even old
  // presets with grain enabled below a visible stipple when upscaled.
  const grain = p.grain * Math.min(1, w / 1600)
  let seed = 731
  for (let y = 0, k = 0; y < h; y++) {
    const dy = (2 * y + 1) / h - 1
    for (let x = 0; x < w; x++, k += 4) {
      const grey = (0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2]) * (1 - sat)
      const dist = (((2 * x + 1) / w - 1) ** 2 + dy * dy) * 0.5
      const scale = 1 - (p.vignette / 100) * dist * dist
      if (grain) seed = (Math.imul(1664525, seed) + 1013904223) | 0
      const bias = (grey * contrast + offset) * scale + ((seed >> 16) * grain) / 32768
      const gain = sat * contrast * scale
      data[k] = (data[k] * gain + bias + warmth * scale) * (1 - shade) + base[0] * shade
      data[k + 1] = (data[k + 1] * gain + bias) * (1 - shade) + base[1] * shade
      data[k + 2] = (data[k + 2] * gain + bias - warmth * scale) * (1 - shade) + base[2] * shade
      data[k + 3] = 255
    }
  }
  out.putImageData(frame, 0, 0)
  if (p.adaptive) protect(out, mask, frame, base, fg, dialog ? 7.8 : 5.5)
}
