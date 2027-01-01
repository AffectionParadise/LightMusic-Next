import type { VisualOptions } from '../../../shared/visualOptions'

export function noticeMilliseconds(
  duration: VisualOptions['noticeDuration'],
  message?: { kind: string; sourceId?: string; update?: boolean }
) {
  // 更新进度在任务完成后由消息替换，其他加载提示仍遵守原有时限。
  if (message?.kind === 'loading') return message.update ? undefined : 3500
  const long = message?.sourceId || (message?.kind === 'error' && message.update)
  return (long ? 8000 : 3500) * (duration === 'extended' ? 2 : 1)
}

// 只扣除实际可读的时间。解绑事件可能同步送来一次恢复，取消必须早于解绑。
export function noticeTimer(milliseconds: number, dismiss: () => void) {
  let remaining = milliseconds
  let start = performance.now()
  let closed = false
  let paused = false
  function finish() {
    if (closed || paused) return
    closed = true
    dismiss()
  }
  let timer = setTimeout(finish, remaining)
  return {
    pause(next: boolean) {
      if (closed || next === paused) return
      paused = next
      if (paused) {
        clearTimeout(timer)
        remaining = Math.max(0, remaining - (performance.now() - start))
      } else {
        start = performance.now()
        timer = setTimeout(finish, remaining)
      }
    },
    cancel() {
      closed = true
      clearTimeout(timer)
    }
  }
}
