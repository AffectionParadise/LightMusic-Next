import React, { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { syllableProgress } from '../core/wordProgress'
import { captionIntervals } from './captionIntervals'
import './companionCaptions.css'

// 只在行或声部边界更新组件。连续时钟直接推动已有文字，暂停、回跳不依赖动画累计时间。
function progress(word, time, nextStart) {
  if (word.startTime < 0) return 100
  return Math.round(10000 * syllableProgress(word, time, nextStart)) / 100
}

function Cue({ mode, line, index, rows, clock, settings }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const root = ref.current
    // 在每一轨内查找后继，避免下一行或无时间的送假名提前点亮本行末字。
    const syllables = rows.flatMap(r => r.pieces?.map((word, i, pieces) => {
      const next = pieces[i + 1]?.startTime
      return { word, nextStart: next >= 0 ? next : undefined }
    }) ?? [])
    const spans = root.querySelectorAll('[data-syllable]')
    let previous = []
    function paint(time) {
      if (line) {
        const current = line.words.findLast(w => w.startTime <= time) ?? line.words[0]
        const value = String(progress(current ?? line, time))
        if (root.dataset.progress !== value) root.dataset.progress = value
      } else delete root.dataset.progress
      for (let i = 0; i < spans.length; i++) {
        const { word, nextStart } = syllables[i]
        const value = progress(word, time, nextStart)
        if (value !== previous[i]) spans[i].style.setProperty('--progress', value + '%')
        previous[i] = value
      }
    }
    paint(clock.get())
    return clock.on('change', paint)
  }, [line, rows, clock])
  useLayoutEffect(() => {
    const box = ref.current
    const inner = box.firstElementChild
    const fit = () => {
      const ratio = Math.min(1, box.clientHeight / Math.max(inner.offsetHeight, 1),
        box.clientWidth / Math.max(inner.scrollWidth, 1))
      inner.style.transform = ratio < 1 ? 'scale(' + ratio + ')' : ''
    }
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    observer.observe(inner)
    fit()
    return () => observer.disconnect()
  }, [])
  const face = settings.subtitleTheme ?? settings.theme
  return createPortal(
    <div ref={ref} className="lm-captions" data-line={index} data-original={line?.fullText}
      data-mode={mode} data-requested={settings.requested}
      data-shade={settings.subtitleOverlayBackground !== false || undefined}
      style={{
        '--caption-scale': settings.subtitleFontScale ?? 1,
        fontFamily: face.fontFamilyStack || face.fontFamily,
        fontWeight: face.fontWeight || 550,
        opacity: settings.subtitleOverlayOpacity ?? 1
      }}>
      <div>
        {rows.map((row, i) =>
          <div key={i} data-companion={row.track} dir="auto" data-harmony={row.harmony || undefined}
            data-upcoming={row.track === 'next' && settings.subtitleUpcomingLyricsBlur || undefined}>
            {row.pieces?.length ? row.pieces.map((word, j) =>
              <span key={j} data-syllable={j}>{word.text}</span>) : row.text}
          </div>)}
      </div>
    </div>, document.body
  )
}

export function CompanionCaptions({ settings, clock, index }) {
  const { lines, captions, mode } = settings
  const line = lines[index]
  const intervals = useMemo(() => captionIntervals(captions), [captions])
  const subscribe = useMemo(() => fn => clock.on('change', fn), [clock])
  const segment = useSyncExternalStore(subscribe, () => intervals.locate(clock.get()))
  const rows = useMemo(() => intervals.rows(segment, line?.startTime), [intervals, segment, line])
  if (!rows.length) return null
  return <Cue {...{ settings, mode, clock, line, index, rows }} />
}
