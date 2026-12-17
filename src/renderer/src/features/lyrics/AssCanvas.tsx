import { useEffect, useRef } from 'react'
import type Jassub from 'jassub'
import { media } from '../../audio/audio'

// One canvas and decoder per selected ASS track. The decoder only receives
// subtitle content, bundled fonts and static application assets, never a file path.
export function AssCanvas({
  script,
  scale,
  offset,
  track,
  ready
}: {
  script: string
  scale: number
  offset: number
  track: number
  ready: (track: number, ok: boolean) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const clock = useRef({ scale, offset })
  const draw = useRef<(() => void) | undefined>(undefined)
  useEffect(() => {
    clock.current = { scale, offset }
    draw.current?.()
  }, [scale, offset])
  useEffect(() => {
    const parent = host.current!
    const video = media
    let disposed = false,
      active = false,
      frame = 0,
      engine: Jassub | undefined,
      watchdog = 0
    const canvas = document.createElement('canvas')
    parent.appendChild(canvas)
    function paint(force = false, at = video.currentTime) {
      const width = video.videoWidth,
        height = video.videoHeight
      if (disposed || !engine || !active || !width || !height) return
      void engine
        .manualRender(
          {
            width,
            height,
            mediaTime: at * clock.current.scale + clock.current.offset,
            expectedDisplayTime: performance.now()
          },
          force
        )
        .catch(failed)
    }
    const repaint = () => paint(true)
    const resize = () => {
      const w = video.videoWidth,
        h = video.videoHeight
      if (!w || !h) return
      const factor = (getComputedStyle(video).objectFit === 'cover' ? Math.max : Math.min)(
        video.clientWidth / w,
        video.clientHeight / h
      )
      canvas.style.width = Math.round(w * factor) + 'px'
      canvas.style.height = Math.round(h * factor) + 'px'
      repaint()
    }
    const layout = new ResizeObserver(resize)
    const crop = new MutationObserver(resize)
    function tick(_now: number, meta: VideoFrameCallbackMetadata) {
      if (disposed) return
      frame = video.requestVideoFrameCallback(tick)
      paint(false, meta.mediaTime)
    }
    function dispose() {
      if (disposed) return
      disposed = true
      clearTimeout(watchdog)
      draw.current = undefined
      layout.disconnect()
      crop.disconnect()
      video.cancelVideoFrameCallback(frame)
      video.removeEventListener('seeked', repaint)
      video.removeEventListener('loadedmetadata', resize)
      if (engine) {
        if (!active) engine._worker.terminate()
        void engine.destroy().catch(() => {})
      }
      canvas.remove()
    }
    function failed() {
      if (disposed) return
      parent.dataset.render = 'fallback'
      ready(track, false)
      dispose()
    }
    async function init() {
      parent.dataset.render = 'loading'
      const [{ default: JASSUB }, font] = await Promise.all([
        import('jassub'),
        fetch('light://font/harmony').then(async (r) => {
          if (!r.ok) throw Error('font')
          return new Uint8Array(await r.arrayBuffer())
        })
      ])
      if (disposed) return
      resize()
      engine = new JASSUB({
        canvas,
        subContent: script,
        queryFonts: false,
        fonts: [font],
        defaultFont: 'HarmonyOS Sans SC Medium',
        libassMemoryLimit: 48,
        libassGlyphLimit: 1500,
        maxRenderHeight: 2160
      })
      engine._worker.addEventListener('error', failed)
      await engine.ready
      if (disposed) return
      clearTimeout(watchdog)
      active = true
      layout.observe(video)
      if (video.parentElement)
        crop.observe(video.parentElement, { attributes: true, attributeFilter: ['class'] })
      video.addEventListener('seeked', repaint)
      video.addEventListener('loadedmetadata', resize)
      draw.current = repaint
      resize()
      frame = video.requestVideoFrameCallback(tick)
      parent.dataset.render = 'ready'
      ready(track, true)
    }
    watchdog = window.setTimeout(failed, 15000)
    void init().catch(failed)
    return dispose
  }, [script, track, ready])
  return <div aria-hidden="true" className="ass-plane" ref={host} />
}
