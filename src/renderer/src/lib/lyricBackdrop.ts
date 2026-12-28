import type { RGB } from '../../../core/artwork'
import { readingVeil, type Ink } from '../../../core/lyricColor'
import { rgb, surface } from './artwork'

// 定位提交后只通知背景重读布局。预览、桌面歌词与 Folia 不参加播放页采样。
export function invalidateLyricArea() {
  document.dispatchEvent(new Event('lyricarea'))
}

type Zone = { left: number; top: number; right: number; bottom: number; inks: Ink[] }
const clamp = (n: number) => Math.min(1, Math.max(0, n))
function measure(canvas: HTMLCanvasElement, fg: RGB) {
  const list = document.querySelector<HTMLElement>('.playpage .words[data-regular-reader] .lyric-scroll')
  if (!list || !list.clientHeight || list.hasAttribute('data-covered')) return
  const view = canvas.getBoundingClientRect()
  if (!view.width || !view.height) return
  const box = list.getBoundingClientRect()
  const style = getComputedStyle(list)
  const light = list.closest('main')?.classList.contains('light')
  const color = style.getPropertyValue('--sung').trim()
  const sung = /^#[0-9a-f]{6}$/i.test(color) ? rgb(color) : light ? fg : [255, 255, 255] as RGB
  const translation = fg.map(c => Math.round(c * 0.3 + (light ? 0 : 255 * 0.7))) as RGB
  const rest = parseFloat(style.getPropertyValue('--lr-rest')) / 100
  const next = parseFloat(style.getPropertyValue('--next-alpha')) * parseFloat(style.getPropertyValue('--lr-opacity'))
  const left = clamp((box.left + parseFloat(style.paddingLeft) - view.left) / view.width)
  const right = clamp((box.right - view.left) / view.width)
  const zones: Zone[] = []
  function add(top: number, bottom: number, inks: Ink[]) {
    if (bottom <= box.top || top >= box.bottom) return
    zones.push({ left, right, inks, top: clamp((Math.max(box.top, top) - view.top) / view.height),
      bottom: clamp((Math.min(box.bottom, bottom) - view.top) / view.height) })
  }
  if (!list.matches('.reading,.untimed')) {
    for (const body of list.querySelectorAll<HTMLElement>('.line .singing, [data-ahead] [data-voice="lead"]:not(.singing)')) {
      const ahead = !body.classList.contains('singing')
      if (body.closest('[data-wait]')) continue
      // 只取布局坐标，避开换行弹簧、声部交接和长音上浮的即时位移。
      let top = box.top - list.scrollTop
      for (let node: HTMLElement | null = body; node && node !== list; node = node.offsetParent as HTMLElement | null)
        top += node.offsetTop
      const font = parseFloat(getComputedStyle(body).fontSize)
      const target = font >= 24 || (font >= 19 && !body.hasAttribute('data-backing')) ? 3 : 4.5
      const inks: Ink[] = ahead ? [{ fg, alpha: clamp(next), target }] :
        [{ fg: sung, alpha: 1, target }, { fg, alpha: rest, target }]
      if (body.querySelector('p')) inks.push(ahead ? { fg: translation, alpha: clamp(next), target: 4.5 }
        : { fg, alpha: 0.9, target: 4.5 })
      add(top, top + body.offsetHeight, inks)
    }
  }
  if (!zones.length) add(box.top, box.bottom, [{ fg, alpha: 0.82, target: 4.5 }])
  if (!zones.length) return
  return { zones, left, right, light: !!light, anchor: parseFloat(style.getPropertyValue('--lr-anchor')) / 100,
    top: Math.min(...zones.map(z => z.top)), bottom: Math.max(...zones.map(z => z.bottom)) }
}

