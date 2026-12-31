import React, { useEffect } from 'react'
import { flushSync } from 'react-dom'
import { scaleTarget } from './scaleTarget'
import { stageBlendFrame, watchStageBlend } from './stageBackground'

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
export function StageReady({ port, mode, rendered, timeout = 5000, selection, onDraw, followBlend }) {
  useEffect(() => {
    let cancelled = false
    let frame = 0
    // 首帧准备与宿主共用加载时限。软光栅化下花笺可能仍在编译，不能先按固定帧数重建舞台。
    const drawDeadline = performance.now() + timeout - 800
    let stopBlend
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
        if (performance.now() < drawDeadline) frame = requestAnimationFrame(check)
        else port.postMessage({ stageStatus: 'error', reason: 'stylesheet', mode })
        return
      }
      const preparing = root?.querySelector('[data-folia-initializing]:not([inert] *)')
      // 町景先插入隐藏画布。软件绘制还需等首次提交的栅栏完成，画布可见时可能仍在排队。
      // 只看外壳的子节点会让副轨先于原词出现，旧场景的画布也不能充当首帧。
      // 上游在无法创建 WebGL 上下文时会显示居中的纯文字原词，仍应同步它的副轨。
      const plain = rendered === 'machi' && root?.querySelector('.pointer-events-none.flex.items-center.text-center:not([inert] *)')
      // 花火的容器先于运行时挂载，画布在着色器链接完毕才加入当前容器。
      // 仅明确的文字降级可无画布就绪，过渡中的旧场景和背景画布不能充当首帧。
      const hanabi = rendered === 'hanabi' && root?.querySelector('[data-lm-hanabi]:not([inert] *)')
      const waitingForCanvas = rendered === 'hanabi'
        ? !hanabi || (hanabi.dataset.lmHanabi !== 'fallback' && !hanabi.querySelector('canvas')?.checkVisibility({
            visibilityProperty: true, opacityProperty: true
          }))
        : rendered === 'machi' && !plain?.textContent?.trim() && !Array.from(root?.querySelectorAll('canvas') ?? [])
        .some(canvas => !canvas.closest('[inert]') && !canvas.hasAttribute('data-lm-pending') && canvas.clientWidth && canvas.clientHeight &&
          canvas.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      // 首帧可能只挂载外层容器。不能把内层尚未挂载误报成已切换到普通混合。
      const waitingForBlend = followBlend && !stageBlendFrame(rendered, root)
      if (waitingForCanvas || preparing || waitingForBlend || !root?.childElementCount) {
        if (performance.now() < drawDeadline) frame = requestAnimationFrame(check)
        else port.postMessage({ stageStatus: 'error', reason: waitingForCanvas ? rendered + '-draw' : preparing || waitingForBlend ? 'first-draw' : 'empty-stage', mode })
        return
      }
      // 首帧与背景合成方式一起交付，后续透明参数变化才单独通知宿主。
      const watcher = followBlend && watchStageBlend(rendered, blend => {
        if (!cancelled) port.postMessage({ stageStatus: 'blend', mode, blend })
      })
      stopBlend = watcher?.stop
      // 首次确认时才挂载副轨。必须先提交对应的文字层，再允许宿主将这个舞台当作就绪。
      flushSync(() => onDraw(selection))
      if (cancelled) return
      port.postMessage({ stageStatus: 'ready', mode, rendered, blend: watcher?.initial })
    }
    frame = requestAnimationFrame(check)
    return () => {
      cancelled = true
      stopBlend?.()
      cancelAnimationFrame(frame)
    }
  }, [port, mode, rendered, timeout, selection, onDraw, followBlend])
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
