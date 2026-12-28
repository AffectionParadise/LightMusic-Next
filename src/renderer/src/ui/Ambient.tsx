import { useMotion } from '../lib/useMotion'
import { blendPalette } from '../../../core/lyricColor'
import { lyricProtection } from '../lib/lyricBackdrop'
import { useSoftwareMix } from '../lib/useSoftwareMix'
import { useEffect, useRef } from 'react'
import type { Scene } from '../../../shared/appearance'
import { sceneSource } from '../../../shared/sceneSource'
import { active, type State } from '../../../shared/model'
import type { Theme } from '../../../core/theme'
import { engine } from '../audio/dsp'
import { artworkFrames, prepareStill } from '../lib/stillArtwork'
import {
  loadArtwork,
  surface,
  render,
  dialogMask,
  filters,
  flowing,
  rgb,
  type Artwork,
  type Settings
} from '../lib/artwork'

const amplitude = { home: 0.55, player: 1, visual: 0.22, dialog: 0, mini: 0 }
const still = { bass: 0, low: 0, mid: 0, high: 0, level: 0 }
function levels(bins: number[]) {
  const sample = { ...still },
    hz = (engine.sampleRate || 44100) / (2 * bins.length)
  for (let i = 0; i < bins.length; i++) {
    const f = (i + 0.5) * hz,
      energy = bins[i] / 255
    const band = f < 160 ? 'bass' : f < 600 ? 'low' : f < 4000 ? 'mid' : 'high'
    sample[band] = Math.max(energy, sample[band])
    sample.level += energy * energy
  }
  sample.level = Math.sqrt(sample.level / Math.max(1, bins.length))
  return sample
}

