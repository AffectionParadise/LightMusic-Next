export type Channels = [number, number, number]

export function parseHex(input: string): Channels | undefined {
  const digits = input.trim().replace(/^#/, '')
  if (!/^(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(digits)) return
  const value = parseInt(digits.length === 3 ? digits.replace(/./g, '$&$&') : digits, 16)
  return [value >> 16, (value >> 8) & 255, value & 255]
}

export function rgbHex(rgb: Channels) {
  return '#' + rgb.map((n) => n.toString(16).padStart(2, '0')).join('')
}

// HSV uses degrees and percentages. Keep the last hue when crossing the gray axis.
export function rgbToHsv([r, g, b]: Channels, lastHue = 0): Channels {
  const v = Math.max(r, g, b)
  const delta = v - Math.min(r, g, b)
  if (!delta) return [lastHue, 0, (v / 255) * 100]
  const sector = v === r ? (g - b) / delta : v === g ? 2 + (b - r) / delta : 4 + (r - g) / delta
  return [(sector * 60 + 360) % 360, (delta / v) * 100, (v / 255) * 100]
}

export function hsvToRgb([h, s, v]: Channels): Channels {
  const value = (v / 100) * 255
  const channel = (offset: number) => {
    const k = (offset + h / 60) % 6
    return Math.round(value * (1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1))))
  }
  return [channel(5), channel(3), channel(1)]
}