// 让两层封面色沿外缘错速移动。宽屏避开歌词列，舒展排版给顶部留白，窄屏减小横向振幅。
function paintEdges(g: CanvasRenderingContext2D, colors: RGB[], time: number, left: number, anchor: number, light: boolean) {
  const wide = left > 0.28
  const r = wide ? 0.6 : 0.48
  function pool(x: number, y: number, color: RGB, amount: number) {
    const shade = g.createRadialGradient(x, y, 0, x, y, r)
    const ink = 'rgba(' + color.join(',') + ','
    shade.addColorStop(0, ink + amount + ')')
    shade.addColorStop(0.54, ink + amount * 0.38 + ')')
    shade.addColorStop(1, ink + '0)')
    g.fillStyle = shade
    g.fillRect(0, 0, 1, 1)
  }
  g.save()
  g.scale(g.canvas.width, g.canvas.height)
  const x = wide ? left * 0.42 : 0.17
  const lower = anchor < 0.38
  pool(x + (wide ? 0.12 : 0.05) * Math.sin(time * 0.23), 0.09 + 0.12 * Math.cos(time * 0.17),
    colors[0], light ? 0.23 : 0.38)
  if (!light) g.globalCompositeOperation = 'screen'
  pool(0.93 + 0.06 * Math.cos(time * 0.29), (lower ? 0.96 : 0.04) + 0.1 * Math.sin(time * 0.2),
    colors[1] ?? colors[0], light ? 0.23 : 0.42)
  g.restore()
}

// 读取缩略图时已完成缩放、换色和律动高光。主线程和后台纹理共用这一步。
export function lyricProtection(canvas: HTMLCanvasElement, base: RGB, fg: RGB, moving: boolean, wake: () => void) {
  const thumb = surface(40, 24)
  let changed = true
  let region: ReturnType<typeof measure>
  let last = 0, sampled = 0, target = 0, alpha = 0, top = 0, bottom = 1
  function invalidate() {
    changed = true
    wake()
  }
  document.addEventListener('lyricarea', invalidate)
  function sample(zones: Zone[]) {
    thumb.drawImage(canvas, 0, 0, 40, 24)
    const bytes = thumb.getImageData(0, 0, 40, 24).data
    let strength = 0
    for (const zone of zones) {
      for (let y = Math.floor(zone.top * 24); y < zone.bottom * 24; y++)
        for (let x = Math.floor(zone.left * 40); x < zone.right * 40; x++) {
          const k = 4 * (40 * y + x)
          strength = readingVeil([bytes[k], bytes[k + 1], bytes[k + 2]], base, zone.inks, strength)
          if (strength >= 0.88) return strength
        }
    }
    return strength
  }
  return {
    invalidate,
    close() { document.removeEventListener('lyricarea', invalidate) },
    paint(g: CanvasRenderingContext2D, now: number, colors: RGB[] | undefined, time: number) {
      if (changed) {
        region = measure(canvas, fg)
        changed = false
        sampled = 0
      }
      if (!region) {
        last = alpha = 0
        return false
      }
      if (colors?.length) paintEdges(g, colors, time, region.left, region.anchor, region.light)
      const dt = now - last
      const snap = !moving || !last || dt > 450
      if (!sampled || snap || now - sampled >= 110) {
        const value = Math.max(colors ? 0.12 : 0, sample(region.zones))
        if (!sampled || Math.abs(target - value) > 0.045) target = value
        sampled = now
      }
      // 换行先覆盖新旧区域，再收回多余空间。剧烈变亮的首帧直接保护。
      const smooth = (a: number, b: number, ms: number) => snap ? b : b + (a - b) * Math.exp(-dt / ms)
      top = Math.min(region.top, smooth(top, region.top, 180))
      bottom = Math.max(region.bottom, smooth(bottom, region.bottom, 180))
      alpha = target - alpha > 0.22 ? target : smooth(alpha, target, target > alpha ? 180 : 350)
      last = now
      const { width, height } = canvas
      const w = (region.right - region.left) * width
      const h = Math.max(0.24, bottom - top) * height
      if (w > 0 && alpha > 0.004) {
        g.save()
        g.translate((region.left + region.right) * width / 2, (top + bottom) * height / 2)
        g.scale(w * 1.34, Math.max(height * 0.59, h * 1.52))
        const shade = g.createRadialGradient(0, 0, 0, 0, 0, 1)
        const ink = 'rgba(' + base.join(',') + ','
        shade.addColorStop(0, ink + alpha + ')')
        shade.addColorStop(0.46, ink + alpha + ')')
        shade.addColorStop(0.58, ink + alpha * 0.9 + ')')
        shade.addColorStop(0.73, ink + alpha * 0.5 + ')')
        shade.addColorStop(0.88, ink + alpha * 0.1 + ')')
        shade.addColorStop(1, ink + '0)')
        g.fillStyle = shade
        g.fillRect(-1, -1, 2, 2)
        g.restore()
      }
      return moving && (Math.abs(alpha - target) > 0.004 ||
        region.top - top > 0.003 || bottom - region.bottom > 0.003)
    }
  }
}
