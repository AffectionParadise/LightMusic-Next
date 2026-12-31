import type { Bridge } from '../../../shared/model'
import { playbackBridge } from './playbackBridge'

// 页面入口与音频引擎共享同一个桥接实例，加载播放器页面前无需创建媒体元素或音频图。
declare global {
  interface Window {
    light: Bridge
  }
}
export const role = location.hash.slice(1) || 'main'
export const api = ['main', 'mini', 'desktop'].includes(role) && typeof window.light?.onQueueUpdate === 'function'
  ? playbackBridge(window.light, role === 'main')
  : window.light
