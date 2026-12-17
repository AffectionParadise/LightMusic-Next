import type { spectrumTypes } from '../../../../core/spectrum'

type Style = (typeof spectrumTypes)[number]

// Cache gradients with the backing store. All geometry below is in CSS pixels.
export function spectrumPainter(
  el: HTMLCanvasElement,
  mode: Style,
  width: number,
  height: number,
  fade = true
) {
  const g = el.getContext('2d')!
  const css = getComputedStyle(el)
  const ink = css.color
  const colorMode = css.getPropertyValue('--spectrum-mode').trim()
  const accent = colorMode === 'mono' ? ink : css.getPropertyValue('--accent')
  const fg = css.getPropertyValue('--fg')
  const mix = (a: string, b: string, amount: number) => `color-mix(in oklab, ${a} ${amount}%, ${b})`
  const bright = mix(ink, fg, 65)
  const mirror = mode === 'above' || mode === 'mirrorHill' || mode === 'mirrorWave'
  const bars = mode === 'ground' || mode === 'above'
  const smooth = mode === 'curve' || mode === 'wave' || mode === 'mirrorWave'
  const area = mode !== 'line' && mode !== 'curve'
  const base = mirror ? height / 2 : height - 2
  const reach = base - 3
  const gradient = colorMode === 'gradient'
  const end = gradient ? 'oklch(from ' + ink + ' l max(.12, c) calc(h + 105))' : bright
  const body = gradient ? g.createLinearGradient(0, 0, width, 0) : g.createLinearGradient(0, base, 0, 0)
  body.addColorStop(0, mix(ink, 'transparent', gradient ? 85 : bars ? 54 : 8))
  body.addColorStop(0.52, gradient ? mix(ink, end, 50) : mix(ink, 'transparent', bars ? 94 : 65))
  body.addColorStop(1, end)
  const edge = g.createLinearGradient(0, 0, width, 0)
  edge.addColorStop(0, bright)
  edge.addColorStop(0.55, ink)
  edge.addColorStop(1, gradient ? end : mix(ink, accent, 40))
  g.lineCap = 'round'
  g.lineJoin = 'round'

  return (v: Float32Array, peaks: Float32Array | undefined, alpha: number) => {
    g.clearRect(0, 0, width, height)
    if (!alpha) return
    const step = width / v.length
    const span = Math.min(6, step * 0.61)
    const shape = new Path2D()
    const caps = new Path2D()
    const markers = new Path2D()
    let last = 0
    for (let i = 0; i < v.length; i++) {
      const x = (i + 0.5) * step
      const depth = v[i] * reach
      const y = base - depth
      if (bars) {
        if (depth >= 0.6) {
          const radius = Math.min(span / 2, depth / 2)
          shape.roundRect(x - span / 2, y, span, mirror ? 2 * depth : depth, radius)
          if (depth > 2) {
            caps.moveTo(x - span * 0.2, y + 1)
            caps.lineTo(x + span * 0.2, y + 1)
          }
        }
      } else if (i === 0) shape.moveTo(x, y)
      else if (smooth) {
        const mid = x - 0.5 * step
        shape.quadraticCurveTo(x - step, last, mid, (last + y) / 2)
        if (i === v.length - 1) shape.lineTo(x, y)
      } else shape.lineTo(x, y)
      last = y
      if (peaks && peaks[i] > 0.04) {
        const py = base - peaks[i] * reach - 2
        markers.moveTo(x - span * 0.28, py)
        markers.lineTo(x + span * 0.28, py)
      }
    }

    const fill = bars || !area ? shape : new Path2D(shape)
    if (!bars && area) {
      fill.lineTo(width - step / 2, base)
      fill.lineTo(step / 2, base)
      fill.closePath()
    }
    for (let side = 0; side < (mirror ? 2 : 1); side++) {
      if (side) {
        g.save()
        g.translate(0, height)
        g.scale(1, -1)
      }
      if (area) {
        g.fillStyle = fade || gradient ? body : ink
        g.globalAlpha = alpha
        // Floating bars cross the axis. Clip the two halves to avoid doubling opacity.
        if (mode === 'above') {
          g.save()
          g.beginPath()
          g.rect(0, 0, width, base)
          g.clip()
          g.fill(fill)
          g.restore()
        } else g.fill(fill)
      }
      g.strokeStyle = edge
      if (!bars) {
        g.globalAlpha = alpha * 0.17
        g.lineWidth = 5
        g.stroke(shape)
      }
      g.globalAlpha = alpha
      g.lineWidth = bars ? 1.5 : 1.8
      g.stroke(bars ? caps : shape)
      if (peaks) {
        g.strokeStyle = bright
        g.lineWidth = 1.35
        g.stroke(markers)
      }
      if (side) g.restore()
    }
  }
}
