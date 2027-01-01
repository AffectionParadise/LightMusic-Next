import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { IslandAction, IslandLayout } from '../../../../shared/island'
import { bindFont } from '../../../../shared/registerFont'
import { bridge, compact, type View } from './islandClock'
import { islandInputOwnsKey } from './useIslandMove'

export function useIslandSurface({ s, layout, resize }: View & { resize: (layout: IslandLayout) => void }) {
  const { session, prefs: p } = s
  const en = p.language === 'en'
  const { expanded } = layout
  const focus = !compact && layout.focus
  // 改偏好不会打断当前空闲周期，也不能触发退出专注模式时的焦点归还。
  const idleDelay = useRef(p.islandFocusHideMs)
  useLayoutEffect(() => { idleDelay.current = p.islandFocusHideMs }, [p.islandFocusHideMs])
  const root = useRef<HTMLElement>(null)
  const wasExpanded = useRef(false)
  const picker = useRef<HTMLDialogElement>(null)
  // Windows 可能比布局消息提前一帧送达新边界。仅在新尺寸应用请求模式，最终布局及停靠状态由主进程决定。
  const requested = useRef<'focus' | 'portrait' | null>(null)
  useLayoutEffect(() => {
    requested.current = null
    if (compact) return
    const onResize = () => {
      const key = requested.current
      if (key) flushSync(() => resize({ ...layout, [key]: !layout[key] }))
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [layout, resize])
  const act = useCallback((action: IslandAction) => {
    if (action === 'focus' || action === 'portrait') requested.current = action
    bridge.act(action, session)
  }, [session])
  // 静音时修改保存音量不会改变提示。仅在显示值变化时重设退场计时器。
  const value = s.mute ? -1 : s.volume
  const volume = useRef(value)
  const [adjusting, showVolume] = useState(false)
  useLayoutEffect(() => {
    bindFont('island-ui', p.uiFont)
    bindFont('island-lyrics', p.lyricFont)
    document.documentElement.lang = en ? 'en' : 'zh-CN'
  }, [p.uiFont, p.lyricFont, en])
  useEffect(() => {
    if (!compact || volume.current === value) return
    volume.current = value
    showVolume(true)
    const timer = window.setTimeout(() => showVolume(false), 1100)
    return () => window.clearTimeout(timer)
  }, [value])
  useLayoutEffect(() => {
    const el = root.current!
    if (compact && wasExpanded.current && !expanded)
      el.querySelector<HTMLButtonElement>('[data-action="expand"]')?.focus({ preventScroll: true })
    wasExpanded.current = expanded
    if (!focus) return
    let timer: number
    const wake = () => {
      delete el.dataset.idle
      clearTimeout(timer)
      if (!idleDelay.current) return
      timer = window.setTimeout(() => {
        el.dataset.idle = 'true'
      }, idleDelay.current)
    }
    wake()
    window.addEventListener('pointermove', wake)
    window.addEventListener('pointerdown', wake)
    window.addEventListener('keydown', wake)
    el.addEventListener('focusin', wake)
    el.addEventListener('focusout', wake)
    return () => {
      clearTimeout(timer)
      delete el.dataset.idle
      window.removeEventListener('pointermove', wake)
      window.removeEventListener('pointerdown', wake)
      window.removeEventListener('keydown', wake)
      el.removeEventListener('focusin', wake)
      el.removeEventListener('focusout', wake)
      el.querySelector<HTMLButtonElement>('[data-action="focus"]')?.focus()
    }
  }, [focus, expanded])
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (
        islandInputOwnsKey(e) ||
        e.key !== 'Escape' ||
        e.defaultPrevented ||
        e.repeat ||
        picker.current?.open
      )
        return
      if (focus) act('focus')
      else bridge.act(expanded ? 'collapse' : 'close', session)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [act, session, focus, expanded])

  return { root, picker, act, adjusting, focus }
}
