import type { Track } from '../../../../shared/model'
import { useState, useEffect } from 'react'
import { sample } from '../../lib/artwork'
import { brightness } from '../../../../core/palette'

export function useCover(track: Track | undefined, on: boolean) {
  const [color, change] = useState<{src:string;value:string}>()
  useEffect(() => {
    if (!on || !track?.cover) return
    const src=track.cover
    let current = true
    void sample(track.cover)
      .then((art) => {
        if (current)
          change({src,value:'#' + art.colors[0].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')})
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [track?.cover, on])
  return on && color && track?.cover===color.src ? color.value : ''
}
export function useAutoLight(src: string) {
  const [light, change] = useState<boolean>()
  useEffect(() => {
    if (!src) {
      change(undefined)
      return
    }
    let current = true
    void sample(src)
      .then(({ image }) => {
        if (!current || !image) return
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 16
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.drawImage(image, 0, 0, 16, 16)
        const pixels = ctx.getImageData(0, 0, 16, 16).data
        let total = 0
        for (let i = 0; i < pixels.length; i += 4) {
          total += brightness(
            '#' + ((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]).toString(16).padStart(6, '0')
          )
        }
        const mean = total / 256
        if (mean < 0.27 || mean > 0.39) change(mean > 0.39)
      })
      .catch(() => {
        if (current) change(undefined)
      })
    return () => {
      current = false
    }
  }, [src])
  return src ? light : undefined
}
