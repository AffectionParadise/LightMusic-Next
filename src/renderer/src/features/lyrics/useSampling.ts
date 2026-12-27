import { useEffect, useSyncExternalStore } from 'react'
import type { FoliaSampling } from '../../../../shared/foliaPresentation'

let exporting = false
const event = 'folia-export-status'
const probe = 'folia-probe-sampling'
const result = 'folia-sampling-result'
const subscribe = (change: () => void) => {
  window.addEventListener(event,change)
  return () => window.removeEventListener(event,change)
}
export function setExporting(active: boolean) {
  exporting = active
  window.dispatchEvent(new Event(event))
}

export function useSampling(port: MessagePort | undefined, enabled: boolean) {
  useEffect(() => {
    if (!port || !enabled) return
    const request = () => port.postMessage({ sampleProbe: true })
    const report = ({ data }: MessageEvent) => {
      if (data?.samplingReport) window.dispatchEvent(new CustomEvent(result,{ detail: data.samplingReport }))
    }
    port.addEventListener('message',report)
    window.addEventListener(probe,request)
    return () => {
      port.removeEventListener('message',report)
      window.removeEventListener(probe,request)
    }
  },[port,enabled])
  return useSyncExternalStore(subscribe,() => exporting)
}

export function diagnoseSampling(en: boolean, value: FoliaSampling, show: (text: string) => void) {
  const states: Record<string, [string, string]> = {
    off: ['关闭', 'Off'], on: ['已生效', 'On'], native: ['原生倍率已足够', 'Native scale sufficient'],
    budget: ['超出像素预算', 'Pixel budget exceeded'], unavailable: ['设备不可用', 'Unavailable'],
    requested: ['等待 WebGL 画布', 'Waiting for WebGL']
  }
  const read = (key: string) => Object.hasOwn(states, key) ? states[key][en ? 1 : 0] : '—'
  const receive = ({ detail: d }: CustomEvent) => {
    if (!d || !Number.isFinite(d.ratio) || !Number.isInteger(d.width) || !Number.isInteger(d.height)) return
    clearTimeout(timer)
    const size = d.width ? d.width + ' × ' + d.height : en ? 'No visible canvas' : '当前无可见画布'
    show([size, 'DPR ' + d.ratio.toFixed(2), 'SSAA ' + read(d.ssaa), 'MSAA ' + read(d.msaa),
      '2D ' + read(d.smooth ? 'on' : 'off'), value.autoReload === false ? en ? 'Manual reload' : '手动重载' : ''].filter(Boolean).join(' · '))
  }
  const cancel = () => window.removeEventListener(result,receive as EventListener)
  const timer = setTimeout(() => {
    cancel()
    show(en ? 'Open a Folia playback page first.' : '请先打开正在播放的 Folia 舞台。')
  }, 750)
  window.addEventListener(result,receive as EventListener,{ once: true })
  window.dispatchEvent(new Event(probe))
  return () => { cancel(); clearTimeout(timer) }
}
