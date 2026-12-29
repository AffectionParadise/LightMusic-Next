import { useMotion } from '../../lib/useMotion'
import { useEffect, useRef } from 'react'
import { envelope, filters, levels, nextFrame, spectrumId } from '../../../../core/spectrum'
import type { Prefs } from '../../../../shared/model'
import { spectrumFrameScheduler } from '../../audio/spectrumFrameScheduler'
import type { SpectrumFrame } from '../../../../shared/spectrumFrame'
import { spectrumPainter } from './spectrumPaint'

type Props = {
  p: Prefs
  session: number
  playing: boolean
  suspended?: boolean
  open?: () => void
}

// 停止播放时为设置弹窗提供明确标识的静态示例。
function example(x: number) {
  const bump = (center: number, spread: number) => Math.exp(-(((x - center) / spread) ** 2))
  return (
    (0.13 + 0.75 * bump(0.11, 0.09) + 0.56 * bump(0.38, 0.12) + 0.34 * bump(0.72, 0.15)) *
    (0.82 + 0.18 * Math.sin(87 * x))
  )
}

export function Spectrum({ p, session, playing, suspended, open }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const preview = !open
  const wake = useRef<() => void>(() => {})
  const wakeSpectrum = useRef<() => void>(() => {})
  const { reduce } = useMotion(p)
  const settings = useRef({ p, playing, reduce })
  useEffect(() => {
    settings.current = { p, playing, reduce }
    wake.current()
    wakeSpectrum.current()
  }, [
    playing,
    p.spectrumType,
    p.spectrumStep,
    p.spectrumAlpha,
    p.spectrumMax,
    p.spectrumPeak,
    p.spectrumResponse,
    p.spectrumGradient,
    p.spectrumFps,
    p.powerSave,
    reduce
  ])

  useEffect(() => {
    const el = ref.current!
    if (!el || suspended) return
    let latest: SpectrumFrame | undefined
    let paint: ReturnType<typeof spectrumPainter>
    let bands: ReturnType<typeof filters>
    let motion: ReturnType<typeof envelope>
    let target: number[]
    const scratch = new Float32Array(96)
    let id = 0,
      last = 0,
      due = 0,
      count = 0,
      width = 0,
      height = 0,
      ratio = 0
    let visible = false,
      shown = false,
      dirty = true
    function receive(frame: SpectrumFrame) {
      const changed = frame.sampleRate !== latest?.sampleRate || frame.fftSize !== latest?.fftSize
      latest = frame
      if (changed) dirty = true
      if (frame.playing || preview) queue()
    }
    function queue() {
      if (!id && visible && shown && !document.hidden) id = requestAnimationFrame(draw)
    }
    function invalidate() {
      dirty = true
      due = 0
      queue()
    }
    function visibility() {
      if (!visible || !shown || document.hidden) {
        cancelAnimationFrame(id)
        id = last = 0
      } else invalidate()
      wakeSpectrum.current()
    }
    function draw(now: number) {
      id = 0
      const { p, playing, reduce } = settings.current
      const fps = reduce || p.powerSave ? 12 : p.spectrumFps
      if (now + 0.25 < due) {
        queue()
        return
      }
      due = nextFrame(now, due, fps)
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60
      last = now
      // 调度器已广播最新帧。仅在首个绘制回调前即时取样，避免高刷新屏重复触发 FFT。
      if (!latest) frameSubscription?.sample(now)
      const frame = latest

      if (dirty || ratio !== devicePixelRatio) {
        width = el.clientWidth
        height = el.clientHeight
        if (!width || !height) return
        ratio = devicePixelRatio
        const w = Math.round(width * ratio),
          h = Math.round(height * ratio)
        if (el.width !== w || el.height !== h) {
          el.width = w
          el.height = h
        }
        el.getContext('2d')!.setTransform(w / width, 0, 0, h / height, 0, 0)
        paint = spectrumPainter(el, spectrumId(p.spectrumType), width, height, p.spectrumGradient)
        bands = filters(p.spectrumMax, frame?.sampleRate || undefined, frame?.fftSize || undefined)
        const n = Math.max(2, Math.min(180, Math.floor(width / p.spectrumStep)))
        if (count !== n) {
          count = n
          target = Array(n).fill(0)
          motion = envelope(n)
        }
        dirty = false
      }
      const demo = preview && !playing
      const bins = playing && frame?.source === 'live' && frame.session === session ? frame.bins : undefined
      if (bins) {
        levels(bands, bins, count, target, scratch)
        // 保留低频峰值，略微平滑孤立频点并抬升微弱高频。
        let previous = target[0]
        for (let i = 0; i < count; i++) {
          const value = target[i]
          const band = 0.76 * value + 0.12 * (previous + (target[i + 1] ?? value))
          const weighted = Math.min(1, band * (1 + (0.26 * i) / count))
          target[i] = 1 - (1 - weighted ** 1.16) ** 1.7
          previous = value
        }
      } else if (demo) {
        for (let i = 0; i < count; i++) target[i] = example((i + 0.5) / count)
      } else target.fill(0)
      const keep = p.spectrumPeak && !reduce
      const maximum = motion.advance(target, demo || reduce ? 2 : dt, keep, p.spectrumResponse)
      const strength = maximum < 0.006 ? 0 : Math.min(1, maximum * 12)
      paint(motion.bars, keep ? motion.peaks : undefined, (p.spectrumAlpha / 100) * strength)
      if (playing || (!demo && strength)) queue()
    }

    wake.current = invalidate
    // 播放页和设置预览共用同一份窗口快照，暂停时预览仍使用静态示例。
    const frameSubscription = spectrumFrameScheduler.subscribe(
      () => {
        const { p, playing, reduce } = settings.current
        return {
          session,
          playing,
          paused: !playing,
          enabled: visible && shown && !document.hidden,
          fps: reduce || p.powerSave ? 12 : p.spectrumFps
        }
      },
      receive
    )
    wakeSpectrum.current = frameSubscription.wake
    const resize = new ResizeObserver(invalidate)
    resize.observe(el)
    const theme = new MutationObserver(invalidate)
    theme.observe(el.closest('main')!, { attributeFilter: ['style', 'class'] })
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      visibility()
    })
    intersection.observe(el)
    const off = window.light.onMainVisible((value) => {
      shown = value
      visibility()
    })
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('resize', invalidate)
    return () => {
      wake.current = () => {}
      wakeSpectrum.current = () => {}
      cancelAnimationFrame(id)
      frameSubscription?.close()
      off()
      resize.disconnect()
      theme.disconnect()
      intersection.disconnect()
      window.removeEventListener('resize', invalidate)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [session, preview, suspended])

  const title = p.language === 'en' ? 'Spectrum settings' : '频谱设置'
  if (preview) return <canvas ref={ref} className="spectrum-preview" aria-hidden="true" />
  return (
    <canvas
      ref={ref}
      className="bars"
      tabIndex={0}
      data-tip={title}
      role="button"
      aria-label={title}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          open()
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        open()
      }}
    />
  )
}
