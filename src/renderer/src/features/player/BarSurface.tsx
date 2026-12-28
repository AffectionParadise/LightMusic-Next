import { memo, useLayoutEffect, useRef } from 'react'
import type { BarStyle } from '../../../../shared/appearance'
import { bleed, contour, followLight, lensMap } from './barLens'
import { buttonGlass } from './barButtons'
import { GlassFilters } from './GlassFilters'

// 曲库占位可能早于首个真实播放栏绘制。
let firstBar = true

export const BarSurface = memo(function BarSurface({
  finish,
  corners,
  lightTheme,
  refract,
  reduce
}: {
  finish: BarStyle
  corners: string
  lightTheme: boolean
  refract: boolean
  reduce: boolean
}) {
  const surface = useRef<HTMLDivElement>(null)
  const map = useRef<SVGFEImageElement>(null)
  const outline = useRef<SVGPathElement>(null)
  const light = useRef<HTMLSpanElement>(null)
  const buttons = useRef<HTMLDivElement>(null)
  const lens = finish === 'liquid' && refract
  useLayoutEffect(() => {
    const el = surface.current
    if (!el || !firstBar) return
    firstBar = false
    if (finish !== 'frosted') return
    // 模糊着色器首次编译会争用交互首帧，控件显示前保持色层不透明。
    el.dataset.starting = ''
    let idle = 0
    // 待曲库入场完成再绘制磨砂面，首次 GPU 上传可能覆盖连续两帧。
    let timer = 0
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        idle = requestIdleCallback(() => {
          delete el.dataset.starting
        }, { timeout: 500 })
      }, reduce ? 0 : 260)
    })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      cancelIdleCallback(idle)
      delete el.dataset.starting
    }
  }, [finish])
  // 仅切换圆角不会触发 ResizeObserver，需要同步重建玻璃轮廓和折射贴图。
  useLayoutEffect(() => {
    const el = surface.current
    const image = map.current
    const bar = el?.parentElement
    const path = outline.current
    if (!lens || !bar || !el || !image || !path) return
    const opaque = matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)')
    const size = { width: 0, height: 0, radius: 0 }
    let pending: number | undefined
    let stop: (() => void) | undefined
    function draw() {
      if (!el || !image || opaque.matches) return
      const href = lensMap(size)
      if (href) {
        if (image.getAttribute('href') !== href) image.setAttribute('href', href)
        el.dataset.lens = 'true'
      }
    }
    // 连续滚动或调整窗口时仅采样一次背景。单次定位保留完整折射。
    let settled = 0
    let previous = -Infinity
    const travel = () => {
      if (!el.dataset.lens) return
      const now = performance.now()
      if (now - previous < 92 || settled) {
        if (!settled) el.dataset.travel = ''
        clearTimeout(settled)
        settled = window.setTimeout(() => {
          settled = 0
          delete el.dataset.travel
        }, 145)
      }
      previous = now
    }
    const scroll = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('.library-wrap')) travel()
    }
    const controls = buttons.current && buttonGlass(buttons.current)
    const observer = new ResizeObserver(() => {
      if (!bar.offsetWidth || !bar.offsetHeight || opaque.matches) return
      // 观察未变换的控件平面。路径随尺寸实时变化，待稳定后再适配纹理。
      const { width, height } = bar.getBoundingClientRect()
      if (size.width === width + 2 * bleed && size.height === height + 2 * bleed && el.dataset.lens) return
      travel()
      controls?.reset()
      size.width = width + 2 * bleed
      size.height = height + 2 * bleed
      size.radius = Math.min(parseFloat(getComputedStyle(bar).borderTopLeftRadius), height / 2)
      path.setAttribute('d', contour(size))
      for (const dim of ['width', 'height'] as const) {
        const value = String(Math.round(size[dim]))
        if (image.getAttribute(dim) !== value) image.setAttribute(dim, value)
      }
      clearTimeout(pending)
      if (el.dataset.lens) pending = window.setTimeout(draw, 90)
      else draw()
    })
    const reset = () => {
      clearTimeout(pending)
      clearTimeout(settled)
      settled = 0
      previous = -Infinity
      delete el.dataset.travel
      document.removeEventListener('scroll', scroll, true)
      observer.disconnect()
      stop?.()
      stop = undefined
      delete el.dataset.lens
      el.style.removeProperty('--bar-bleed')
    }
    const update = () => {
      reset()
      if (opaque.matches) return
      el.style.setProperty('--bar-bleed', bleed + 'px')
      observer.observe(bar)
      document.addEventListener('scroll', scroll, { capture: true, passive: true })
      if (light.current && controls) stop = followLight(bar, light.current, path, size, controls)
    }
    const visibility = () => {
      if (document.hidden) reset()
      else update()
    }
    visibility()
    document.addEventListener('visibilitychange', visibility)
    opaque.addEventListener('change', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      opaque.removeEventListener('change', visibility)
      reset()
    }
  }, [lens, reduce, corners])
  return (
    <>
      <div
        ref={surface}
        className="bar-glass bar-surface"
        data-finish={finish}
        data-group="glass"
        aria-hidden="true"
      >
        {lens && (
          <>
            <svg className="bar-optics" width="100%" height="100%">
              <defs>
                <GlassFilters map={map} lightTheme={lightTheme} interactive={!reduce} />
                <path ref={outline} id="bar-outline" />
                <clipPath id="bar-clip">
                  <use href="#bar-outline" />
                </clipPath>
                <linearGradient id="bar-polish" x1="0" y1="0" x2="1" y2="0.68">
                  <stop stopColor="white" />
                  <stop offset=".18" stopColor="white" stopOpacity=".46" />
                  <stop offset=".37" stopColor="white" stopOpacity=".11" />
                  <stop offset=".64" stopColor="white" stopOpacity=".6" />
                  <stop offset=".8" stopColor="white" stopOpacity=".12" />
                  <stop offset="1" stopColor="white" stopOpacity=".92" />
                </linearGradient>
              </defs>
              <g stroke="url(#bar-polish)" fill="none" opacity=".83">
                <use href="#bar-outline" strokeWidth="15" opacity=".036" />
                <use href="#bar-outline" strokeWidth="6" opacity=".09" />
                <use href="#bar-outline" strokeWidth="2" />
              </g>
            </svg>
            {!reduce && (
              <span className="bar-light" ref={light}>
                <svg width="100%" height="100%" fill="none" stroke="white">
                  <use href="#bar-outline" strokeWidth="14" opacity=".1" />
                  <use href="#bar-outline" strokeWidth="5" opacity=".25" />
                  <use href="#bar-outline" strokeWidth="2.5" />
                </svg>
              </span>
            )}
          </>
        )}
      </div>
      {lens && !reduce && (
        <div className="bar-buttons" aria-hidden="true" hidden ref={buttons}>
          <i />
          <i />
          <svg width="100%" height="100%">
            <defs>
              <linearGradient id="button-rim" x1="0.22" y1="0" x2="0.78" y2="1">
                <stop stopColor="white" />
                <stop offset=".32" stopColor="white" stopOpacity=".27" />
                <stop offset=".62" stopColor="white" stopOpacity=".09" />
                <stop offset="1" stopColor="white" stopOpacity=".85" />
              </linearGradient>
              <radialGradient id="button-glint" gradientUnits="userSpaceOnUse" r="22">
                <stop stopColor="white" />
                <stop offset=".42" stopColor="white" stopOpacity=".42" />
                <stop offset="1" stopColor="white" stopOpacity="0" />
              </radialGradient>
              <path id="button-outline" />
            </defs>
            <use href="#button-outline" fill="url(#button-rim)" stroke="url(#button-rim)" />
            <use href="#button-outline" fill="url(#button-glint)" stroke="url(#button-glint)" />
          </svg>
        </div>
      )}
    </>
  )
})
