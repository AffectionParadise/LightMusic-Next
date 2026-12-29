import { useSyncExternalStore } from 'react'
import type { State } from '../../../shared/model'
import { privateMode } from '../../../shared/playHistory'

// 导出期间舞台与宿主背景共同停用实时增强，不能由设置预览或导出主动触发分析。
let exporting = false
const event = 'folia-export-status'
const subscribe = (change: () => void) => {
  window.addEventListener(event, change)
  return () => window.removeEventListener(event, change)
}
export function setExporting(active: boolean) {
  exporting = active
  window.dispatchEvent(new Event(event))
}
export function useExporting() {
  return useSyncExternalStore(subscribe, () => exporting)
}

// 只读取后台已经发布的特征。混音衔接方案可能不可用，但其本曲拍点仍可通过独立校验。
export function playbackAnalysis(s: State, enabled: boolean) {
  const p = s.prefs
  if (!enabled || s.session < 0 || p.powerSave || p.mixSuspend || s.privateTrack || privateMode(s)) return
  const scan = s.foliaScan
  if (p.foliaAnalysis && scan?.session === s.session && !scan.timedOut &&
      (scan.status === 'ready' || scan.status === 'partial') && scan.data &&
      (p.foliaAnalysis !== 'cached' || scan.cached)) return scan.data
  const mix = s.autoMix
  if (p.foliaBeatPulse && p.transition === 'automix' && mix?.session === s.session &&
      mix.status !== 'unsupported' && mix.status !== 'analyzing') return mix.analysis
}
