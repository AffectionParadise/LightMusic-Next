import { blendBeats, runWaypoint, type LyricRun } from './lyricRun'
import { regularDefaults } from '../../../../shared/regularAppearance'
import { fitVocalBands, lyricPosition, vocalWindows, type Band } from '../../../../core/lyricReading'

// 绝对布局坐标忽略实时弹簧、字形抬升和缩放。offsetParent 也适用注音与嵌套拉丁词组。
function band(el: HTMLElement, list: HTMLElement): Band {
  let top = 0
  for (let node: HTMLElement | null = el; node && node !== list; node = node.offsetParent as HTMLElement | null)
    top += node.offsetTop
  return { top, bottom: top + el.offsetHeight }
}

// 先找出实际在唱的轨道。罗马音在上、译文单独计时时，进度所在的元素未必是第一行。
function vocalBand(list: HTMLElement, voice: HTMLElement, height: number) {
  const front = voice.querySelector<HTMLElement>('.word[data-front]')
  const track = front?.closest<HTMLElement>('[data-track]') ?? voice.querySelector<HTMLElement>(':scope > div')!
  const full = band(voice, list)
  const text = band(track, list)
  const line = parseFloat(getComputedStyle(track).lineHeight)
  const wrapped = text.bottom - text.top > line * 1.5
  // 无逐字时间时停在首行，允许手动滚动查看余下文字。
  let focus = wrapped && front ? band(front, list) : { top: text.top, bottom: Math.min(text.bottom, text.top + line) }
  if (focus.bottom - focus.top > height) {
    const center = (focus.top + focus.bottom) / 2
    focus = { top: center - height / 2, bottom: center + height / 2 }
  }
  return { full, text, focus, wrapped, track, front }
}

function scope(rows: HTMLElement[], current: HTMLElement, last: HTMLElement) {
  const voices = rows.flatMap(row => Array.from(row.querySelectorAll<HTMLElement>(':scope > .singing')))
  // 两句不可能同时放下时优先进入的主唱。和声独唱期间不让尚未起唱或已经结束的主唱抢走定位。
  const leads = voices.filter(el => el.dataset.voice === 'lead').reverse()
  const backing = voices.filter(el => el.dataset.voice === 'backing').reverse()
  const result = [...leads, ...backing]
  if (!result.length) result.push(current.querySelector<HTMLElement>('[data-voice="lead"]')!)
  if (last !== current && !last.classList.contains('now'))
    result.push(last.querySelector<HTMLElement>('[data-voice="lead"]')!)
  return result
}

function clearWindows(list: HTMLElement) {
  if (!list.hasAttribute('data-vocal-stack')) return
  list.removeAttribute('data-vocal-stack')
  for (const el of list.querySelectorAll<HTMLElement>('[data-vocal-window]')) {
    for (const part of el.querySelectorAll('[data-vocal-visible]')) part.removeAttribute('data-vocal-visible')
    el.removeAttribute('data-vocal-window')
    el.style.removeProperty('--lr-window')
    el.style.removeProperty('--lr-place')
    el.style.removeProperty('--lr-fit')
  }
}

// 只改动正在唱的声部，沿用原字形、时钟、方向、读屏文本与点击行为，无须复制歌词。
function arrangeVoices(
  list: HTMLElement,
  voices: HTMLElement[],
  bands: ReturnType<typeof vocalBand>[],
  rise: number,
  scroll = list.scrollTop
) {
  const active = voices.map((voice, i) => ({ voice, band: bands[i] }))
    .filter(({ voice }) => voice.classList.contains('singing'))
    .sort((a, b) => a.band.full.top - b.band.full.top)
  const windows = vocalWindows(list.clientHeight, active.map(entry => entry.band), rise)
  // 在修改样式前一次读完位置信息。高亮上浮的预留区不能露出上一行的半个字。
  const visible = windows?.map(({ key }, i) => {
    const { track, front, wrapped } = active[i].band
    if (key !== 'focus' || !wrapped || !front) return []
    const baseline = front.offsetTop
    const tolerance = front.offsetHeight / 2
    return Array.from(track.querySelectorAll<HTMLElement>('.word')).filter(word =>
      Math.abs(word.offsetTop - baseline) < tolerance)
  })
  clearWindows(list)
  if (!windows) return
  list.setAttribute('data-vocal-stack', '')
  windows.forEach(({ top, bottom, shift, scale, key }, i) => {
    const { voice, band } = active[i]
    voice.setAttribute('data-vocal-window', key)
    band.track.setAttribute('data-vocal-visible', '')
    for (const word of visible?.[i] ?? []) word.setAttribute('data-vocal-visible', '')
    // 已逐字隐藏相邻行的独唱无需硬裁剪，保留字形边缘的辉光。
    const clip = windows.length === 1 && visible?.[i].length ? 'none' : 'inset(' + top + 'px -1em ' + bottom + 'px)'
    voice.style.setProperty('--lr-window', clip)
    voice.style.setProperty('--lr-place', scroll + shift - band.full.top + 'px')
    voice.style.setProperty('--lr-fit', String(scale))
  })
}

