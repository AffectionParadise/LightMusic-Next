import { fadeLimits } from '../../../../core/lyricFocus'
import { regularDefaults } from '../../../../shared/regularAppearance'
import { lyricPosition, type Band } from '../../../../core/lyricReading'

// 绝对布局坐标忽略实时弹簧、字形抬升和缩放。offsetParent 也适用注音与嵌套拉丁词组。
function band(el: HTMLElement, list: HTMLElement): Band {
  let top = 0
  for (let node: HTMLElement | null = el; node && node !== list; node = node.offsetParent as HTMLElement | null)
    top += node.offsetTop
  return { top, bottom: top + el.offsetHeight }
}

function currentBand(primary: HTMLElement, list: HTMLElement, body: Band) {
  const lineHeight = parseFloat(getComputedStyle(primary).lineHeight)
  const row = primary.closest<HTMLElement>('.line')!
  const wrapped = body.bottom - body.top > lineHeight * 1.5
  row.toggleAttribute('data-overflow-cue', wrapped)
  if (!wrapped) return body
  const word = primary.querySelector<HTMLElement>('.word[data-front]')
  // 无时标文字或尚未挂载逐词内容的下一段只能从首个可见行定位。
  return word ? band(word, list) : { top: body.top, bottom: body.top + lineHeight }
}

export function positionLyrics(list: HTMLElement, row: HTMLElement, last: HTMLElement, look = regularDefaults) {
  const height = list.clientHeight
  if (!height) return false
  const upcoming = last !== row && !last.classList.contains('now')
  const start = row.querySelector<HTMLElement>('[data-voice="lead"] > div')!
  const end = last === row ? start : last.querySelector<HTMLElement>('[data-voice="lead"] > div')!
  let first = band(start, list)
  let tail = start === end ? first : band(end, list)
  // 预留注音、上浮及亚像素舍入空间。先保护正在唱的组，再考虑即将进入的对唱。
  const regular = list.parentElement?.hasAttribute('data-regular-reader')
  const guard = Math.max(6, Math.ceil(parseFloat(getComputedStyle(start).fontSize) *
    (0.1 * look.lift / 100 + look.shift / 1000 + 0.02)))
  const startGroup = band(start.parentElement!, list)
  const endGroup = start === end ? startGroup : band(end.parentElement!, list)
  if (regular && upcoming && endGroup.bottom - startGroup.top > height - 2 * guard) tail = first
  if (tail.bottom - first.top > height - 16) {
    first = currentBand(start, list, first)
    tail = start === end ? first : currentBand(end, list, tail)
  } else {
    row.removeAttribute('data-overflow-cue')
    last.removeAttribute('data-overflow-cue')
    // 上下边界独立计算。保留已排版的伴唱区域，避免声部进出时反复改锚点。
    const group = tail === first ? startGroup : endGroup
    const bottom = Math.max(group.bottom, tail.bottom)
    const backing = (last === row || tail === first ? row : last).querySelectorAll<HTMLElement>('[data-backing]')
    const whole = backing.length ? band(backing[backing.length - 1], list).bottom : bottom
    if ((regular || (start === end && height <= 220 && start.nextElementSibling)) && bottom - first.top <= height - 4)
      tail = { top: tail.top, bottom: whole - first.top <= height - 2 * guard ? whole : bottom }
  }
  // 下一段合唱即使去掉渐隐也放不下时，先保留当前乐句，新声部唱起后再优先展示。
  if (upcoming && tail.bottom - first.top > height) tail = first
  const duet = row.hasAttribute('data-singer')
  const anchor = (duet ? look.duetAnchor : look.anchor) / 100
  const preferred = row.offsetTop + row.offsetHeight / 2 - height * anchor
  // 即使处于极端位置也为当前句留足空间。
  const margin = Math.min(0.23, anchor, 1 - anchor, look.spacious ? 0.19 : 1)
  const position = lyricPosition(height, preferred, first, tail, margin)
  // 保持原锚点，先回收边距。只有整组无法留在视口内时才挪动歌词。
  const fits = first.top - preferred >= guard && tail.bottom - preferred <= height - guard
  const scroll = regular && fits ? preferred : position.scroll
  const limits = fadeLimits(height, first.top - scroll, tail.bottom - scroll, regular ? guard : 0)
  const tight = tail.bottom - first.top > height * 0.5 ||
    limits.top < height * look.fadeTop / 100 || limits.bottom < height * look.fadeBottom / 100
  list.toggleAttribute('data-tight', tight)
  if (tight && regular) {
    list.style.setProperty('--safe-top', limits.top + 'px')
    list.style.setProperty('--safe-bottom', limits.bottom + 'px')
  } else {
    list.style.removeProperty('--safe-top')
    list.style.removeProperty('--safe-bottom')
  }
  if (tight && !regular) list.style.setProperty('--lyric-fade', position.fade + 'px')
  else list.style.removeProperty('--lyric-fade')
  list.scrollTop = scroll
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
  next.focus({ preventScroll: true })
  const { top, bottom } = band(next, list)
  const height = list.clientHeight
  if (top < list.scrollTop + height * 0.1 || bottom > list.scrollTop + height * 0.8)
    list.scrollTop = top - Math.max(8, (height - (bottom - top)) / 2)
}
