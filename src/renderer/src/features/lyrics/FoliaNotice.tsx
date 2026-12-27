import { memo, useLayoutEffect, useRef, useState } from 'react'
import { Sparkles } from 'lucide-react'
import catalog from '../../../../shared/catalog.json'
import { Icon } from '../../ui/Controls'
import { Layer } from '../../ui/Popups'
import { iconHint } from '../../ui/Tooltip'
import './foliaNotice.css'

// All entry points, including shuffle, commit a concrete style. Mounting with
// a saved style or returning from the mini player is not a new selection.
export const FoliaNotice = memo(function FoliaNotice({ mode, en }: { mode: string; en: boolean }) {
  const previous = useRef(mode)
  const [effect, show] = useState<(typeof catalog.styles)[number]>()
  const card = useRef<HTMLDivElement>(null)
  const line = useRef<SVGPathElement>(null)
  const countdown = useRef<Animation | null>(null)
  const origin = useRef<HTMLElement | null>(null)

  useLayoutEffect(() => {
    if (previous.current === mode) return
    previous.current = mode
    show(mode === 'normal' ? undefined : catalog.styles.find((item) => item.id === mode))
  }, [mode])

  useLayoutEffect(() => {
    const path = line.current
    if (!effect || !path) return
    // The stroke is the clock. Hover, focus and replacement never have to
    // reconcile a separate timeout with the painted position.
    const timer = path.animate(
      [{ strokeDashoffset: '0' }, { strokeDashoffset: '100' }],
      { duration: 3500, fill: 'forwards', id: 'folia-countdown' }
    )
    countdown.current = timer
    if (card.current?.matches(':hover, :focus-within')) timer.pause()
    timer.onfinish = () => show(undefined)
    const resume = () => {
      if (!card.current?.matches(':focus-within') && timer.playState === 'paused') timer.play()
    }
    window.addEventListener('folia-pointer', resume)
    return () => {
      window.removeEventListener('folia-pointer', resume)
      timer.onfinish = null
      countdown.current = null
      // The shared Layer retains the card while it fades out.
      if (path.isConnected) timer.commitStyles()
      timer.cancel()
    }
  }, [effect])

  function dismiss() {
    if (card.current?.contains(document.activeElement)) origin.current?.focus({ preventScroll: true })
    show(undefined)
  }

  return (
    <Layer cssTransition>
      {effect && (
        <div
          ref={card}
          className="toast folia-notice"
          onMouseEnter={() => countdown.current?.pause()}
          onMouseLeave={(e) => {
            if (!e.currentTarget.matches(':focus-within')) countdown.current?.play()
          }}
          onFocus={(e) => {
            origin.current = e.relatedTarget instanceof HTMLElement ? e.relatedTarget : null
            countdown.current?.pause()
          }}
          onBlur={(e) => {
            if (!e.currentTarget.matches('html:not([data-stage-pointer]) :hover')) countdown.current?.play()
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
            e.preventDefault()
            e.stopPropagation()
            dismiss()
          }}
        >
          <span className="folia-notice-mark" aria-hidden="true">
            <Sparkles size={20} strokeWidth={1.8} />
            <svg className="folia-notice-ring" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="1" y="1" width="46" height="46" rx="14" opacity=".16" />
              <path ref={line} pathLength="100" strokeDasharray="100" strokeLinecap="round"
                d="M24 1H33A14 14 0 0 1 47 15V33A14 14 0 0 1 33 47H15A14 14 0 0 1 1 33V15A14 14 0 0 1 15 1Z" />
            </svg>
          </span>
          <span className="folia-notice-copy" role="status" aria-atomic="true">
            <strong>{en ? 'Lyrics' : '歌词'}</strong>
            <span>{en ? 'Switched to ' + effect.en : '已切换到' + effect.zh}</span>
          </span>
          <button type="button" className="btn" {...iconHint(en ? 'Dismiss lyric notification' : '关闭歌词提示')}
            onClick={dismiss}>
            <Icon name="close" size={15} />
          </button>
        </div>
      )}
    </Layer>
  )
})
