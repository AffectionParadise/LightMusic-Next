import { linear, type RGB } from './artwork'

// 颜色变换只作用于少量色盘端点，纹理像素继续共用原有的线性光查表。
function lab(rgb: RGB): RGB {
  const [r, g, b] = rgb.map(linear)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  ]
}

function channel(value: number) {
  const f = value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055
  return Math.round(255 * Math.min(1, Math.max(0, f)))
}

function fromLab([light, a, b]: RGB): RGB {
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    channel(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    channel(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    channel(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)
  ]
}

export function blendPalette(from: RGB[], to: RGB[], fraction: number): RGB[] {
  if (!from.length || fraction >= 1) return to
  if (!to.length || fraction <= 0) return from
  const t = (1 - Math.cos(Math.PI * fraction)) / 2
  // 流体有七个光斑。按原来的循环顺序补齐不同长度的色盘，切换首尾不会换位。
  return Array.from({ length: 7 }, (_, i) => {
    const a = lab(from[i % from.length]), b = lab(to[i % to.length])
    return fromLab([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t])
  })
}

const luminance = (r: number, g: number, b: number) =>
  0.05 + 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)

function contrast(r: number, g: number, b: number, a: number, fg: RGB, alpha: number) {
  const f = luminance(r + (fg[0] - r) * alpha, g + (fg[1] - g) * alpha, b + (fg[2] - b) * alpha)
  return Math.max(a, f) / Math.min(a, f)
}

export function readingContrast(bg: RGB, fg: RGB, alpha: number) {
  return contrast(...bg, luminance(...bg), fg, alpha)
}

export type Ink = { fg: RGB; alpha: number; target: number }

// 在当前主题的可用亮度区间里找最小局部遮罩。极端自定义字色无法达标时，保留最佳值。
export function readingVeil(bg: RGB, base: RGB, inks: Ink[], applied = 0) {
  let best = 0, bestScore = 0
  function quality(weight: number) {
    const r = bg[0] + (base[0] - bg[0]) * weight
    const g = bg[1] + (base[1] - bg[1]) * weight
    const b = bg[2] + (base[2] - bg[2]) * weight
    const luma = luminance(r, g, b)
    let score = Infinity
    for (const ink of inks) {
      score = Math.min(score, contrast(r, g, b, luma, ink.fg, ink.alpha) / ink.target)
      if (score <= bestScore) break
    }
    return score
  }
  // 整列共用同一遮罩。相邻像素通常已达到要求，保留当前强度即可。
  // 若未达到则完整搜索，避免假定自定义字色的对比度单调变化。
  if (applied > 0 && quality(applied) >= 1) return applied
  for (let step = 0; step <= 22; step++) {
    const weight = step * 0.04
    const score = quality(weight)
    if (score >= 1) return Math.max(applied, weight)
    if (score > bestScore) {
      bestScore = score
      best = weight
    }
  }
  return Math.max(applied, best)
}
