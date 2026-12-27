// Original LightMusic stages. All motion is a function of the host lyric clock.
export const label = (zh, en) => ({ 'zh-CN': zh, en })
export function choice(key, zh, en, items) {
  return {
    key,
    type: 'select',
    label: label(zh, en),
    options: items.map(([value, cn, english]) => ({ value, label: label(cn, english) })),
    defaultValue: items[0][0]
  }
}

const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(value, high))
const ease = (t) => t * t * (3 - 2 * t)
const fraction = (now, start, end) => clamp((now - start) / Math.max(0.001, end - start))
const clusters = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

// Preserve real word times. A plain line or a title gets a proportional timeline
// using the same word boundaries as the built-in stages.
function timedWords(line, lyrics) {
  const text = line.fullText
  if (line.words.length > 1 && line.words.map((w) => w.text).join('') === text) return line.words
  const duration = (line.endTime - line.startTime) / Math.max(1, text.length)
  return lyrics.segmentWords(line).map(({ segment, index }) => ({
    text: segment,
    startTime: line.startTime + duration * index,
    endTime: line.startTime + duration * (index + segment.length)
  }))
}

export function compose(pen, line, lyrics, theme, width, size, layout) {
  const rows = [{ width: 0, words: [] }]
  const words = []
  const ranges = lyrics.buildWordColorRanges(line.fullText, theme.wordColors)
  let offset = 0
  let cursor = 0
  function append(text, length, start, end) {
    let row = rows.at(-1)
    if (row.words.length && row.width + length > width) {
      row = { width: 0, words: [] }
      rows.push(row)
    }
    if (text.trim()) {
      while (cursor < ranges.length && ranges[cursor].endOffset <= offset) cursor++
      const mark = ranges[cursor]
      const color = mark && mark.startOffset < offset + text.length ? mark.color : theme.accentColor
      const word = { text, start, end, color, width: length, x: row.width, row: rows.length - 1 }
      words.push(word)
      row.words.push(word)
    }
    if (row.words.length) row.width += length
    offset += text.length
  }
  for (const { text, startTime, endTime } of timedWords(line, lyrics)) {
    const length = pen.measureText(text).width
    if (length <= width) {
      append(text, length, startTime, endTime)
      continue
    }
    // Wrap long unbroken words without cutting joined characters or combining marks.
    const step = (endTime - startTime) / text.length
    for (const { segment, index } of clusters.segment(text)) {
      const start = startTime + step * index
      append(segment, pen.measureText(segment).width, start, start + step * segment.length)
    }
  }
  if (!words.length) return null
  if (!rows.at(-1).words.length) rows.pop()
  rows.forEach((row, i) => {
    const gap = width - row.width
    const indent = layout === 'offset' ? (i % 2 ? gap : 0) : layout === 'flush' ? 0 : gap / 2
    row.x = indent - width / 2
    for (const word of row.words) word.x += row.x
  })
  return { rows, words, size }
}

// The camera slides into each word and holds during sustained notes. A seek
// can jump directly to its target without replaying any earlier keyframes.
export function focus(words, time, moving, smoothing = 0.18) {
  let low = 0
  let high = words.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (words[mid].start <= time) low = mid + 1
    else high = mid
  }
  const current = words[Math.max(0, low - 1)]
  const previous = words[low - 2] ?? current
  const span = Math.min(smoothing, (current.end - current.start) * 0.6)
  const t = moving ? ease(fraction(time, current.start, current.start + span)) : 1
  const mix = (key) => previous[key] + (current[key] - previous[key]) * t
  return { current, previous, t, x: mix('x'), width: mix('width'), row: mix('row') }
}

function dial(pen, radius, progress, theme) {
  pen.save()
  pen.strokeStyle = theme.accentColor
  pen.globalAlpha *= 0.28
  pen.lineWidth = radius * 0.007
  for (const r of [0.74, 0.82, 0.84]) {
    pen.beginPath()
    pen.arc(0, 0, r * radius, 0, Math.PI * 2)
    pen.stroke()
  }
  pen.rotate(progress * 0.7)
  pen.beginPath()
  for (let i = 0; i < 72; i++) {
    pen.rotate(Math.PI / 36)
    pen.moveTo(radius * (i % 6 ? 0.94 : 0.88), 0)
    pen.lineTo(radius, 0)
  }
  pen.stroke()
  pen.restore()
}

