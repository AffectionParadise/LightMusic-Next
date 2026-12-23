import { currentLine, lineEnd, lyricWords, wordProgress } from '../../../../core/lyrics'
import { lyricFamily } from '../../../../shared/fonts'
import { lyricBand, type MovieFormat } from '../../../../shared/lyricMovie'
import type { State } from '../../../../shared/model'

export type CaptionPosition = 'upper' | 'center' | 'lower'
const anchor = { upper: 0.22, center: 0.5, lower: 0.78 }

// The preview and exported frames share a clock and caption geometry. Only the
// painted scanlines cross the bridge. The MOV encoder restores transparent margins.
export function framePainter(
  ctx: CanvasRenderingContext2D,
  s: State,
  accent: string,
  placement: CaptionPosition,
  duration: number
) {
  const { lines, prefs: p } = s
  const { width, height } = ctx.canvas
  const size = Math.min(width * (width > height ? 0.044 : 0.065), height * 0.08)
  const fontFamily = JSON.stringify(lyricFamily(p) || 'Segoe UI') + ', sans-serif'
  const font = '700 ' + size + 'px ' + fontFamily
  const center = height * anchor[placement]
  const top = Math.floor(center - size * 1.75)
  const rows = Math.min(lyricBand(height), Math.ceil(size * 3.85))
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let last = -1,
    words: ReturnType<typeof lyricWords> = [],
    widths: number[] = []
  let captions: { text: string; width: number }[] = []
  function split(text: string) {
    const measure = (text: string) => ctx.measureText(text).width
    const width = ctx.canvas.width * 0.9
    if (measure(text) <= width) return [{ text, width: measure(text) }]
    const chars = Array.from(text)
    let cut = Math.floor(chars.length / 2)
    const nearest = chars.findIndex(
      (c, i) => i >= chars.length * 0.38 && i <= chars.length * 0.62 && /\s|[，、。！？,!?]/.test(c)
    )
    if (nearest >= 0) cut = nearest + 1
    return [chars.slice(0, cut), chars.slice(cut)]
      .map((a) => a.join('').trim())
      .filter(Boolean)
      .map((text) => ({ text, width: measure(text) }))
  }
  function paint(position: number) {
    const time = position + p.offset
    const index = currentLine(lines, time)
    const line = lines[index]
    const next = (lines[index + 1]?.time ?? Infinity) - p.offset
    ctx.clearRect(0, 0, width, height)
    if (!line || !line.text || line.kind === 'instrumental') return { blank: true, until: next }
    const end = lineEnd(lines, index, duration, p.offset)
    if (time >= end) return { blank: true, until: next }
    ctx.font = font
    if (index !== last) {
      words = p.wordByWord ? (p.simulateLyrics ? lyricWords(line, end) : line.words) : []
      widths = words.map((w) => ctx.measureText(w.text).width)
      captions = split(line.text)
      last = index
    }
    const translation = p.translation && line.sub
    const y = center - (captions.length - 1) * size * 0.57 - (translation ? size * 0.35 : 0)
    const fade = Math.min(0.125, (end - line.time) / 3)
    const alpha = Math.max(0, Math.min(1, (time - line.time) / fade, (end - time) / fade))
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.fillStyle = '#ffffff'
    ctx.shadowColor = 'rgba(0,0,0,.65)'
    ctx.shadowBlur = size * 0.12
    ctx.shadowOffsetY = size * 0.04
    const label = (i: number) => ctx.fillText(captions[i].text, width / 2, y + i * size * 1.14, width * 0.9)
    captions.forEach((_, i) => label(i))
    if (translation) {
      ctx.font = '500 ' + size * 0.52 + 'px ' + fontFamily
      ctx.fillText(
        translation,
        width / 2,
        y + size * 1.14 * (captions.length - 1) + size * 1.01,
        width * 0.85
      )
    }
    if (widths.length) {
      const full = widths.reduce((a, b) => a + b, 0)
      const progress =
        widths.reduce((sum, v, i) => sum + v * wordProgress(words, i, time), 0) / Math.max(1, full)
      let sung = captions.reduce((sum, c) => sum + c.width, 0) * progress
      ctx.font = font
      ctx.shadowColor = 'transparent'
      ctx.fillStyle = accent
      captions.forEach((c, i) => {
        const w = Math.min(c.width, width * 0.9)
        if (sung > 0 && c.width > 0) {
          ctx.save()
          ctx.beginPath()
          ctx.rect(
            (width - w) / 2,
            y + (i * 1.14 - 0.75) * size,
            w * Math.min(1, sung / c.width),
            size * 1.5
          )
          ctx.clip()
          label(i)
          ctx.restore()
        }
        sung -= c.width
      })
    }
    ctx.restore()
    const still = !widths.length && alpha === 1
    return { blank: false, until: still ? Math.min(next, end - p.offset - fade) : position }
  }
  return { paint, top, rows }
}

export function exportFrames(
  format: MovieFormat,
  s: State,
  accent: string,
  placement: CaptionPosition,
  start: number,
  duration: number
) {
  const { width, height, fps, frames } = format
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: true, willReadFrequently: true })
  if (!ctx) throw Error('Canvas')
  const { paint, top, rows } = framePainter(ctx, s, accent, placement, duration)
  return (index: number) => {
    const position = start + index / fps
    const { blank, until } = paint(position)
    const repeat = Math.max(1, Math.min(fps, frames - index, Math.floor((until - position) * fps)))
    const rgba = blank
      ? new Uint8Array(0)
      : new Uint8Array(ctx.getImageData(0, top, width, rows).data.buffer)
    return { top, rgba, repeat }
  }
}
