import { memo, useLayoutEffect, useRef } from 'react'
import type { BarStyle } from '../../../../shared/appearance'
import { bleed, contour, followLight, lensMap } from './barLens'
import { buttonGlass } from './barButtons'
import { GlassFilters } from './GlassFilters'

// The library placeholder can paint before the first real playback bar.
let firstBar = true

export const BarSurface = memo(function BarSurface({
  finish,
  lightTheme,
  refract,
  reduce
}: {
  finish: BarStyle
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
    // Initial blur shader compilation competes with the first interactive
    // frame. Keep the tint opaque until Chromium has presented the controls.
    el.dataset.starting = ''
    let idle = 0
    // Let the library finish its entrance before rasterizing the frosted
    // surface. Two frames can both land during the first GPU upload.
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
        image.setAttribute('href', href)
        el.dataset.lens = 'true'
      }
    }
    const controls = buttons.current && buttonGlass(buttons.current)
    const observer = new ResizeObserver(() => {
      if (!bar.offsetWidth || !bar.offsetHeight || opaque.matches) return
      // Watch the untransformed control plane, not the overscanned backdrop.
      // The SVG path follows every resize. Refit its texture once settled.
      const { width, height } = bar.getBoundingClientRect()
      controls?.reset()
      size.width = width + 2 * bleed
      size.height = height + 2 * bleed
      size.radius = Math.min(parseFloat(getComputedStyle(bar).borderTopLeftRadius), height / 2)
      path.setAttribute('d', contour(size))
      image.setAttribute('width', String(Math.round(size.width)))
      image.setAttribute('height', String(Math.round(size.height)))
      clearTimeout(pending)
      if (el.dataset.lens) pending = window.setTimeout(draw, 90)
      else draw()
    })
    const reset = () => {
      clearTimeout(pending)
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
      if (light.current && controls) stop = followLight(bar, light.current, path, size, controls)
    }
    update()
    opaque.addEventListener('change', update)
    return () => {
      opaque.removeEventListener('change', update)
      reset()
    }
  }, [lens, reduce])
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
