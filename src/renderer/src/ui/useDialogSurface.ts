import { useEffect, useMemo, useRef } from 'react'
import type { SceneSource } from '../../../shared/sceneSource'
import { prepareStill } from '../lib/stillArtwork'
import { dialogMask, filters, loadArtwork, render, rgb, surface, type Artwork } from '../lib/artwork'

// 弹窗场景静止，每个窗口绘制一帧，兼顾无法容纳画布的原生顶层选择器和浮层。
async function paint(source: SceneSource, art: Artwork, signal: AbortSignal) {
  const { settings: p, base, fg } = source
  const width = p.texture === 'cloud' || p.texture === 'fbm' ? 128 : p.texture === 'fluid' ? 224 : 512
  const height = width * 0.75
  const image = await prepareStill({
    width, height, maskWidth: 32, maskHeight: 24, colors: art.colors, pair: art.pair,
    settings: p, base: rgb(base), fg: rgb(fg), dialog: true
  }, signal)
  if (signal.aborted) return
  const out = surface(width, height)
  let raw
  if (image) out.putImageData(image, 0, 0)
  else {
    raw = surface(width, height)
    render(raw, art, p, 0)
    filters(raw, out, dialogMask(), p, rgb(base), rgb(fg), true)
  }
  if (p.zoom === 100) return out.canvas
  raw ??= surface(width, height)
  const scale = p.zoom / 100
  raw.translate(width / 2, height / 2)
  raw.scale(scale, scale)
  raw.drawImage(out.canvas, -width / 2, -height / 2)
  return raw.canvas
}

// 仅在绘制表面应用过渡，避免在根元素动画继承属性使所有虚拟行逐帧失效。
const overlays = [
  '.dialog:not(:has(> .ambient))',
  'dialog[open]',
  '.queue-panel',
  '.wall-drawer',
  '.popup-menu',
  '.photo-view',
  '.follow',
  '.lookup-tips',
  '.lookup-recent',
  '.hist-detail',
  '.hist-undo',
  '.hist-loading:has(progress)',
  '.toast',
  '.qs-hint',
  '.qs-player',
  '.tray-menu',
  '.mini-drawer',
  '.desk-bar',
  '.desk-choices',
  '.desk-lock-hint',
  '.video-stats',
  '.video-status'
].join(',')

function publish(art: string, tone: string, fade: number) {
  const root = document.documentElement.style
  const previous = root.getPropertyValue('--dialog-art')
  const instant =
    !previous ||
    !fade ||
    document.hidden ||
    matchMedia(
      '(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (forced-colors: active)'
    ).matches
  const duration = instant ? 0 : Math.min(fade, 480)
  root.setProperty('--dialog-fade', duration + 'ms')
  root.setProperty('--dialog-tone', tone)
  if (previous === art) return
  root.setProperty('--dialog-art', art)
  if (!duration) return
  const animations: Animation[] = []
  for (const node of document.querySelectorAll<HTMLElement>(overlays)) {
    if (node.closest('.reduce, .still-overlays, [inert]') || !node.getClientRects().length) continue
    node.dataset.dialogBlend = ''
    const animation = node.animate([{ '--dialog-reveal': '0%' }, { '--dialog-reveal': '100%' }], {
      duration,
      easing: 'ease-in-out',
      fill: 'backwards'
    })
    animations.push(animation)
    const release = () => delete node.dataset.dialogBlend
    animation.finished.then(release, release)
  }
  if (!animations.length) return
  root.setProperty('--dialog-previous', previous)
  return animations
}

function clearSurface() {
  const root = document.documentElement.style
  root.removeProperty('--dialog-previous')
  root.removeProperty('--dialog-art')
  root.removeProperty('--dialog-tone')
  root.removeProperty('--dialog-fade')
}

export function useDialogSurface(scene?: SceneSource, suspended = false) {
  const blending = useRef<Animation[]>([])
  const published = useRef<string | undefined>(undefined)
  const key = useMemo(() => scene && JSON.stringify(scene), [scene])
  useEffect(() => {
    const root = document.documentElement.style
    if (suspended || !key) {
      blending.current.forEach((animation) => animation.cancel())
      blending.current = []
      root.removeProperty('--dialog-previous')
      // 最小化时取消在途绘制，只留已发布的压缩图。切到系统材质或关闭控件仍走完整清理。
      if (suspended) return
      published.current = undefined
      return clearSurface()
    }
    if (published.current === key && root.getPropertyValue('--dialog-art')) return
    const source: SceneSource = JSON.parse(key)
    let cancelled = false
    let idle = 0
    const reader = new FileReader()
    const controller = new AbortController()
    // 切歌时保留末帧，旧选择迟到的封面解码或编码结果不能覆盖它。
    void loadArtwork(source).then((art) => {
      if (cancelled) return
      idle = requestIdleCallback(
        async () => {
          const frame = await paint(source, art, controller.signal)
          if (cancelled || !frame) return
          // 小标签、箭头和原生选择器使用无纹理纯色。
          const average = surface(1, 1)
          average.imageSmoothingQuality = 'high'
          average.drawImage(frame, 0, 0, 1, 1)
          const [r, g, b] = average.getImageData(0, 0, 1, 1).data
          reader.onload = async () => {
            if (cancelled || typeof reader.result !== 'string') return
            const next = new Image()
            next.src = reader.result
            try {
              await next.decode()
            } catch {
              return
            }
            // 快速切歌时保留当前混合状态，过期帧在显示前丢弃。
            await Promise.allSettled(blending.current.map((animation) => animation.finished))
            if (cancelled) return
            const animations = publish(
              'url("' + next.src + '")',
              'rgb(' + [r, g, b].join(' ') + ')',
              source.settings.fade
            )
            published.current = key
            if (!animations) return
            blending.current = animations
            await Promise.allSettled(animations.map((animation) => animation.finished))
            if (blending.current === animations) {
              blending.current = []
              root.removeProperty('--dialog-previous')
            }
          }
          frame.toBlob(
            (blob) => {
              if (!cancelled && blob) reader.readAsDataURL(blob)
            },
            'image/webp',
            0.92
          )
        },
        { timeout: 350 }
      )
    })
    return () => {
      cancelled = true
      controller.abort()
      cancelIdleCallback(idle)
      reader.abort()
    }
  }, [key, suspended])
  useEffect(() => clearSurface, [])
}
