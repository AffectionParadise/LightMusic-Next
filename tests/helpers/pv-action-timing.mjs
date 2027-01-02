import { performance } from 'node:perf_hooks'

// 驱动的动作日志会带入选择器、文本和命中的节点。只取固定的状态，不保存日志原文。
function stepOf(message) {
  if (typeof message !== 'string') return
  const line = message.trimStart()
  if (line.startsWith('locator resolved to ')) return 'found'
  if (line === 'waiting for element to be visible, enabled and stable') return 'checking'
  if (line === 'element is visible, enabled and stable') return 'stable'
  if (line === 'done scrolling') return 'scrolled'
  if (line === 'performing click action') return 'dispatch'
  if (line === 'click action done') return 'done'
  if (line === 'retrying click action') return 'retry'
  if (line.endsWith(' intercepts pointer events')) return 'blocked'
}

// 仅绑定本次启动的进程内驱动和已核实的渲染连接。版本不匹配时保留传输层记录，
// 绝不能把拿不到驱动处理时间写成“排队 0 毫秒”。
function observeDriver(app, ws, { step, handled, reason }) {
  const context = app?._connection?.toImpl?.(app)?._browserContext
  const connection = context?._browser?._connection
  const transport = connection?._transport
  const instrumentation = context?.instrumentation
  if (!ws || transport?._ws !== ws || typeof connection._protocolLogger !== 'function' ||
    typeof instrumentation?.addListener !== 'function' || typeof instrumentation.removeListener !== 'function') return false
  const listener = {
    onCallLog(_object, _metadata, _name, message) { step(stepOf(message)) },
    // 这一刻驱动已拿到可点击点，尚未检查外层 iframe 命中和安装本次输入的拦截器。
    onBeforeInputAction() { step('point') }
  }
  const logger = connection._protocolLogger
  function observe(direction, message) {
    if (direction === 'receive' && Number.isSafeInteger(message?.id)) handled(message.id)
    return Reflect.apply(logger, this, arguments)
  }
  const progress = transport._progress
  const log = progress?.log
  function observeReason(message) {
    // 启动进度可能由主进程与渲染连接共用。原因只归到驱动，另看哪条连接先发出关闭。
    if (typeof message === 'string') {
      if (message.startsWith('<closing ws> Closing websocket due to malformed JSON.')) reason('malformed')
      else if (message.startsWith('<closing ws> Closing websocket due to failed onmessage callback.')) reason('callback')
    }
    return Reflect.apply(log, this, arguments)
  }
  instrumentation.addListener(listener, context)
  connection._protocolLogger = observe
  if (typeof log === 'function') progress.log = observeReason
  ws.once('close', () => {
    instrumentation.removeListener(listener)
    if (connection._protocolLogger === observe) connection._protocolLogger = logger
    if (progress?.log === observeReason) progress.log = log
  })
  return true
}

// 同一轮定位可能跨两个进程，还有并发的视口查询与子帧换算。按命令配对，
// 将发出到收包、收包到驱动分派分开计时，不能把并发请求的耗时直接相加。
export function pvActionTiming(report, now = () => performance.now()) {
  let active, ws, observed = false
  const pending = new Map()
  function step(key) {
    if (!active || !key) return
    if (key === 'retry' || key === 'blocked') active[key]++
    else active.at[key] ??= Math.round(now() - active.start)
  }
  function handled(id) {
    const request = pending.get(id)
    if (!request) return
    pending.delete(id)
    request.handled = now()
    if (request.received !== undefined && request.handled - request.received >= 500) {
      report({ event: 'slow-dispatch', requestPhase: request.phase, method: request.method,
        queueMs: Math.round(request.handled - request.received) })
    }
  }
  function snapshot() {
    if (!active) return
    const { start, at, retry, blocked, requests, truncated } = active
    const end = now()
    let longest, queued, waiting = 0, processing = 0, firstPending
    const location = []
    for (const r of requests) {
      const item = { method: r.method, target: r.target, sent: Math.round(r.sent - start) }
      item.wireMs = Math.round((r.received ?? end) - r.sent)
      if (r.received === undefined) {
        item.waiting = 'wire'
        waiting++
      } else if (observed) {
        item.queueMs = Math.round((r.handled ?? end) - r.received)
        if (r.handled === undefined) {
          item.waiting = 'driver'
          processing++
        }
        if (!queued || item.queueMs > queued.queueMs) queued = item
      }
      if (!longest || item.wireMs > longest.wireMs) longest = item
      // 驱动常常不等待 Runtime.releaseObject。保留首条未结清的类别，不能将它误判为定位卡住。
      if (item.waiting) firstPending ??= item
      if (location.length < 6 && ['DOM.getContentQuads', 'DOM.getFrameOwner', 'DOM.getBoxModel'].includes(r.method))
        location.push(item)
    }
    return { observed, at: { ...at }, retry, blocked, waiting, processing: observed ? processing : undefined,
      count: requests.length, truncated, longest, queued, firstPending, location }
  }
  return {
    socket(socket) { ws = socket },
    connect(app) {
      observed = observeDriver(app, ws, {
        handled, step, reason: reason => report({ event: 'driver-close-reason', reason })
      })
      return observed
    },
    begin(phase) {
      active = { phase, start: now(), at: {}, retry: 0, blocked: 0, requests: [], truncated: false }
    },
    sent(id, method, target, action) {
      if (!active) return
      if (method === 'DOM.getContentQuads') step('quads')
      if (action === 'mousePressed' || action === 'rawKeyDown' || action === 'keyDown') step('pressed')
      if (action === 'mouseReleased' || action === 'keyUp') step('released')
      if (active.requests.length >= 256) {
        active.truncated = true
        return
      }
      const request = { phase: active.phase, method, target, sent: now() }
      active.requests.push(request)
      if (pending.size === 256) pending.delete(pending.keys().next().value)
      pending.set(id, request)
    },
    received(id) {
      const request = pending.get(id)
      if (request) request.received ??= now()
      if (!observed) pending.delete(id)
    },
    snapshot,
    finish() {
      if (active) report({ event: 'action-timing', ...snapshot() })
      active = undefined
    }
  }
}
