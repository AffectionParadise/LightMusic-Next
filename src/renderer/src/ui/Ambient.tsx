import { useLinkLimit, useMotion } from '../lib/useMotion'
import { useSoftwareMix } from '../lib/useSoftwareMix'
import { playbackAnalysis, useExporting } from '../lib/playbackAnalysis'
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef } from 'react'
import { ambientFrameDue } from '../../../core/ambientMotion'
import { createBackgroundLifecycle } from '../../../core/backgroundLifecycle'
import { linkedPicture, type Scene } from '../../../shared/appearance'
import { sceneSource } from '../../../shared/sceneSource'
import { active, type State } from '../../../shared/model'
import type { Theme } from '../../../core/theme'
import { ambientLights, ambientLink, clockEnergy, type Meter } from '../lib/ambientLink'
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
// 纹理的长期漂移和短暂的音频响应分开限幅，首页不再连带压低边光。
const responseStrength = { home: 0.85, player: 1, visual: 0.42, dialog: 0, mini: 0 }

type Props = {
  s: State
  theme: Theme
  scene: Scene
  bins?: number[]
  binRate?: number
  meter?: Meter
  suspended?: boolean
  parked?: boolean
  preview?: boolean
}
export function Ambient({
  s, theme, scene, bins, binRate, meter, suspended = false, parked = false, preview = false
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const asleep = useRef(suspended)
  const wake = useRef<(() => void) | undefined>(undefined)
  const phase = useRef({ time: 0, texture: 0 })
  const previousLink = useRef(false)
  const cached = useRef<{ key: string; art: Artwork } | null>(null)
  const [retry, retryWithArtwork] = useReducer((revision: number) => revision + 1, 0)
  const lifecycle = useRef(createBackgroundLifecycle({ firstFrameTimeout: 1000 }))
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
  const limited = useLinkLimit()
  const reduce = useMotion(s.prefs).backdrop || (scene === 'home' && s.prefs.stillHome) ||
      (limited && linkedPicture(p)),
    save = s.prefs.powerSave || (!!softwareMix && !preview)
  // 空曲库可缓慢流动，暂停曲目保持静止。
  const idle =
    !track && scene === 'home' && !preview && !save && p.texture === 'fluid' && p.motion === 'flow'
  const linked = !reduce && amplitude[scene] > 0 && p.strength > 0 && linkedPicture(p)
  const token = linked ? s.session : -1
  const link = useMemo(() => linked ? ambientLink(-1, p.fps, save, preview) : undefined, [linked, p.fps, save, scene, preview])
  const playing = s.playing || (preview && !linkedPicture(p))
  const lyricPlayer = scene === 'player' && s.prefs.style === 'normal' && !preview && !track?.video
  // 调整响应与强度时沿用当前包络、纹理和工作线程。
  const { linkResponse, linkAmount, linkStyle, ...picture } = p
  const key = JSON.stringify(picture)
  const exporting = useExporting()
  const analysis = playbackAnalysis(s, linked && !preview && !save && !exporting && !suspended)
  const current = useRef({ playing, audio: s.playing, tuning: p, meter, analysis })
  const fallbackFrame = useRef<ReturnType<typeof clockEnergy> | undefined>(undefined)
  fallbackFrame.current ??= clockEnergy()
  useLayoutEffect(() => () => link?.reset(), [link])
  useLayoutEffect(() => {
    link?.setSession(token)
    asleep.current = suspended
    current.current = { playing, audio: s.playing, tuning: p, meter, analysis }
    wake.current?.()
  }, [link, token, playing, s.playing, suspended, linkStyle, linkAmount, linkResponse, meter, analysis])
  useLayoutEffect(() => {
    if (linked) {
      fallbackFrame.current!.update(
        s.playing && !suspended ? bins : undefined,
        binRate,
        performance.now()
      )
    }
  }, [linked, token, bins, binRate, s.playing, suspended])
  useEffect(() => {
    // 长时间最小化只保留已合成的可见画布。恢复时新纹理准备好之前，窗口首帧仍有背景。
    if (parked) {
      cached.current = null
      return
    }
    const el = canvas.current!
    const g = el.getContext('2d')!
    const settings: Settings = { ...current.current.tuning, ...JSON.parse(key) }
    const { texture, motion } = settings
    const baseRGB = rgb(base),
      textRGB = rgb(fg)
    const intensity = reduce ? 0 : (amplitude[scene] * settings.strength) / 100
    const reaction = link ? (responseStrength[scene] * settings.strength) / 100 : 0
    const dynamic = intensity > 0 && motion !== 'still' && (motion !== 'audio' || linked)
    let lights: ReturnType<typeof ambientLights> | undefined
    const responsive = dynamic && motion === 'parallax'
    const animateTexture =
      dynamic &&
      flowing.includes(texture) &&
      (motion === 'flow' || motion === 'audio' || (texture === 'fluid' && motion === 'tide'))
    const baseInterval = 1000 / Math.min(save || idle ? 12 : 60, settings.fps)
    let interval = link ? link.budget(0, 0) : baseInterval
    let reportedBudget = 0
    const source =
      settings.source === 'solid' ? settings.color : settings.source === 'gradient' ? accent + base : url
    const { time, texture: tex } = phase.current
    let elapsed = time,
      textureTime = tex,
      speed = 0,
      x = 0,
      y = 0,
      tx = 0,
      ty = 0
    let disposed = false,
      id = 0,
      last = 0,
      lastTick = 0,
      quiet = false,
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
    // 关闭联动时从最后一帧淡回基础背景，快速反向操作沿用当前画布。
    const settling = previousLink.current && !linked && !limited
    const fade = reduce ? 0 : el.dataset.art === identity && !lifecycle.current.snapshot().fallback
      ? settling ? Math.min(200, settings.fade) : 0
      : preview ? 0 : settings.fade
    lifecycle.current.setFadeDuration(fade)
    const transition = lifecycle.current.begin(identity, performance.now())
    const generation = transition.generation
    let transitionTimer = 0
    let deadline = 0
    let timedOut = false
    let fallbackMode = false
    function publishLifecycle(now = performance.now()) {
      const state = lifecycle.current.snapshot(now)
      if (el.dataset.backgroundPhase !== state.phase) el.dataset.backgroundPhase = state.phase
      const shown = String(state.generation || generation)
      if (el.dataset.backgroundGeneration !== shown) el.dataset.backgroundGeneration = shown
      if (state.pendingGeneration) el.dataset.backgroundPending = String(state.pendingGeneration)
      else if (el.dataset.backgroundPending) delete el.dataset.backgroundPending
    }
    publishLifecycle()
    function queue() {
      if (!transitionTimer && !disposed && !asleep.current && visible && !document.hidden &&
          lifecycle.current.isPending(generation)) {
        const now = performance.now()
        deadline = lifecycle.current.resume(generation, now)!
        transitionTimer = window.setTimeout(expireTransition, Math.ceil(deadline - now))
      }
      if (frames?.busy && (!link || dirty)) return
      if (!disposed && !timedOut && !preparing && !asleep.current && visible && !document.hidden && art && !id)
        id = requestAnimationFrame(draw)
    }
    function visibility() {
      cancelAnimationFrame(id)
      id = last = lastTick = 0
      if (!visible || document.hidden || asleep.current) {
        window.clearTimeout(transitionTimer)
        transitionTimer = 0
        link?.reset()
        delete el.dataset.linkBeat
        if (link) dirty = true
        current.current.meter?.()
      }
      if (ready) {
        ready = undefined
        dirty = true
      }
      queue()
    }
    function resize() {
      if (disposed || timedOut || !art || !el.clientWidth || !el.clientHeight) return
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
      if (fade && el.dataset.art && !raw) {
        const old = surface(el.width, el.height)
        old.drawImage(el, 0, 0)
        previous = old.canvas
      }
      raw = surface(width, height)
      out = surface(width, height)
      lights = link ? ambientLights(g, accent, width, height) : undefined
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
      frames = !fallbackMode && animateTexture && (lyricPlayer || link) ? artworkFrames(surfaceJob) : undefined
      if (!animateTexture && !preview && !fallbackMode) {
        const controller = new AbortController()
        const job = prepareStill(surfaceJob, controller.signal)
        if (job) {
          preparing = controller
          void job.then(image => {
            if (controller.signal.aborted || disposed || timedOut || (!lifecycle.current.isCurrent(generation) &&
                !lifecycle.current.isPending(generation))) return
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
    function expireTransition() {
      if (disposed || !lifecycle.current.isPending(generation)) return
      const now = performance.now()
      // 浏览器可能把毫秒延迟取整，不能提前销毁仍有机会交付的任务。
      if (now < deadline) {
        transitionTimer = window.setTimeout(expireTransition, Math.ceil(deadline - now))
        return
      }
      preparing?.abort()
      preparing = undefined
      frames?.close()
      frames = undefined
      ready = undefined
      timedOut = true
      const retained = transition.retainingPrevious && !!el.dataset.art
      if (retained) {
        lifecycle.current.expire(now)
        publishLifecycle(now)
        return
      }
      // 没有可保留的旧画面时用主题色生成一帧基础背景，确保超时不会黑屏。
      fallbackMode = true
      timedOut = false
      art = { colors: [baseRGB, rgb(accent), textRGB] }
      lifecycle.current.expire(now)
      resize()
      publishLifecycle(now)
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
      if (!art || !raw || timedOut || preparing || asleep.current || !visible || document.hidden) return
      const frameGap = lastTick ? now - lastTick : 0
      lastTick = now
      // 与歌词扫光同帧提交，工作线程消息不直接提交。浏览器停止出帧时至多暂存一个结果，绘制前不启动新任务。
      const completed = ready
      if (completed && (!link || dirty)) {
        out.putImageData(completed, 0, 0)
        ready = undefined
        if (!present(now, true)) {
          last = 0
          return
        }
        if (link) {
          queue()
          return
        }
      }
      if (link ? !ambientFrameDue(now, last, interval) : last && now - last < interval - 0.5) {
        queue()
        return
      }
      if (ready) {
        out.putImageData(ready, 0, 0)
        ready = undefined
      }
      const delta = last ? now - last : 0
      const dt = Math.min(0.12, delta / 1000)
      last = now
      const { playing, audio, tuning, meter, analysis } = current.current
      const smoothing = 1 - Math.exp(-dt * 4)
      const targetSpeed = playing ? 1 : idle ? 0.45 : 0
      speed += (targetSpeed - speed) * smoothing
      x += (tx - x) * smoothing
      y += (ty - y) * smoothing
      let bass = false
      if (link) {
        const active = link.envelope.active
        const budget = link.budget(now, quiet ? 0 : delta, frameGap)
        if (budget !== reportedBudget) {
          reportedBudget = budget
          el.dataset.linkFps = String(Math.round(1000 / budget))
        }
        interval = budget
        // 首次采到信号时没有上一帧时间。只推进一小步，避免误入静音探测再等 50 毫秒。
        const degraded = budget > 1000 / Math.min(30, settings.fps)
        bass = link.sample(now, dt || 1 / 30, audio, tuning, fallbackFrame.current!, degraded ? undefined : analysis)
        if (link.enhanced !== !!el.dataset.linkBeat) {
          if (link.enhanced) el.dataset.linkBeat = 'true'
          else delete el.dataset.linkBeat
        }
        // 静音期间只停止提交新纹理任务，保留同一 worker，避免切歌恢复有声时反复重建。
        // 迟到结果仍由当前 effect 的 disposed 和世代校验拦截，不会写回旧画面。
        quiet = motion === 'audio' && !link.envelope.active
        if (active || link.envelope.active) meter?.(link.envelope.active ? link.envelope.bands : undefined)
        if (!tuning.linkAmount && !link.envelope.active) interval = baseInterval
        // 纯律动没有声音时只低频探测。最后一帧仍要擦去已经衰减完的光晕。
        if (quiet && !active && !dirty && !previous && !completed) {
          interval = Math.max(interval, 1000 / 20)
          if (audio && tuning.linkAmount > 0) queue()
          else last = 0
          return
        }
      }
      const follow = link?.envelope.motion ?? 0
      const step =
        ((dt * speed * settings.speed) / 100) *
        amplitude[scene] *
        (motion === 'audio' ? (bass ? follow : 0) : 1 + (motion === 'flow' ? 0.55 * follow : 0))
      if (dynamic) {
        elapsed += step
        textureTime += (step * settings.strength) / 100
        phase.current.time = elapsed
        phase.current.texture = textureTime
      }
      const refresh = dirty || (animateTexture && step > 0)
      if (refresh && !prepared) {
        const t = animateTexture ? textureTime * (motion === 'tide' ? 0.5 : 1) : 0
        if (frames) {
          // 首张完整纹理就绪后，光效可独立合成。工作线程只接受一份在途任务，
          // 后续结果在下次联动提交时消费，不跟着工作线程的消息节奏抖动。
          frames.paint(t, image => {
            if (disposed || timedOut || (!lifecycle.current.isCurrent(generation) &&
                !lifecycle.current.isPending(generation))) return
            if (!image) frames = undefined
            if (!image || asleep.current || !visible || document.hidden) dirty = true
            else ready = image
            cancelAnimationFrame(id)
            id = 0
            queue()
          })
          if (!link || dirty) return
        } else {
          render(raw, art, settings, t)
          filters(raw, out, mask, settings, baseRGB, textRGB, scene === 'dialog')
        }
      }
      if ((!link && completed) || present(now, refresh)) queue()
      else last = 0
    }
    function present(now: number, refresh: boolean) {
      const { width: w, height: h } = out.canvas
      if (refresh) {
        if (transition.changed && lifecycle.current.markFirstFrame(generation, now)) {
          window.clearTimeout(transitionTimer)
          transitionTimer = 0
        }
        previousLink.current = linked
        // 修改尺寸会清空可见画布，多次尺寸通知后仍在同一帧提交尺寸和像素。
        if (el.width !== w) el.width = w
        if (el.height !== h) el.height = h
        dirty = false
        if (el.dataset.art !== identity) el.dataset.art = identity
      }
      publishLifecycle(now)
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
        if (link) zoom *= 1 + 0.036 * link.envelope.motion * reaction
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
      if (link && lights) lights(g.globalAlpha * reaction * link.envelope.light, link.envelope.response)
      g.globalAlpha = 1
      const reacting = link && ((current.current.audio && current.current.tuning.linkAmount > 0) || link.envelope.active)
      const moving = responsive
        ? Math.abs(tx - x) + Math.abs(ty - y) > 0.0001
        : motion !== 'audio' && (current.current.playing || idle || speed > 0.002)
      return !!previous || !!reacting || (dynamic && moving)
    }
    async function prepare() {
      const artKey = JSON.stringify([source, fallback, base, fg, accent, imagePosition])
      const loaded =
        cached.current?.key === artKey
          ? cached.current.art
          : await loadArtwork({ settings, url, fallback, base, fg, accent, imagePosition })
      if (disposed) return
      // 解码可能晚于首帧期限。旧绘制批次已经结束，只让仍挂载的请求用解码结果重新绘制一次。
      if (timedOut || fallbackMode) {
        cached.current = { key: artKey, art: loaded }
        retryWithArtwork()
        return
      }
      if (!lifecycle.current.isCurrent(generation) && !lifecycle.current.isPending(generation)) return
      art = loaded
      cached.current = { key: artKey, art }
      resize()
    }
    wake.current = () => asleep.current ? visibility() : queue()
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
      // 停绘后不能通过唤醒闭包继续持有原图、离屏画布和上一帧缓冲。
      wake.current = undefined
      window.clearTimeout(transitionTimer)
      delete el.dataset.linkFps
      delete el.dataset.linkBeat
      current.current.meter?.()
      preparing?.abort()
      frames?.close()
      cancelAnimationFrame(id)
      observer.disconnect()
      view.disconnect()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pointermove', point)
      document.documentElement.removeEventListener('pointerleave', reset)
      if (transition.changed) lifecycle.current.cancel(generation)
    }
  }, [key, url, fallback, base, fg, accent, imagePosition, reduce, limited, save, idle, scene, preview, lyricPlayer, link, linked, parked, retry])
  return (
    <canvas
      className="ambient"
      ref={canvas}
      data-scene={scene}
      data-texture={p.texture}
      data-linked={linked && p.linkAmount > 0 ? true : undefined}
      aria-hidden="true"
    />
  )
}
