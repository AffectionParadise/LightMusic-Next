import { useEffect, useMemo } from 'react'
import type { SceneSource } from '../../../shared/sceneSource'
import { filters, loadArtwork, render, rgb, surface, type Artwork } from '../lib/artwork'

// The dialog scene has zero motion. Paint one still per window, including for
// native top-layer controls (::picker, popovers) which cannot host a canvas.
function paint(source: SceneSource, art: Artwork) {
  const { settings: p, base, fg } = source
  const width = p.texture === 'cloud' || p.texture === 'fbm' ? 128 : p.texture === 'fluid' ? 224 : 512
  const height = width * 0.75
  const raw = surface(width, height)
  const out = surface(width, height)
  render(raw, art, p, 0)
  filters(raw, out, surface(12, 9), p, rgb(base), rgb(fg))
  if (p.zoom === 100) return out.canvas
  const scale = p.zoom / 100
  raw.translate(width / 2, height / 2)
  raw.scale(scale, scale)
  raw.drawImage(out.canvas, -width / 2, -height / 2)
  return raw.canvas
}

function clearSurface() {
  const root = document.documentElement.style
  root.removeProperty('--dialog-art')
  root.removeProperty('--dialog-tone')
}

export function useDialogSurface(scene?: SceneSource) {
  const key = useMemo(() => scene && JSON.stringify(scene), [scene])
  useEffect(() => {
    const root = document.documentElement.style
    if (!key) return clearSurface()
    const source: SceneSource = JSON.parse(key)
    let cancelled = false
    let idle = 0
    const reader = new FileReader()
    // Retain the last frame during a track change. Never replace it with a
    // late cover decode or encode from an earlier selection.
    void loadArtwork(source).then(art => {
      if (cancelled) return
      idle = requestIdleCallback(() => {
        const frame = paint(source, art)
        // Tiny labels, their arrow and native selects use an untextured solid tint.
        const average = surface(1, 1)
        average.imageSmoothingQuality = 'high'
        average.drawImage(frame, 0, 0, 1, 1)
        const [r, g, b] = average.getImageData(0, 0, 1, 1).data
        reader.onload = () => {
          if (cancelled) return
          root.setProperty('--dialog-tone', 'rgb(' + [r, g, b].join(' ') + ')')
          root.setProperty('--dialog-art', 'url("' + reader.result + '")')
        }
        frame.toBlob(blob => {
          if (!cancelled && blob) reader.readAsDataURL(blob)
        }, 'image/webp', 0.92)
      }, { timeout: 350 })
    })
    return () => {
      cancelled = true
      cancelIdleCallback(idle)
      reader.abort()
    }
  }, [key])
  useEffect(() => clearSurface, [])
}
