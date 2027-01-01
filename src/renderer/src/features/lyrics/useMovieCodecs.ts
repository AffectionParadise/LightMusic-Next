import { useEffect, useRef, useState } from 'react'

async function detectEncoder() {
  const ctx = document.createElement('canvas').getContext('2d', { alpha: true, willReadFrequently: true })
  if (!ctx) return false
  ctx.fillStyle = 'rgba(255,255,255,0.5)'
  ctx.fillRect(1, 0, 1, 1)
  const rgba = ctx.getImageData(0, 0, 2, 1).data
  if (rgba[3] !== 0 || rgba[7] < 126 || rgba[7] > 129) return false
  return (await window.light.lyricMovie({ type: 'probe', token: crypto.randomUUID() })) === 'ok'
}

// 基础画布在挂载时检测，昂贵的透明通道验证只在导出区域进入视口后串行执行。
export function useMovieCodecs() {
  const [supported, setSupported] = useState<boolean>()
  const [proRes, setProRes] = useState<boolean>()
  const [vp9, setVp9] = useState<boolean>()
  const [check, retry] = useState({ proRes: true, vp9: true })
  const region = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let mounted = true
    void detectEncoder()
      .then((ok) => {
        if (mounted) setSupported(ok)
      })
      .catch(() => {
        if (mounted) setSupported(false)
      })
    return () => { mounted = false }
  }, [])
  useEffect(() => {
    let mounted = true
    const observer = new IntersectionObserver(entries => {
      if (!mounted || !entries.some(item => item.isIntersecting)) return
      observer.disconnect()
      async function probe(type: 'probeProRes' | 'probeVp9') {
        try {
          return await window.light.lyricMovie({ type, token: crypto.randomUUID() }) === 'ok'
        } catch {
          return false
        }
      }
      // 只重试上次失败的编码器，不能让后台重测改变已经开始导出的格式和取消资格。
      async function verify() {
        if (check.proRes) {
          const result = await probe('probeProRes')
          if (mounted) setProRes(result)
        }
        if (mounted && check.vp9) {
          const result = await probe('probeVp9')
          if (mounted) setVp9(result)
        }
      }
      void verify()
    })
    if (region.current) observer.observe(region.current)
    return () => {
      mounted = false
      observer.disconnect()
    }
  }, [check])
  function checkAgain() {
    if (!proRes) setProRes(undefined)
    if (!vp9) setVp9(undefined)
    retry({ proRes: !proRes, vp9: !vp9 })
  }
  return { supported, proRes, vp9, region, checkAgain }
}
