import { bindToastPause } from '../../lib/Interactions'
import { noticeMilliseconds } from '../../lib/noticeTiming'
import type { VisualOptions } from '../../../../shared/visualOptions'
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react'
import { Sparkles } from 'lucide-react'
import catalog from '../../../../shared/catalog.json'
import { Icon } from '../../ui/Controls'
import { Layer } from '../../ui/Popups'
import { iconHint } from '../../ui/Tooltip'
import './foliaNotice.css'

// 含随机切换在内的入口都提交具体样式。按保存样式挂载或从迷你模式返回不算新选择。
export const FoliaNotice = memo(function FoliaNotice({ mode, en, duration }: {
  mode: string; en: boolean; duration: VisualOptions['noticeDuration']
}) {
  const [notice, setNotice] = useState<{ mode: string; effect?: (typeof catalog.styles)[number] }>({ mode })
  const { effect } = notice
  const close = useCallback(() => {
    setNotice(current => current === notice ? { mode: notice.mode } : current)
  }, [notice])
  const card = useRef<HTMLDivElement>(null)
  const line = useRef<SVGPathElement>(null)
  const origin = useRef<HTMLElement | null>(null)

  // 同一帧交接样式与通知，避免先提交上一次选择的卡片。切回相同样式也有独立的归属。
  if (notice.mode !== mode) {
    setNotice({ mode, effect: mode === 'normal' ? undefined : catalog.styles.find((item) => item.id === mode) })
  }

  useLayoutEffect(() => {
    const path = line.current
    const node = card.current
    if (!effect || !path || !node) return
    // 直接用描边计时，悬停、聚焦和替换时无需同步独立计时器。
    const timer = path.animate(
      [{ strokeDashoffset: '0' }, { strokeDashoffset: '100' }],
      { duration: noticeMilliseconds(duration), fill: 'forwards', id: 'folia-countdown' }
    )
    timer.onfinish = close
    const unbind = bindToastPause(node, (paused) => {
      if (paused) timer.pause()
      else if (timer.playState === 'paused') timer.play()
    })
    return () => {
      unbind()
      timer.onfinish = null
      // 共享 Layer 在淡出期间保留卡片。
      if (path.isConnected) timer.commitStyles()
      timer.cancel()
    }
  }, [effect, close])

  function dismiss() {
    if (card.current?.contains(document.activeElement)) origin.current?.focus({ preventScroll: true })
    close()
  }

  return (
    <Layer cssTransition>
      {effect && (
        <div
          ref={card}
          className="toast folia-notice"
          onFocus={(e) => {
            origin.current = e.relatedTarget instanceof HTMLElement ? e.relatedTarget : null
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
