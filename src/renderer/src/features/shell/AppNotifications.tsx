import { ExternalLink as ActionExternalLink } from 'lucide-react'
import { useLayoutEffect } from 'react'
import { noticeMilliseconds, noticeTimer } from '../../lib/noticeTiming'
import { bindToastPause } from '../../lib/Interactions'
import { barSlots, toggleBarSlot } from '../../../../shared/playerChoices'
import type { Shared } from '../../lib/appContract'
import { Layer, useToastAnchor } from '../../ui/Popups'
import { UpdateAction, UpdateMeter } from '../../ui/UpdateStatus'
import { FavoriteToast } from '../library/Favorites'
import { ToastIcon, type Toast } from '../commands/useCommandFeedback'

type Props = {
  shared: Shared
  main: boolean
  toast?: Toast
  dismiss: () => void
  visit: (favoriteKey: string) => void
}

export function AppNotifications({ shared, main, toast, dismiss, visit }: Props) {
  const { s, en, send, set } = shared
  const p = s.prefs
  const cn = (a: string, b: string) => en ? b : a
  const toastRef = useToastAnchor(toast)
  useLayoutEffect(() => {
    if (!toast) return
    const duration = noticeMilliseconds(p.noticeDuration, toast)
    if (duration === undefined) return
    const timer = noticeTimer(duration, dismiss)
    const node = toastRef.current
    const unbind = node?.querySelector('button, a[href]') ? bindToastPause(node, timer.pause) : undefined
    return () => {
      timer.cancel()
      unbind?.()
    }
    // 仅在消息换代时采样偏好和关闭回调，其他窗口的设置回显不重置剩余时间。
  }, [toast])
  return (
    <>
      {main && !toast && (
        <Layer fullscreen>
          <FavoriteToast
            s={s}
            en={en}
            send={send}
            visit={visit}
          />
        </Layer>
      )}
      {/* Layer 依赖单个条件子项判断退场，新的收藏提示直接接替原位置，避免堆叠。 */}
      {(toast || !s.favoriteNotice) && (
        <Layer fullscreen>
          {toast && (
            <div
              ref={toastRef}
              className="toast"
              data-kind={toast.kind}
              data-update={'update' in toast ? toast.update : undefined}
              role="status"
              aria-atomic="true"
            >
              <span className="toast-icon" aria-hidden="true">
                <ToastIcon toast={toast} />
              </span>
              <span className={toast.kind === 'loading' && toast.update ? 'update-details' : undefined}>
                <span className="toast-message">{toast.message}</span>
                {toast.kind === 'loading' && toast.update && (
                  <UpdateMeter label={toast.message} feedback={s.updateFeedback} en={en} />
                )}
              </span>
              {'update' in toast && toast.update && (
                <UpdateAction feedback={s.updateFeedback} en={en} send={send} toast />
              )}
              {toast.kind === 'error' && toast.update && (
                <button type="button" className="toast-source" onClick={() => send({ type: 'updates' })}>
                  {cn('重试', 'Retry')}
                </button>
              )}
              {'shortcut' in toast && toast.shortcut && <>
                <button className="toast-source" onClick={()=>{
                  if (toast.shortcut && !barSlots(p.barLayout).includes(toast.shortcut))
                    set({barLayout:toggleBarSlot(p.barLayout,toast.shortcut)})
                  dismiss()
                }}>{cn('加入底栏','Add to bar')}</button>
                <button className="toast-source" onClick={dismiss}>{cn('忽略','Dismiss')}</button>
              </>}
              {'sourceId' in toast && toast.sourceId && (
                <button
                  type="button"
                  className="toast-source"
                  onClick={() => {
                    if (toast.sourceId) send({ type: 'sourcePage', id: toast.sourceId })
                    dismiss()
                  }}
                >
                  <ActionExternalLink size={15} aria-hidden="true" className="action-symbol" />
                  {toast.kind === 'playback'
                    ? cn('到原站收听', 'Listen on site')
                    : cn('打开官网', 'Open website')}
                </button>
              )}
            </div>
          )}
        </Layer>
      )}
    </>
  )
}