type Props = {
  s: State
  theme: Theme
  scene: Scene
  bins?: number[]
  suspended?: boolean
  preview?: boolean
}
export function Ambient({ s, theme, scene, bins, suspended = false, preview = false }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const current = useRef({ playing: false, at: 0, levels: still })
  const asleep = useRef(suspended)
  const wake = useRef<() => void>(() => {})
  const shown = useRef<Artwork['colors'] | undefined>(undefined)
  const phase = useRef({ time: 0, texture: 0 })
  const cached = useRef<{ key: string; art: Artwork } | null>(null)
  const track = active(s)
  const {
    settings: p,
    base,
    fg,
    accent,
    url,
    fallback,
    imagePosition
  } = sceneSource(s, theme, scene, track?.cover)
  const softwareMix = useSoftwareMix(s)
  const reduce = useMotion(s.prefs).backdrop || (scene === 'home' && s.prefs.stillHome),
    save = s.prefs.powerSave || (softwareMix && !preview)
  // 空曲库可缓慢流动，暂停曲目保持静止。
  const idle =
    !track && scene === 'home' && !preview && !save && p.texture === 'fluid' && p.motion === 'flow'
  const playing = s.playing || preview
  const lyricPlayer = scene === 'player' && s.prefs.style === 'normal' && !preview && !track?.video
  const key = JSON.stringify(p)
  const song = lyricPlayer ? track?.id : undefined
  useEffect(() => {
    current.current.levels = still
    current.current.at = 0
  }, [song])
  useEffect(() => {
    asleep.current = suspended
    current.current.playing = playing
    wake.current()
  }, [playing, suspended])
  useEffect(() => {
    if (!reduce && p.motion === 'audio' && bins) {
      current.current.levels = levels(bins)
      current.current.at = performance.now()
    }
  }, [bins, p.motion, reduce])
  useEffect(() => {
    const el = canvas.current!
    const settings: Settings = JSON.parse(key)
    // 小尺寸流体画布要定期缩采样，避免每次都等待 GPU 回读。大图仍使用浏览器的默认路径。
    const sampleFluid = lyricPlayer && settings.adaptive && settings.texture === 'fluid'
    const g = el.getContext('2d', sampleFluid ? { willReadFrequently: true } : undefined)!
    const { texture, motion } = settings
    const baseRGB = rgb(base),
      textRGB = rgb(fg)
    const intensity = reduce ? 0 : (amplitude[scene] * settings.strength) / 100
    const dynamic = intensity > 0 && motion !== 'still'
    const responsive = dynamic && motion === 'parallax'
    const animateTexture =
      dynamic &&
      flowing.includes(texture) &&
      (motion === 'flow' || motion === 'audio' || (texture === 'fluid' && motion === 'tide'))
    const interval = 1000 / Math.min(save || idle ? 12 : 60, settings.fps)
    const source =
      settings.source === 'solid' ? settings.color : settings.source === 'gradient' ? accent + base : url
    const { time, texture: tex } = phase.current
    let elapsed = time,
      textureTime = tex,
      speed = 0,
      x = 0,
      y = 0,
      tx = 0,
      ty = 0,
      pulse = 0
    const music = { ...still }
    let disposed = false,
      id = 0,
      last = 0,
      started = 0,
      dirty = true,
      visible = false
    let art: Artwork | undefined,
      raw: CanvasRenderingContext2D,
      out: CanvasRenderingContext2D,
      mask: CanvasRenderingContext2D
    let previous: HTMLCanvasElement | undefined
    let preparing: AbortController | undefined
    let frames: ReturnType<typeof artworkFrames>
    let ready: ImageData | undefined
    let prepared = false
    const identity = JSON.stringify([source, texture, base, fg, fallback, accent])
    const fade = reduce || preview || el.dataset.art === identity ? 0 : settings.fade
    const soft = lyricPlayer && texture === 'fluid'
    const prior = soft && animateTexture && fade && el.dataset.art ? shown.current : undefined
    let changing = !!prior
    let pendingColors: Artwork['colors'] | undefined
    const protection = lyricPlayer && settings.adaptive
      ? lyricProtection(el, baseRGB, textRGB, dynamic, queue) : undefined
    function queue() {
      if (!disposed && !preparing && !frames?.busy && !asleep.current && visible && !document.hidden && art && !id)
        id = requestAnimationFrame(draw)
    }
    function visibility() {
      cancelAnimationFrame(id)
      id = last = 0
      if (ready) {
        ready = undefined
        dirty = true
      }
      queue()
    }
    function resize() {
      if (!art || !el.clientWidth || !el.clientHeight) return
      protection?.invalidate()
      const w = el.clientWidth,
        h = el.clientHeight
      const limit =
        texture === 'fbm' || texture === 'cloud'
          ? 128
          : texture === 'fluid'
            ? save || preview || idle
              ? 144
              : 224
            : animateTexture
              ? 320
              : texture === 'original' || texture === 'vinyl' || texture === 'soft'
                ? settings.blur > 12
                  ? 512
                  : 1600
                : 512
      const scale = Math.min(devicePixelRatio, limit / Math.max(w, h))
      const width = Math.max(1, Math.round(w * scale)),
        height = Math.max(1, Math.round(h * scale))
      if (raw && width === raw.canvas.width && height === raw.canvas.height) return
      if (!prior && fade && el.dataset.art && !raw) {
        const old = surface(el.width, el.height)
        old.drawImage(el, 0, 0)
        previous = old.canvas
      }
      raw = surface(width, height)
      out = surface(width, height)
      mask =
        scene === 'dialog'
          ? dialogMask()
          : surface(Math.max(1, Math.floor(w / 72)), Math.max(1, Math.floor(h / 72)))
      dirty = true
      preparing?.abort()
      preparing = undefined
      prepared = false
      frames?.close()
      ready = undefined
      const surfaceJob = {
        width, height, maskWidth: mask.canvas.width, maskHeight: mask.canvas.height,
        colors: art.colors, pair: art.pair, settings, base: baseRGB, fg: textRGB, dialog: scene === 'dialog'
      }
      frames = animateTexture && lyricPlayer ? artworkFrames(surfaceJob) : undefined
      if (!animateTexture && !preview) {
        const controller = new AbortController()
        const job = prepareStill(surfaceJob, controller.signal)
        if (job) {
          preparing = controller
          void job.then(image => {
            if (controller.signal.aborted || disposed) return
            preparing = undefined
            if (image) {
              out.putImageData(image, 0, 0)
              prepared = true
            }
            queue()
          })
        }
      }
      queue()
    }
    function point(e?: PointerEvent) {
      const rect = el.parentElement!.getBoundingClientRect()
      tx = e ? Math.max(-1, Math.min(1, ((e.clientX - rect.left) * 2) / rect.width - 1)) : 0
      ty = e ? Math.max(-1, Math.min(1, ((e.clientY - rect.top) * 2) / rect.height - 1)) : 0
      queue()
    }
    function reset() {
      point()
    }
    function draw(now: number) {
      id = 0
      if (!art || !raw || preparing || asleep.current || !visible || document.hidden) return
      // 与歌词扫光同帧提交，工作线程消息不直接提交。浏览器停止出帧时至多暂存一个结果，绘制前不启动新任务。
      const completed = ready
      if (completed) {
        out.putImageData(completed, 0, 0)
        ready = undefined
        if (!present(now, true)) {
          last = 0
          return
        }
      }
      if (last && now - last < interval - 0.5) {
        queue()
        return
      }
      const dt = last ? Math.min(0.12, (now - last) / 1000) : 0
      last = now
      const { playing, at, levels } = current.current
      const smoothing = 1 - Math.exp(-dt * 4)
      const targetSpeed = playing ? 1 : idle ? 0.45 : 0
      speed += (targetSpeed - speed) * smoothing
      x += (tx - x) * smoothing
      y += (ty - y) * smoothing
      if (motion === 'audio') {
        const next = playing && now - at < 350 ? levels : still
        pulse = Math.max(pulse * Math.exp(-dt * 5), next.bass - music.bass)
        for (const band of Object.keys(music) as (keyof typeof music)[]) {
          const d = next[band] - music[band]
          music[band] += d * (1 - Math.exp(-dt * (d > 0 ? 11 : 3.8)))
        }
      }
      const step =
        ((dt * speed * settings.speed) / 100) *
        amplitude[scene] * (soft && raw.canvas.width < raw.canvas.height * 1.25 ? 0.72 : 1) *
        (motion === 'audio' ? 0.55 + music.low : 1)
      if (dynamic) {
        elapsed += step
        textureTime += (step * settings.strength) / 100
        phase.current = { time: elapsed, texture: textureTime }
      }
      const refresh = dirty || changing || (animateTexture && step > 0)
      if (refresh && !prepared) {
        const t = animateTexture ? textureTime * (motion === 'tide' ? 0.5 : 1) : 0
        if (prior && changing) {
          started ||= now
          const f = (now - started) / fade
          pendingColors = blendPalette(prior, art.colors, f)
          changing = f < 1
        } else pendingColors = art.colors
        if (frames) {
          // 新纹理就绪前保留上一张完整画布。尺寸或歌曲变化时关闭工作线程并丢弃旧响应。
          frames.paint(t, image => {
            if (!image) frames = undefined
            if (!image || asleep.current || !visible || document.hidden) dirty = true
            else ready = image
            queue()
          }, pendingColors === art.colors ? undefined : pendingColors)
          return
        }
        render(raw, pendingColors === art.colors ? art : { ...art, colors: pendingColors }, settings, t)
        filters(raw, out, mask, settings, baseRGB, textRGB, scene === 'dialog')
      }
      if (completed || present(now, refresh)) queue()
      else last = 0
    }
    function present(now: number, refresh: boolean) {
      const { width: w, height: h } = out.canvas
      if (refresh) {
        // 修改尺寸会清空可见画布，多次尺寸通知后仍在同一帧提交尺寸和像素。
        if (el.width !== w) el.width = w
        if (el.height !== h) el.height = h
        dirty = false
        if (el.dataset.art !== identity) el.dataset.art = identity
        shown.current = soft ? pendingColors ?? art?.colors : undefined
      }
      let zoom = settings.zoom / 100,
        dx = 0,
        dy = 0,
        angle = 0
      if (dynamic) {
        if (motion === 'rotate') angle = (textureTime * Math.PI) / (90 * 0.65)
        if (motion === 'tide') zoom *= 1 + 0.01 * intensity * (1 - Math.cos((elapsed * Math.PI) / 6))
        if (responsive || motion === 'drift' || (motion === 'flow' && !animateTexture)) {
          zoom *= 1 + 0.065 * intensity
          dx = 0.03 * intensity * (responsive ? x : Math.sin(elapsed * 0.21))
          dy = 0.03 * intensity * (responsive ? y : Math.cos(elapsed * 0.16))
        }
        if (motion === 'audio') zoom *= 1 + 0.055 * music.bass * intensity * (0.5 + 0.5 * music.level)
      }
      zoom *= Math.abs(Math.cos(angle)) + Math.max(w / h, h / w) * Math.abs(Math.sin(angle))
      if (previous) {
        started ||= now
        const f = Math.min(1, (now - started) / fade)
        g.drawImage(previous, 0, 0, w, h)
        g.globalAlpha = f * f * (3 - 2 * f)
        if (f === 1) previous = undefined
      }
      g.save()
      g.translate(w * (0.5 + dx), h * (0.5 + dy))
      g.rotate(angle)
      g.scale(zoom, zoom)
      g.drawImage(out.canvas, -w / 2, -h / 2)
      g.restore()
      g.globalAlpha = 1
      if (motion === 'audio' && dynamic) {
        const amount = intensity * (0.5 + 0.5 * music.level) * (protection ? 0.65 : 1)
        g.fillStyle = 'rgba(255,255,255,' + 0.09 * music.mid * amount + ')'
        g.fillRect(0, 0, w, h)
        const cx = (protection ? 0.12 : 0.4) * w, cy = (protection ? 0.16 : 0.45) * h
        const glow = g.createRadialGradient(cx, cy, 0, cx, cy, 0.6 * Math.max(w, h))
        glow.addColorStop(0, 'rgba(255,255,255,' + (0.24 * pulse + 0.1 * music.high) * amount + ')')
        glow.addColorStop(1, 'rgba(255,255,255,0)')
        g.fillStyle = glow
        g.fillRect(0, 0, w, h)
      }
      const moving = responsive
        ? Math.abs(tx - x) + Math.abs(ty - y) > 0.0001
        : current.current.playing || idle || speed > 0.002
      const settling = protection?.paint(g, now, soft ? shown.current : undefined, dynamic ? textureTime : 0)
      return !!previous || changing || !!settling || (dynamic && moving)
    }
    async function prepare() {
      const artKey = JSON.stringify([source, fallback, base, fg, accent, imagePosition])
      art =
        cached.current?.key === artKey
          ? cached.current.art
          : await loadArtwork({ settings, url, fallback, base, fg, accent, imagePosition })
      if (disposed) return
      cached.current = { key: artKey, art }
      resize()
    }
    wake.current = queue
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    const view = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      visibility()
    })
    view.observe(el)
    document.addEventListener('visibilitychange', visibility)
    if (responsive) {
      window.addEventListener('pointermove', point)
      document.documentElement.addEventListener('pointerleave', reset)
    }
    void prepare()
    return () => {
      disposed = true
      protection?.close()
      preparing?.abort()
      frames?.close()
      cancelAnimationFrame(id)
      observer.disconnect()
      view.disconnect()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pointermove', point)
      document.documentElement.removeEventListener('pointerleave', reset)
    }
  }, [key, url, fallback, base, fg, accent, imagePosition, reduce, save, idle, scene, preview, lyricPlayer, song])
  return (
    <canvas
      className="ambient"
      ref={canvas}
      data-scene={scene}
      data-texture={p.texture}
      aria-hidden="true"
    />
  )
}
