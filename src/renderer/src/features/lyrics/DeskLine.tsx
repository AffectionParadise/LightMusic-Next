import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { Line } from '../../../../core/lyrics'
import { lyricOffset, linePosition } from '../../../../core/componentMotion'
import { rubyText } from './RubyText'
import { TextLine } from './lyrics'
import './deskLine.css'

export function DeskLine({
  line,
  time,
  end,
  title,
  reduce,
  align,
  page,
  simulate
}: {
  line?: Line
  time: number
  end: number
  title: string
  reduce: boolean
  align: string
  page?: RefObject<((step: number) => boolean) | null>
  simulate: boolean
}) {
  const box = useRef<HTMLDivElement>(null),
    span = useRef<HTMLSpanElement>(null)
  const update = useRef<(at: number) => void>(() => {})
  useLayoutEffect(() => {
    const el = box.current!,
      text = span.current!
    let left = 0,
      last = NaN,
      width = 0,
      visible = 0,
      rtl = false,
      edges: number[] = []
    const move = (at: number) => {
      const ratio = (t: number) => (line && line.time >= 0 ? linePosition(line, end, t, edges) : 0)
      const pos = ratio(at)
      left = page
        ? Math.min(left, Math.max(0, width - visible))
        : lyricOffset(left, width, visible, pos, ratio(at + 0.12), at - last, reduce)
      last = at
      const x = rtl ? Math.max(0, width - visible) - left : left
      text.style.translate = -x + 'px 0'
      text.style.setProperty('--progress', pos * 100 + '%')
      el.style.setProperty('--fade-left', Math.min(18, Math.max(0, x)) + 'px')
      el.style.setProperty('--fade-right', Math.min(18, Math.max(0, width - visible - x)) + 'px')
    }
    update.current = move
    // An untimed line has no advancing clock. Page through it with the same
    // overlap as reduced-motion lyrics before moving to the next line.
    if (page) {
      page.current = (step) => {
        if (!visible || width <= visible) return false
        const next = Math.max(0, Math.min(width - visible, left + step * visible * 0.8))
        if (next === left) return false
        left = next
        move(last)
        return true
      }
    }
    function measure() {
      visible = el.clientWidth
      width = text.offsetWidth
      rtl = getComputedStyle(text).direction === 'rtl'
      el.style.textAlign = width > visible ? 'left' : align
      edges = []
      if (line?.words.length && width > visible) {
        const words = text.querySelectorAll<HTMLElement>('.word')
        const widths = Array.from(words).flatMap((w) => {
          const width = w.getBoundingClientRect().width
          if (!w.dataset.segments) return [width]
          const ends = w.dataset.segments.split(',').map(Number)
          return ends.map((n, i) => width * (n - (ends[i - 1] ?? 0)))
        })
        const total = widths.reduce((a, b) => a + b, 0)
        if (total > 0) {
          edges = [0]
          for (const w of widths) edges.push(edges[edges.length - 1] + w / total)
        }
      }
      const at = Number.isFinite(last) ? last : time
      last = NaN
      move(at)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    observer.observe(text)
    measure()
    return () => {
      observer.disconnect()
      if (page) page.current = null
    }
  }, [line?.text, line?.furigana, line?.time, line?.words, end, align, reduce, simulate, title, page])
  useLayoutEffect(() => update.current(time), [time])
  return (
    <div ref={box} className="desktop-line">
      <span ref={span} dir="auto" className="desk-text">
        {!line ? (
          title
        ) : !line.words.length && simulate && line.time >= 0 && end > line.time ? (
          <span className={line.furigana ? 'word' : 'word sweep'} data-text={line.text}>
            {rubyText(line)}
          </span>
        ) : !line.words.length ? (
          rubyText(line)
        ) : (
          <TextLine line={line} desktopTime={time} reduce={reduce} />
        )}
      </span>
    </div>
  )
}
