import type { App } from 'electron'
import type { State } from '../../shared/model'

// 启动时 GPU 进程可能还没上报。先保留保守预算，收到可用状态后只在硬件与软件之间切换时广播。
export function observeGraphics(app: App, state: Pick<State, 'softwareGraphics'>, changed: () => void) {
  // 强制软件后端也可能报告合成可用，不能仅根据合成状态放开渲染预算。
  const forced = app.commandLine.hasSwitch('disable-gpu') ||
    ['use-angle', 'use-gl'].some(key => app.commandLine.getSwitchValue(key).startsWith('swiftshader'))
  const software = () => {
    if (forced || !app.isHardwareAccelerationEnabled()) return true
    const mode = app.getGPUFeatureStatus().gpu_compositing
    return !/^enabled(?:_|$)/.test(mode) || mode.includes('software')
  }
  const update = () => {
    const next = software()
    if (state.softwareGraphics === next) return
    state.softwareGraphics = next
    changed()
  }
  app.on('gpu-info-update', update)
  state.softwareGraphics = software()
  return () => app.off('gpu-info-update', update)
}
