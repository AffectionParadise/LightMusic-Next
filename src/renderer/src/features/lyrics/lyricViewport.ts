import { regularDefaults } from '../../../../shared/regularAppearance'
import { lyricPosition, type Band } from '../../../../core/lyricReading'

// Absolute layout coordinates ignore the current spring, glyph lift and
// scale. offsetParent also handles ruby text and nested Latin word groups.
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
  // The first visual line is the only known entry point for untimed text
  // or an upcoming part whose words have not mounted yet.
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
  if (tail.bottom - first.top > height - 16) {
    first = currentBand(start, list, first)
    tail = start === end ? first : currentBand(end, list, tail)
  } else {
    row.removeAttribute('data-overflow-cue')
    last.removeAttribute('data-overflow-cue')
    // Protect the whole cue from the fade if its translation can fit.
    if (start === end && height <= 220 && start.nextElementSibling) {
      const group = band(start.parentElement!, list)
      if (group.bottom - group.top <= height - 4) tail = group
    }
  }
  // Do not sacrifice the current phrase to an upcoming duet that cannot
  // fit even without fading. Once it starts the new voice takes precedence.
  if (upcoming && tail.bottom - first.top > height) tail = first
  const duet = row.hasAttribute('data-singer')
  const anchor = (duet ? look.duetAnchor : look.anchor) / 100
  const preferred = row.offsetTop + row.offsetHeight / 2 - height * anchor
  // Leave sufficient room for the active cue, even at extreme positions.
  const margin = Math.min(0.23, anchor, 1 - anchor, look.spacious ? 0.19 : 1)
  const { scroll, fade } = lyricPosition(height, preferred, first, tail, margin)
  const tight = tail.bottom - first.top > height * 0.5 ||
    first.top - scroll < height * look.fadeTop / 100 || tail.bottom - scroll > height * (1 - look.fadeBottom / 100)
  list.toggleAttribute('data-tight', tight)
  if (tight) list.style.setProperty('--lyric-fade', fade + 'px')
  else list.style.removeProperty('--lyric-fade')
  list.scrollTop = scroll
}

// Arrow navigation is local to the reader. Hidden spacers and duplicate
// timestamp buttons never become stops in the roving sequence.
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