function draw(pen, scene, time, visibility, entry) {
  const { width, height, settings, theme, line, poster, index, type, motion, font } = scene
  const { size, rows, words } = type
  const pitch = size * (poster ? 1.18 : 1.55)
  const progress = fraction(time, line.startTime, line.endTime)
  const point = focus(words, time, motion > 0)
  const center = point.x + point.width / 2
  // A still frame gets no subsequent clock ticks to scroll the other rows into view.
  const fit = motion ? 1 : Math.min(1, (height * 0.61) / (rows.length * pitch))
  const visible = motion ? Math.max(1, Math.floor((height * 0.61) / pitch)) : rows.length
  const edge = (Math.min(visible, rows.length) - 1) / 2
  const anchor = clamp(point.row, edge, rows.length - 1 - edge)
  const strength = poster ? motion * (settings.travel / 100) : motion
  const direction = index % 2 ? 1 : -1
  const travel = (progress - 0.5) * direction * strength
  const zoom = poster && settings.camera === 'push' ? 1 + (progress - 0.5) * 0.16 * strength : 1
  const follow = settings.movement === 'follow'
  const pan = poster
    ? settings.camera === 'pan'
      ? width * 0.12 * travel
      : 0
    : follow
      ? -center * 0.2 * motion
      : 0
  pen.save()
  pen.font = font
  pen.globalAlpha = visibility
  pen.translate(width * 0.5 + pan, height * 0.46 + entry * size * 0.55)
  pen.scale(zoom, zoom)
  if (poster && settings.orbit) {
    pen.save()
    pen.translate(width * 0.19 * direction, 0)
    dial(pen, Math.min(width * 0.2, height * 0.33), progress * strength, theme)
    pen.restore()
  }
  pen.scale(fit, fit)
  if (poster && settings.layout === 'offset') pen.transform(1, -0.06, 0, 1, 0, 0)
  const first = Math.max(0, Math.floor(anchor - edge))
  const last = Math.min(rows.length - 1, Math.ceil(anchor + edge))
  for (let i = first; i <= last; i++) {
    const row = rows[i]
    const y = (i - anchor) * pitch
    const alpha = visibility * clamp(1 + edge - Math.abs(i - anchor))
    if (poster) {
      pen.globalAlpha = alpha * 0.86
      pen.fillStyle = theme.accentColor
      pen.fillRect(row.x - size * 0.21, y - size * 0.42, size * 0.08, size * 0.84)
    }
    for (const word of row.words) {
      const amount = word === point.current ? point.t : word === point.previous ? 1 - point.t : 0
      const wave = settings.movement === 'wave' ? Math.cos((word.x - center) / size) * 0.1 : 0
      const baseline = poster ? y : y - size * (amount * 0.12 + wave) * motion
      const sung = fraction(time, word.start, word.end)
      const highlight = !poster || settings.highlight
      pen.globalAlpha = alpha * (highlight && !sung ? 0.62 : 1)
      pen.fillStyle = theme.primaryColor
      pen.fillText(word.text, word.x, baseline)
      if (highlight && sung > 0 && (poster || amount > 0)) {
        pen.save()
        pen.globalAlpha = alpha * (poster ? 1 : amount)
        pen.fillStyle = word.color
        if (sung < 1) {
          pen.beginPath()
          pen.rect(word.x, baseline - size, word.width * sung, size * 2)
          pen.clip()
        }
        pen.fillText(word.text, word.x, baseline)
        pen.restore()
      }
    }
  }
  if (!poster && settings.underline) {
    pen.globalAlpha = visibility
    pen.fillStyle = point.current.color
    pen.beginPath()
    const part = fraction(time, point.current.start, point.current.end)
    const track = Math.min(size * 1.6, point.width)
    const left = point.x + (point.width - track) * part
    pen.roundRect(left, (point.row - anchor) * pitch + size * 0.53, track, size * 0.065, size * 0.033)
    pen.fill()
  }
  pen.restore()
}

export function mountType(container, ctx, folium, style) {
  const poster = style === 'poster'
  const canvas = document.createElement('canvas')
  canvas.dataset.motion = style
  canvas.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none'
  const pen = canvas.getContext('2d')
  if (!pen) throw Error('Canvas 2D unavailable')
  container.append(canvas)
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  let scene, previous
  function paint() {
    pen.save()
    pen.resetTransform()
    pen.clearRect(0, 0, canvas.width, canvas.height)
    pen.restore()
    if (!scene) return
    const now = ctx.lyricTime.get()
    const { line, motion } = scene
    const duration = Math.min(0.2, (line.endTime - line.startTime) * 0.25)
    const t =
      motion && line.renderHints?.lineTransitionMode !== 'none'
        ? ease(fraction(now, line.startTime, line.startTime + duration))
        : 1
    if (previous && t < 1) draw(pen, previous, now, 1 - t, -t)
    draw(pen, scene, now, previous ? t : 1, 1 - t)
  }
  function refresh() {
    const index = ctx.staticLineIndex ?? ctx.getLineIndex()
    const line = ctx.lines[index]
    const display = ctx.getDisplay()
    const settings = ctx.getSettings()
    const theme = ctx.getTheme()
    const width = container.clientWidth
    const height = container.clientHeight
    const ratio = Math.min(devicePixelRatio, 2, 4096 / Math.max(1, width, height))
    const w = Math.round(width * ratio)
    const h = Math.round(height * ratio)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    if (scene?.index !== index) previous = scene?.index === index - 1 ? scene : null
    if (previous?.width !== width || previous?.height !== height) previous = null
    scene = null
    if (line?.fullText && display.showText && w && h) {
      const size = Math.min(width * (poster ? 0.108 : 0.082), height * 0.145) * display.lyricsFontScale
      pen.setTransform(ratio, 0, 0, ratio, 0, 0)
      const weight = folium.theme.resolveFontWeight(theme, poster ? 900 : 700)
      pen.font = weight + ' ' + size + 'px ' + folium.theme.resolveFontStack(theme)
      pen.textBaseline = 'middle'
      const type = compose(
        pen,
        line,
        folium.lyrics,
        theme,
        width * (poster ? 0.68 : 0.73),
        size,
        settings.layout
      )
      const still = ctx.staticMode || reduce.matches
      const motion = still ? 0 : theme.animationIntensity === 'calm' ? 0.55 : 1
      if (type)
        scene = { width, height, settings, theme, line, poster, index, type, motion, font: pen.font }
    }
    paint()
  }
  const observer = new ResizeObserver(refresh)
  observer.observe(container)
  reduce.addEventListener('change', refresh)
  document.fonts.addEventListener('loadingdone', refresh)
  const changed = ctx.onChange(refresh)
  const timed = ctx.staticMode ? undefined : ctx.onLyricTime(paint)
  refresh()
  return () => {
    observer.disconnect()
    document.fonts.removeEventListener('loadingdone', refresh)
    reduce.removeEventListener('change', refresh)
    changed()
    timed?.()
    canvas.remove()
  }
}
