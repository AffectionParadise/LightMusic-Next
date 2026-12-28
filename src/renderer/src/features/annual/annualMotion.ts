import { useLayoutEffect, useRef, type RefObject } from 'react'

// 封套和唱片共用入场的 CSS 时间轴。仅反向播放有限动效，转盘和呼吸环保持离开时的角度。
function tracks(node: Element) {
  return node.getAnimations({ subtree: true }).filter(
    a => a instanceof CSSAnimation && a.effect?.getTiming().iterations !== Infinity
  )
}

function position(node: Element | null) {
  if (!node?.hasAttribute('data-enter')) return
  const times = tracks(node).map(a => Number(a.currentTime))
  if (times.length) return Math.max(...times)
}

export function enterArtwork(node: Element | null, from?: ReturnType<typeof storyPosition>) {
  if (!node) return
  node.setAttribute('data-enter', '')
  const entry = tracks(node)
  // 收尾较早的轨道也停在末帧，保证抽碟尾段折返时封套仍能倒放。
  for (const a of entry) {
    a.effect!.updateTiming({ fill: 'both' })
    if (from?.time !== undefined) a.currentTime = from.time
  }
  if (from) {
    for (const a of node.getAnimations({ subtree: true })) {
      if (a.effect?.getTiming().iterations === Infinity) a.currentTime = from.spin
    }
  }
  void Promise.allSettled(entry.map(a => a.finished)).then(() => node.removeAttribute('data-enter'))
}

function rewind(node: Element, from?: number, speed = 3) {
  node.setAttribute('data-enter', '')
  const animations = tracks(node)
  // 反复折返时先扣除上次补入的等待时间，保留各轨道原本的结束点。
  const end = (a: Animation) => Number(a.effect!.getComputedTiming().endTime) - Number(a.effect!.getTiming().endDelay)
  const total = Math.max(0, ...animations.map(end))
  const time = Math.min(total, from ?? total)
  if (!time) return
  // 先反向收起最后出现的刻度或唱片。短轨道在末帧等待，避免每一层同时启动。
  for (const a of animations) {
    const effect = a.effect!
    effect.updateTiming({ endDelay: total - end(a), fill: 'both' })
    a.currentTime = time
    a.playbackRate = -speed
    a.play()
  }
  return { duration: time / speed, animations }
}

export function storyPosition(dialog: Element) {
  const orbit = dialog.ownerDocument.querySelector<HTMLElement>('[data-surface-exit] .story-orbit')
  if (orbit) return { time: position(orbit), spin: Number(orbit.dataset.spin ?? 0) }
}

export function rewindStory(source: HTMLElement, copy: HTMLElement) {
  const orbit = copy.querySelector<HTMLElement>('.story-orbit')
  if (!orbit) return 0
  const current = source.querySelector('.story-orbit')
  const from = position(current)
  orbit.dataset.spin = String(current?.querySelector('canvas')?.getAnimations()[0]?.currentTime ?? 0)
  if (from === 0) return 0
  const layers = orbit.querySelectorAll<HTMLElement | SVGElement>('.orbit-days,.orbit-platter,.orbit-sheen')
  for (const layer of [orbit, ...layers]) {
    layer.dataset.modalRewind = ''
    // 仅释放由入场轨道控制的属性，保留画布、旋转和呼吸环的静态帧。
    layer.style.transform = layer.style.opacity = layer.style.maskImage = ''
  }
  return rewind(orbit, from, 4)?.duration ?? 0
}

type Departure = { finish: () => void; restore: () => void }

// 让封套在原页面内合拢。期间只替换目标，不把旧画布叠到新列表上。
export function useReportExit(content: RefObject<HTMLElement | null>, active: boolean) {
  const pending = useRef<Departure | null>(null)
  useLayoutEffect(() => () => pending.current?.restore(), [active])

  return (id: string, finish: () => void) => {
    if (pending.current) {
      if (id === 'annual') pending.current.restore()
      else pending.current.finish = finish
      return
    }
    const page = active && id !== 'annual' ? content.current?.querySelector<HTMLElement>('.annual') : null
    const art = page?.querySelector<HTMLElement>('.annual-artwork')
    if (
      !page || !art || page.closest('.reduce,.still-overlays,.still-lists') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    ) return finish()
    const rect = art.parentElement!.getBoundingClientRect()
    const view = page.getBoundingClientRect()
    if (!rect.width || rect.bottom <= view.top || rect.top >= view.bottom) return finish()

    const exit = rewind(art, position(art))
    if (!exit) return finish()
    page.inert = true
    page.dataset.returning = ''
    page.setAttribute('aria-hidden', 'true')
    const departure: Departure = {
      finish,
      restore() {
        pending.current = null
        if (!page.isConnected) return
        page.inert = false
        delete page.dataset.returning
        page.removeAttribute('aria-hidden')
        for (const a of exit.animations) {
          a.playbackRate = 1
          a.play()
        }
        enterArtwork(art)
      }
    }
    pending.current = departure
    void Promise.allSettled(exit.animations.map(a => a.finished)).then(() => {
      if (pending.current !== departure) return
      departure.finish()
    })
  }
}
