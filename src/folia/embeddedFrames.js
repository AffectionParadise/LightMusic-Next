// 仅向内置沙箱可视化组件提供时钟。外层限帧时，其窗口仍有独立动画队列。
let rate = 0

import { embeddedSampling } from './sampling'
import { isSoftwarePlayback } from './pixiPausedFrames'
import { createFoliumPacer, foliumRate } from './foliumPacing'

function install(initialRate, admit, software) {
  // 在内嵌引擎第一次创建 WebGL 上下文前确定预算，不暴露宿主设置或消息端口。
  Object.defineProperty(window, '__lmSoftwarePlayback', { value: software })
  // 软件模式下切换三维场景时，再建一个临时上下文也要等待前一批 GPU 命令。
  // 仅为当前内置文档确认一次真实画布，失效时立即撤销，不传递画布和设备信息。
  const proto = software && window.HTMLCanvasElement?.prototype
  if (proto && window.WebGL2RenderingContext) {
    const get = proto.getContext
    proto.getContext = function observe(kind) {
      const gl = get.apply(this, arguments)
      if (kind === 'webgl2' && this.isConnected && gl && !gl.isContextLost()) {
        if (proto.getContext === observe) proto.getContext = get
        const notify = live => window.parent.postMessage({ lmEmbeddedGL2: live }, '*')
        this.addEventListener('webglcontextlost', () => notify(false), { once: true })
        window.addEventListener('pagehide', () => notify(false), { once: true })
        notify(true)
      }
      return gl
    }
  }
  let fps = initialRate
  let next = 0
  let scheduled = null
  const callbacks = new Map()
  const request = window.requestAnimationFrame.bind(window)
  const cancel = window.cancelAnimationFrame.bind(window)
  function schedule() {
    if (scheduled === null && callbacks.size) scheduled = request(flush)
  }
  function flush(now) {
    scheduled = null
    if (admit(now, fps)) {
      // 只遍历本帧开始时已有的回调。取消立即生效，新回调从下一帧开始。
      const through = next
      for (const [id, callback] of callbacks) {
        if (id > through) break
        callbacks.delete(id)
        try {
          callback.call(window, now)
        } catch (error) {
          window.reportError(error)
        }
      }
    }
    schedule()
  }
  window.requestAnimationFrame = callback => {
    const id = ++next
    callbacks.set(id, callback)
    schedule()
    return id
  }
  window.cancelAnimationFrame = id => {
    callbacks.delete(id)
    if (!callbacks.size && scheduled !== null) {
      cancel(scheduled)
      scheduled = null
    }
  }
  window.addEventListener('message', ({ source, data }) => {
    if (source !== window.parent || !Number.isInteger(data?.foliaRate)) return
    if (data.foliaRate >= 0 && data.foliaRate <= 120) fps = data.foliaRate
  })
}

function notify(frame) {
  // 沙箱 srcdoc 的来源不透明，只传数值上限。
  frame.contentWindow?.postMessage({ foliaRate: rate }, '*')
}

export function setEmbeddedRate(limit, idle, preview = false) {
  const next = foliumRate(Number(limit), preview, idle)
  if (next === rate) return
  rate = next
  document.querySelectorAll('#stage iframe[data-folia-clock]').forEach(notify)
}

export function mountEmbedded(frame, html) {
  frame.dataset.foliaClock = ''
  frame.addEventListener('load', () => notify(frame), { once: true })
  // 保留前置的文档类型和字符集，在引擎缓存 requestAnimationFrame 之前安装时钟。
  const script = '<script>' + embeddedSampling() + '(' + install.toString() + ')(' +
    rate + ',(' + createFoliumPacer.toString() + ')(),' + isSoftwarePlayback() + ')</script>'
  frame.srcdoc = html.replace(/<script\b/i, token => script + token)
}
