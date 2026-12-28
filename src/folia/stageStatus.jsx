import React, { useEffect } from 'react'
import { scaleTarget } from './scaleTarget'

// 轻音内置 Folia 舞台的提交、就绪与渲染失败回报（AGPL-3.0，见 resources/folia/LICENSE）。
// 只公开已提交的渲染器，等待 Suspense 加载的模式尚未生效。
export function ActiveMode({ mode, scale }) {
  React.useLayoutEffect(() => {
    // 新渲染器延迟加载时保留原画面。
    if (scale === undefined) return
    const root = document.getElementById('stage')
    if (scale !== 1 && scaleTarget(mode) === 'stage')
      root.style.setProperty('--lm-stage-zoom', String(scale))
    else root.style.removeProperty('--lm-stage-zoom')
  }, [mode, scale])
  React.useLayoutEffect(() => {
    const root = document.getElementById('stage')
    root.dataset.mode = mode
    return () => { delete root.dataset.mode }
  }, [mode])
  return null
}

// 样式表或渲染器加载失败会使内嵌帧保持连接却无内容。向宿主报告具体状态以便重建沙箱。
export function StageReady({ port, mode, rendered }) {
  useEffect(() => {
    let cancelled = false
    let frame = 0
    let attempts = 0
    // 着色器编译由驱动调度，若按帧计时，240 Hz 屏幕仅有 750 毫秒。需在父级五秒超时前留出恢复时间。
    const drawDeadline = performance.now() + 4200
    const check = () => {
      if (cancelled) return
      const root = document.getElementById('stage')
      const links = [...document.querySelectorAll('link[rel="stylesheet"]')]
      let stylesReady = links.length > 0
      try {
        stylesReady &&= links.every((link) => !!link.sheet)
      } catch {
        stylesReady = false
      }
      if (!stylesReady) {
        if (attempts++ < 180) frame = requestAnimationFrame(check)
        else port.postMessage({ stageStatus: 'error', reason: 'stylesheet', mode })
        return
      }
      const preparing = root?.querySelector('[data-folia-initializing]:not([inert] *)')
      if (preparing) {
        if (performance.now() < drawDeadline) frame = requestAnimationFrame(check)
        else port.postMessage({ stageStatus: 'error', reason: 'renderer', mode })
        return
      }
      if (!root?.childElementCount) {
        if (attempts++ < 180) frame = requestAnimationFrame(check)
        else port.postMessage({ stageStatus: 'error', reason: 'renderer', mode })
        return
      }
      port.postMessage({ stageStatus: 'ready', mode, rendered })
    }
    frame = requestAnimationFrame(check)
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
    }
  }, [port, mode, rendered])
  return null
}

export class StageErrorBoundary extends React.Component {
  state = { failed: false, mode: this.props.mode }
  static getDerivedStateFromProps(props, state) {
    return state.mode !== props.mode ? { failed: false, mode: props.mode } : null
  }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error) {
    console.error('Folia stage renderer failed', error)
    this.props.port.postMessage({ stageStatus: 'error', reason: 'renderer', mode: this.props.mode })
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}
