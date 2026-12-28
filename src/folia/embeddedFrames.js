// 仅向内置沙箱可视化组件提供时钟。外层限帧时，其窗口仍有独立动画队列。
let rate = 0

import { embeddedSampling } from './sampling'

function install(initialRate) {
  let fps = initialRate
  let last = 0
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
    if (!fps || !last || now - last >= 1000 / fps - 0.75) {
      last = now
      // 本帧回调可取消同帧其他回调，新增回调即便立即注销也归入下一帧。
      for (const id of [...callbacks.keys()]) {
        const callback = callbacks.get(id)
        if (!callback) continue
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

export function setEmbeddedRate(limit, idle) {
  const value = Number(limit) || 0
  const next = idle ? Math.min(value || 15, 15) : value
  if (next === rate) return
  rate = next
  document.querySelectorAll('#stage iframe[data-folia-clock]').forEach(notify)
}

export function mountEmbedded(frame, html) {
  frame.dataset.foliaClock = ''
  frame.addEventListener('load', () => notify(frame), { once: true })
  // 保留前置的文档类型和字符集，在引擎缓存 requestAnimationFrame 之前安装时钟。
  const script = '<script>' + embeddedSampling() + '(' + install.toString() + ')(' + rate + ')</script>'
  frame.srcdoc = html.replace(/<script\b/i, token => script + token)
}
