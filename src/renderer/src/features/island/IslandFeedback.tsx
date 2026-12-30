import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { IslandLayout } from '../../../../shared/island'
import { send } from './useIslandMove'

export function IslandFeedback({ layout, en }: { layout: IslandLayout; en: boolean }) {
  const cn = (zh: string, english: string) => en ? english : zh
  const quick = (
    kind: 'keep' | 'revert' | 'return' | 'follow' | 'retry' | 'main' | 'undo',
    label: string
  ) => <button onClick={() => send({ kind })}>{label}</button>
  const feedbackKey = layout.failed
    ? 'retry'
    : layout.found
      ? 'found'
      : layout.back
        ? 'back'
        : layout.notice
  const feedback = layout.failed ? (
    <>
      {cn('保存失败', 'Save failed')}
      {quick('retry', cn('重试', 'Retry'))}
    </>
  ) : layout.found ? (
    <>
      {cn('已移到这里', 'Moved here')}
      {quick('keep', cn('保留此位置', 'Keep'))}
      {quick('revert', cn('还原', 'Restore'))}
    </>
  ) : layout.back ? (
    quick('return', cn('返回原屏', 'Return to display'))
  ) : layout.notice === 'undo' && layout.undo ? (
    <>
      {cn('位置已调整', 'Moved')}
      {quick('undo', cn('撤销', 'Undo'))}
    </>
  ) : layout.notice === 'small' ? (
    quick('main', cn('在主窗口查看', 'Open main window'))
  ) : layout.notice === 'independent' && !layout.locked ? (
    <>
      {cn('卡片已独立放置', 'Card placed')}
      {quick('follow', cn('重新跟随', 'Follow'))}
    </>
  ) : null
  return feedback && (
    <FeedbackBanner key={feedbackKey} persistent={feedbackKey === 'retry' || feedbackKey === 'small'}>
      {feedback}
    </FeedbackBanner>
  )
}

function FeedbackBanner({ persistent, children }: { persistent: boolean; children: ReactNode }) {
  const [dismissed, dismiss] = useState(false)
  const banner = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (persistent) return
    const el = banner.current
    if (!el) return
    // 到时若仍悬停或持有键盘焦点，等两者都离开后再收起。
    let expired = false
    const hide = () => {
      if (expired && el === banner.current && !el.matches(':focus-within,:hover')) dismiss(true)
    }
    const timer = setTimeout(() => {
      expired = true
      hide()
    }, 5500)
    const blur = () => queueMicrotask(hide)
    el.addEventListener('focusout', blur)
    el.addEventListener('pointerleave', hide)
    return () => {
      clearTimeout(timer)
      el.removeEventListener('focusout', blur)
      el.removeEventListener('pointerleave', hide)
    }
  }, [persistent])
  return !dismissed ? (
    <div ref={banner} className="island-feedback" role="status">{children}</div>
  ) : null
}
