// Only bundled, sandboxed visualizers get this clock. Their Window has an
// independent animation queue, even when the outer stage is rate limited.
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
      // A callback can cancel another callback in this frame. New callbacks
      // belong to the next frame, even if they remove themselves immediately.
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
  // Sandboxed srcdoc has an opaque origin. Send just the numeric limit.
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
  // Keep the doctype and charset ahead of the clock, and install it before
  // the visualizer or its engine can cache requestAnimationFrame.
  const script = '<script>' + embeddedSampling() + '(' + install.toString() + ')(' + rate + ')</script>'
  frame.srcdoc = html.replace(/<script\b/i, token => script + token)
}