export function positionLyrics(
  list: HTMLElement, row: HTMLElement, last: HTMLElement, rows: HTMLElement[], look = regularDefaults, run?: LyricRun,
  following?: LyricRun, origin?: number, apply = true
) {
  const height = list.clientHeight
  if (!height) return
  const voices = scope(rows, row, last)
  const bands = voices.map(voice => vocalBand(list, voice, height))
  const size = parseFloat(getComputedStyle(voices[0]).fontSize)
  const duet = row.hasAttribute('data-singer')
  const lift = (duet ? 0 : look.shift / 1000) + look.lift / 1000 + look.magnify / 3000
  const clearance = Math.ceil(size * lift)
  const region = fitVocalBands(height, bands, clearance)
  for (const el of rows)
    el.toggleAttribute('data-overflow-cue', bands.some(b => b.wrapped) && !region.complete)
  const anchor = (duet ? look.duetAnchor : look.anchor) / 100
  // 正常乐句保持整行锚点。超高组合按正在唱的内容定位，避免被下方数屏未唱译文推离视口。
  // 多行署名同刻点亮时让整组可见，并靠近组尾。否则下一拍会一次跨过整组。
  const group = row !== last && region.complete && rows.every(el => el.hasAttribute('data-credit'))
  const reference = group ? last : row
  const middle = region.complete && reference.offsetHeight <= height
    ? reference.offsetTop + reference.offsetHeight / 2 : (region.top + region.bottom) / 2
  const preferred = middle - height * anchor
  const margin = Math.min(0.23, anchor, 1 - anchor, look.spacious ? 0.19 : 1)
  // 字形上浮与焦点变换不会改变布局盒。只在空间允许时为它们留出上沿，不能让下沿被挤出视口。
  const room = Math.max(0, height - (region.bottom - region.top))
  const upper = Math.min(room * 0.9, clearance)
  if (voices.length === 1 && region.complete && upper < clearance)
    list.style.setProperty('--lr-shift-limit', upper + 'px')
  else list.style.removeProperty('--lr-shift-limit')
  const visible = { top: region.top - upper, bottom: region.bottom }
  const advance = group ? 'approach' : run
  const next = advance && region.complete ? reference.nextElementSibling : null
  const lead = next?.querySelector<HTMLElement>(':scope > [data-voice="lead"]')
  let waypoint: ReturnType<typeof runWaypoint>
  if (advance && next instanceof HTMLElement && lead && !next.hasAttribute('data-singer')) {
    const nextMiddle = next.offsetTop + next.offsetHeight / 2
    const nextBand = band(lead, list)
    const nextVisible = { top: nextBand.top - clearance, bottom: nextBand.bottom }
    const landing = lyricPosition(height, nextMiddle - height * anchor, nextVisible, nextVisible, margin)
    let pair: { origin: number; end: number } | undefined
    if (origin !== undefined && following && blendBeats(advance, look.duration)) {
      const after = next.nextElementSibling
      const afterVoice = after?.querySelector<HTMLElement>(':scope > [data-voice="lead"]')
      if (after instanceof HTMLElement && afterVoice && !after.hasAttribute('data-singer')) {
        const afterBand = band(afterVoice, list)
        const afterVisible = { top: afterBand.top - clearance, bottom: afterBand.bottom }
        const afterMiddle = after.offsetTop + after.offsetHeight / 2
        const afterLanding = lyricPosition(height, afterMiddle - height * anchor, afterVisible, afterVisible, margin)
        const point = runWaypoint(following, afterMiddle - nextMiddle, height,
          nextMiddle - height * anchor, nextVisible, afterBand, afterLanding.scroll, look.duration)
        if (point) pair = { origin, end: point.goal }
      }
    }
    waypoint = runWaypoint(advance, nextMiddle - middle, height, preferred, visible, nextBand,
      landing.scroll, look.duration, pair)
  }
  const { scroll, fade } = waypoint
    ? {
        scroll: waypoint.goal,
        fade: Math.max(0, Math.min(visible.top - waypoint.goal, height + waypoint.goal - waypoint.nextBottom) - 8)
      }
    : lyricPosition(height, preferred, visible, visible, margin)
  const tight = region.bottom - region.top > height * 0.5 ||
    visible.top - scroll < height * look.fadeTop / 100 ||
    (waypoint?.nextBottom ?? visible.bottom) - scroll > height * (1 - look.fadeBottom / 100)
  list.toggleAttribute('data-tight', tight)
  if (tight) list.style.setProperty('--lyric-fade', fade + 'px')
  else list.style.removeProperty('--lyric-fade')
  if (apply) list.scrollTop = scroll
  if (voices.length > 1 || bands[0].wrapped || list.hasAttribute('data-vocal-stack'))
    arrangeVoices(list, voices, bands, clearance, scroll)
  return { ...visible, passage: waypoint?.passage, scroll }
}

// 方向键仅在阅读器内导航，跳过隐藏占位和重复时间戳按钮。
export function moveReadingFocus(list: HTMLElement, key: string) {
  const bodies = Array.from(list.querySelectorAll<HTMLElement>('.line:not([data-wait]) > .line-body'))
  if (!bodies.length) return
  const current = bodies.indexOf(document.activeElement as HTMLElement)
  const playing = bodies.findIndex((node) => node.classList.contains('singing'))
  const step = key === 'ArrowDown' ? 1 : -1
  const start = current >= 0 ? current : playing
  const index = key === 'End' ? bodies.length - 1 : start < 0 ? 0 : start + step
  const next = bodies[Math.max(0, Math.min(index, bodies.length - 1))]
  // React 提交阅读态前，屏外行仍可能不可聚焦。先解除临时隐藏，首个导航键即可选中目标。
  clearWindows(list)
  next.focus({ preventScroll: true })
  const { top, bottom } = band(next, list)
  const height = list.clientHeight
  if (top < list.scrollTop + height * 0.1 || bottom > list.scrollTop + height * 0.8)
    list.scrollTop = top - Math.max(8, (height - (bottom - top)) / 2)
}
