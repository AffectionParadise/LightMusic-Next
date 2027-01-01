import { useEffect } from 'react'
import type { Shared } from '../../lib/appContract'
import { numberChoice } from '../settings/numberChoice'

export function homeRefreshRow({ s, en, set }: Pick<Shared, 's' | 'en' | 'set'>) {
  return numberChoice(en, 'homeRefreshSeconds', en ? 'Refresh remote devices' : '家庭遥控设备刷新', s.prefs.homeRefreshSeconds,
    [0, 15, 30, 60] as const, n => n ? n + (en ? ' s' : ' 秒') : en ? 'Manual' : '手动',
    homeRefreshSeconds => set({ homeRefreshSeconds }))
}

export function useHomeRefresh(seconds: number, host: string, enabled: boolean) {
  useEffect(() => {
    if (!seconds || !host || !enabled) return
    let timer: number | undefined
    let active = ''
    let closed = false
    const available = () => !closed && document.visibilityState === 'visible' && document.hasFocus()
    function stop() {
      window.clearTimeout(timer)
      const value = active
      active = ''
      if (value) void window.light.send({ type: 'home', action: 'stopSessionPoll', value }).catch(() => {})
    }
    async function poll() {
      if (!available() || active) return
      const value = crypto.randomUUID()
      active = value
      try {
        await window.light.send({ type: 'home', action: 'pollSessions', value })
      } catch {
        // 关闭窗口时桥接可能已经失效。下次只安排读请求，不复用此前的操作。
      } finally {
        if (active === value) {
          active = ''
          schedule()
        }
      }
    }
    function schedule() {
      window.clearTimeout(timer)
      if (!available()) stop()
      else if (!active) timer = window.setTimeout(poll, seconds * 1000)
    }
    window.addEventListener('focus', schedule)
    window.addEventListener('blur', stop)
    document.addEventListener('visibilitychange', schedule)
    schedule()
    return () => {
      closed = true
      stop()
      window.removeEventListener('focus', schedule)
      window.removeEventListener('blur', stop)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [seconds, host, enabled])
}
