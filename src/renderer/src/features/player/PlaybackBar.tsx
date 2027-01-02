import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { BarStyle } from '../../../../shared/appearance'
import { Reveal } from '../../ui/Disclosure'
import { BarSurface } from './BarSurface'

type Mode = 'full' | 'compact' | 'sidebar'

// 三种布局共用已挂载控件。切换前测量实时位置，含尚未完成的反向移动。
export function PlaybackBar({
  mode,
  corners,
  finish,
  lightTheme,
  powerSave,
  autoHide,
  idleMs,
  cursor, persist, lift, layout, hideTools, move, en, expandedTools,
  reduce,
  children
}: {
  mode: Mode
  corners: string
  finish: BarStyle
  lightTheme: boolean
  powerSave: boolean
  autoHide: boolean
  idleMs: number
  cursor: string
  persist: boolean
  lift: number
  move: (value:number)=>void
  en:boolean
  expandedTools?:ReactNode
  layout: string
  hideTools: boolean
  reduce: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLElement>(null)
  const idleDelay = useRef(idleMs)
  // 下次活动才采用新时长，不重置已经开始的等待，也不唤醒已隐藏的控件。
  useLayoutEffect(() => { idleDelay.current = idleMs }, [idleMs])
  const animations = useRef<Animation[]>([])
  const grip = useRef<HTMLButtonElement>(null)
  const [expanded,expand] = useState(false)
  const canExpand = mode === 'compact' && !!expandedTools
  const [preview,previewLift] = useState<number>()
  const drag = useRef<{y:number; lift:number; id:number; value?:number} | null>(null)
  const [pending,commit] = useState<number>()
  const visibleLift = preview ?? pending ?? lift
  function requestLift(to:number) {
    commit(to)
    move(to)
  }
  useLayoutEffect(()=>{
    if(pending===undefined)return
    if(lift===pending){commit(undefined);return}
    // 保持终点直至设置确认，写入被拒时返回原位置。
    const rollback=window.setTimeout(()=>commit(undefined),600)
    return ()=>window.clearTimeout(rollback)
  },[lift,pending])
  const clamp = (n:number) => Math.min(2048, Math.floor(window.innerHeight / 2), Math.max(0, Math.round(n)))
  function cancel() {
    drag.current = null
    previewLift(undefined)
  }
  useLayoutEffect(()=>{
    const stop = () => { cancel(); expand(false) }
    stop()
    const escape = (e:KeyboardEvent) => {
      if (e.key !== 'Escape' || !drag.current) return
      e.stopPropagation()
      e.preventDefault()
      cancel()
      grip.current?.focus({preventScroll:true})
    }
    window.addEventListener('blur',stop)
    window.addEventListener('keydown',escape,true)
    return ()=>{
      window.removeEventListener('blur',stop)
      window.removeEventListener('keydown',escape,true)
    }
  },[mode,hideTools])
  const label = canExpand
    ? (expanded ? (en ? 'Collapse controls' : '收起控制栏') : (en ? 'Expand controls' : '展开控制栏'))
    : en ? 'Move playback bar' : '移动播放栏'
  const hint = en ? 'Drag or use ↑ / ↓ to move. Esc cancels.' : '拖动或按 ↑ / ↓ 移动，Esc 取消。'
  useLayoutEffect(() => {
    const fade = autoHide && mode === 'compact' && !expanded
    if (!fade && cursor!=='idle') return
    const bar = ref.current!
    const controller = new AbortController()
    let timer: number
    const root = bar.parentElement!
    const pressed = new Set<number>()
    const wake = (event?: Event) => {
      delete root.dataset.idleCursor
      if (bar.hasAttribute('data-idle')) delete bar.dataset.idle
      clearTimeout(timer)
      if (event?.type === 'blur') pressed.clear()
      if (event instanceof PointerEvent) {
        if (event.type === 'pointerdown') pressed.add(event.pointerId)
        else if (!event.buttons || event.type === 'pointercancel') pressed.delete(event.pointerId)
      }
      if (pressed.size) return
      timer = window.setTimeout(() => {
        // Esc 将焦点还给独立的 Folia 入口。入口空闲时仍可见，指针移走后不能让播放栏常驻。
        if (bar.matches('html:not([data-stage-pointer]) :hover, [data-list-keys] :has(:focus-visible), :has(.exact-editor, :active)') ||
            document.querySelector('.popup-menu, .exact-editor, button:active, input:active, input:focus-visible, textarea:focus-visible')) return
        if (fade) bar.dataset.idle = ''
        if (cursor === 'idle' || (cursor === 'bar' && fade)) root.dataset.idleCursor = ''
      }, fade ? idleDelay.current : 2600)
    }
    for (const event of ['pointermove', 'pointerdown', 'pointerup', 'pointercancel', 'keydown', 'focusin', 'focusout', 'wheel', 'folia-activity'])
      window.addEventListener(event, wake, { signal: controller.signal, capture: true })
    window.addEventListener('blur', wake, { signal: controller.signal })
    bar.addEventListener('pointerleave', wake, { signal: controller.signal })
    wake()
    return () => {
      controller.abort()
      clearTimeout(timer)
      delete bar.dataset.idle
      delete root.dataset.idleCursor
    }
  }, [autoHide, mode,expanded,cursor])
  useLayoutEffect(() => {
    const bar = ref.current!
    const volume = bar.querySelector<HTMLElement>('.volume')
    const speaker = volume?.querySelector<HTMLButtonElement>('.btn')
    if (!volume || !speaker || mode === 'sidebar') return
    const controller = new AbortController()
    const options = { signal: controller.signal }
    const show = () => {
      delete volume.dataset.dismissed
    }
    const dismiss = () => {
      if (volume.contains(document.activeElement)) speaker.focus({ preventScroll: true })
      volume.dataset.dismissed = ''
    }
    volume.addEventListener(
      'pointerenter',
      () => {
        // 扬声器上方关闭菜单不能再打开第二个浮层。
        if (document.querySelector('.popup-menu')) volume.dataset.dismissed = ''
        else show()
      },
      options
    )
    volume.addEventListener('pointerdown', show, options)
    volume.addEventListener('focusin', show, options)
    volume.addEventListener(
      'pointerleave',
      (event) => {
        // 鼠标拖动后焦点可能留在滑块，指针移出不能关闭编辑器或打断键盘导航。
        if (event.pointerType === 'mouse' && !volume.querySelector(':focus-visible, .exact-editor'))
          dismiss()
      },
      options
    )
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Tab' && document.activeElement === speaker) show()
        if (
          event.key !== 'Escape' ||
          event.isComposing ||
          bar.inert ||
          volume.querySelector('.exact-editor') ||
          !volume.querySelector('output')?.offsetWidth ||
          volume.hasAttribute('data-dismissed') ||
          document.querySelector('.popup-menu')
        )
          return
        event.preventDefault()
        event.stopPropagation()
        dismiss()
      },
      { ...options, capture: true }
    )
    return () => {
      controller.abort()
      show()
    }
  }, [mode,layout,hideTools])
  useLayoutEffect(() => {
    const bar = ref.current!
    const root = bar.parentElement!
    const slot = root.querySelector<HTMLElement>('.bar-slot')
    const motions = animations.current
    const groups = Array.from(
      bar.querySelectorAll<HTMLElement>(
        '[data-group], .progress, .volume, .rate-button, .quality-trigger, .cover-trigger, .queue-trigger, .dock-card'
      )
    )
    const old = bar.dataset.mode
    const animate = old && old !== mode && !reduce
    const from = animate ? groups.map((el) => el.getBoundingClientRect()) : []
    const glassStyle = getComputedStyle(groups[0])
    const opacity = Number(glassStyle.opacity)
    const radius = parseFloat(glassStyle.borderTopLeftRadius)
    const cancel = () => {
      for (const a of motions) a.cancel()
      motions.length = 0
      delete bar.dataset.moving
    }
    cancel()
    bar.dataset.mode = mode
    bar.classList.toggle('sidecontrols', mode === 'sidebar')
    const position = () => {
      const height = root.clientHeight
      // 即使工具架收起也预留标题栏、舞台短提示、展开工具、间距和底部留白。
      const stageSpace = 40 + 48 + 48 + 12 + 16
      const available = mode === 'compact' ? Math.max(0, height - bar.offsetHeight - stageSpace) : height
      const inset = Math.min(visibleLift, available, Math.floor(height / 2))
      root.style.setProperty('--bar-lift',inset+'px')
      if (slot && mode === 'sidebar') {
        const rect = slot.getBoundingClientRect()
        bar.style.left = rect.left + 'px'
        bar.style.top = rect.top + 'px'
        bar.style.width = rect.width + 'px'
        bar.style.height = rect.height + 'px'
      } else {
        bar.style.cssText = ''
        root.style.setProperty('--bar-space', bar.offsetHeight + inset + 15 + 'px')
      }
    }
    position()
    if (animate) {
      bar.dataset.moving = 'true'
      const to = groups.map((el) => el.getBoundingClientRect())
      const targetOpacity = Number(glassStyle.opacity)
      const targetRadius = parseFloat(glassStyle.borderTopLeftRadius)
      const viewport = document.documentElement.clientWidth
      const travel = Math.abs(from[0].x + from[0].width / 2 - to[0].x - to[0].width / 2)
      groups.forEach((el, i) => {
        const a = from[i],
          b = to[i]
        // 卡片重新出现时封面有独立飞行动画。
        if (!b.width || !b.height || !a.width) return
        const glass = el.dataset.group === 'glass'
        const seek = el.classList.contains('progress')
        const cross = seek ? -1 : el.dataset.group === 'transport' ? 1 : 0
        const frames = Array.from({ length: 18 }, (_, j) => {
          const t = j / 17,
            f = t * t * (3 - 2 * t),
            remaining = 1 - f
          const arc = 0.34 * travel * (4 * f * remaining) ** 2
          const dx = (a.x - b.x + (a.width - b.width) / 2) * remaining + cross * arc
          // 同时限制两端，计入反向飞行时的插值宽度。
          const width = Math.min(viewport - 16, b.width + (a.width - b.width) * remaining)
          const center = b.x + b.width / 2
          const x = seek ? Math.max(8 + width / 2 - center, Math.min(dx, viewport - 8 - width / 2 - center)) : dx
          const y = (a.y - b.y + (a.height - b.height) / 2) * remaining
          const frame: Keyframe = { translate: x + 'px ' + y + 'px' }
          if (glass || seek) {
            const sx = seek ? width / b.width : 1 + (a.width / b.width - 1) * remaining
            const sy = glass ? 1 + (a.height / b.height - 1) * remaining : 1
            frame.scale = sx + ' ' + sy
          }
          if (glass) {
            frame.opacity = opacity * remaining + targetOpacity * f
            frame.borderRadius = radius * remaining + targetRadius * f + 'px'
          }
          return frame
        })
        motions.push(el.animate(frames, { duration: 280 }))
      })
      if (motions.length) motions[0].onfinish = cancel
      else cancel()
    }
    // 改变窗口大小可能使焦点行移到底栏后，等虚拟列表重新测量再显示同一键盘目标。
    let frame = 0
    const resize = new ResizeObserver(() => {
      position()
      cancelAnimationFrame(frame)
      const active = document.activeElement
      if (mode !== 'full' || !active?.matches(':focus-visible') || !active.closest('.library, .cover-browser')) return
      // 自行跟踪可见焦点的区域已处理换行，避免再把用户主动滚走的旧焦点拉回视口。
      if (active.closest('[data-resize-focus="local"]')) return
      const reveal = () => {
        if (document.activeElement !== active) return
        const target = active.ariaActiveDescendantElement ?? active
        target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
      }
      // 回顶占位改变行宽后，虚拟列表要先提交新行高，下一帧才能用最终偏移定位。
      frame = requestAnimationFrame(() => {
        if (active.closest('[data-list-viewport]')) frame = requestAnimationFrame(reveal)
        else reveal()
      })
    })
    resize.observe(root)
    if (slot) {
      resize.observe(slot)
      resize.observe(slot.parentElement!)
      resize.observe(slot.closest('.album')!)
    } else resize.observe(bar)
    return () => {
      resize.disconnect()
      cancelAnimationFrame(frame)
      root.style.removeProperty('--bar-lift')
    }
  }, [mode, reduce, visibleLift, layout, hideTools])
  return (
    <>
    <div aria-hidden="true" className="playback-zone" data-visible={preview!==undefined || undefined} />
    <footer className="playback-bar" ref={ref} data-positioning={preview!==undefined || undefined}
      onKeyDown={e=>{
        if (e.key==='Escape' && expanded && !e.defaultPrevented && !document.querySelector('.popup-menu')) {
          e.stopPropagation()
          expand(false)
          grip.current?.focus({preventScroll:true})
        }
      }}
      onBlur={e=>{ if (expanded && !e.currentTarget.contains(e.relatedTarget)) expand(false) }}
      data-custom={layout?'':undefined} data-persist={persist?'':undefined}>
      <BarSurface
        corners={corners}
        finish={finish}
        lightTheme={lightTheme}
        refract={!powerSave && mode !== 'sidebar'}
        reduce={reduce}
      />
      {children}
      {mode!=='sidebar' && <button type="button" className="playback-grip" aria-label={label}
        data-tip={label+' · '+visibleLift+' px · '+hint} aria-description={hint}
        aria-expanded={canExpand ? expanded : undefined} ref={grip}
        onKeyDown={e=>{
          if (!['ArrowUp','ArrowDown','Home','End'].includes(e.key)) return
          e.preventDefault()
          e.stopPropagation()
          requestLift(clamp(e.key==='Home'?0:e.key==='End'?2048:clamp(visibleLift)+(e.key==='ArrowUp'?1:-1)*(e.shiftKey?10:1)))
        }}
        onPointerDown={e=>{
          if (e.button!==0 || !e.isPrimary) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current={id:e.pointerId,y:e.clientY,lift:clamp(visibleLift)}
        }}
        onPointerMove={e=>{
          const d = drag.current
          if (d?.id!==e.pointerId || (d.value==null && Math.abs(e.clientY-d.y)<4)) return
          d.value = clamp(d.lift + d.y - e.clientY)
          previewLift(d.value)
        }}
        onPointerUp={e=>{
          const d = drag.current
          if (d?.id!==e.pointerId) return
          cancel()
          if (d.value!==undefined) {
            if (d.value!==d.lift) requestLift(d.value)
          }
          else if (canExpand) expand(v=>!v)
        }}
        onClick={e=>{ if (!e.detail && canExpand) expand(v=>!v) }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
      />}
      <Reveal mode="overlay" className="compact-tools">
        {canExpand && expanded && <div role="group" aria-label={en?'Additional controls':'更多播放控制'}>{expandedTools}</div>}
      </Reveal>
    </footer>
    </>
  )
}
