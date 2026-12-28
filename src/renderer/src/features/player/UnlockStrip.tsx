import { useLayoutEffect, useRef } from 'react'
import { unlockStrip } from '../../../../shared/desktop'
import type { Shared } from '../../lib/appContract'
import { Btn } from '../../ui/Btn'
import { Icon, PlaybackToggleIcon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import './unlockStrip.css'

export function UnlockStrip({ s, en, send }: Shared) {
  const active = !!s.mainClickThrough
  const row = useRef<HTMLDivElement>(null)
  const action = useRef(send)
  useLayoutEffect(() => { action.current = send })
  useLayoutEffect(() => {
    const bar = row.current
    if (!active || !bar) return
    const buttons = () => [...bar.querySelectorAll<HTMLButtonElement>('button:enabled')]
    const focus = requestAnimationFrame(() => buttons()[0]?.focus({ preventScroll: true }))
    function keys(event: KeyboardEvent) {
      if (event.isComposing || event.defaultPrevented) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        action.current({ type: 'mainClickThrough', enabled: false })
      } else if (event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault()
        event.stopPropagation()
        const items = buttons()
        const i = items.findIndex(el => el === document.activeElement)
        items[(i + (event.shiftKey ? -1 : 1) + items.length) % items.length]?.focus()
      }
    }
    window.addEventListener('keydown', keys, true)
    return () => {
      cancelAnimationFrame(focus)
      window.removeEventListener('keydown', keys, true)
      if (bar.contains(document.activeElement) || document.activeElement === document.body)
        document.querySelector<HTMLButtonElement>('header button[aria-haspopup="menu"]')?.focus({ preventScroll: true })
    }
  }, [active])
  const t = (zh: string, english: string) => en ? english : zh
  return <Reveal mode="overlay" className="main-unlock">
    {active && <div ref={row} style={unlockStrip} role="group" aria-label={t('点击穿透控制', 'Click-through controls')}>
      <div className="tool-panel">
        <Btn title={t('解锁主窗口', 'Unlock main window')} hint="Esc" click={() => send({type:'mainClickThrough', enabled:false})}>
          <Icon name="mainUnlock" />
        </Btn>
        <Btn title={t('上一首', 'Previous')} disabled={!s.queue.length} click={() => send({type:'previous'})}>
          <Icon name="previousSolid" />
        </Btn>
        <Btn title={s.playing ? t('暂停','Pause') : t('播放','Play')} click={() => send({type:'toggle'})}>
          <PlaybackToggleIcon playing={s.playing} />
        </Btn>
        <Btn title={t('下一首', 'Next')} disabled={!s.queue.length} click={() => send({type:'next'})}>
          <Icon name="nextSolid" />
        </Btn>
      </div>
    </div>}
  </Reveal>
}
