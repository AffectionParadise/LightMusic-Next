import { channel } from 'node:diagnostics_channel'
import { performance } from 'node:perf_hooks'

// 同一轮启动会建立两条独立的本机连接。只在启动期间识别它们，不修改公共原型，不留端口、路径和报文。
function roleOf(request) {
  if (request.getHeader('upgrade') !== 'websocket') return
  if (!/^(?:127\.0\.0\.1|\[::1\]|localhost):\d+$/.test(request.getHeader('host'))) return
  if (/^\/devtools\/browser\/[\da-f-]+$/i.test(request.path)) return 'renderer'
  if (/^\/[\da-f-]{36}$/i.test(request.path)) return 'main'
}

function errorCode(error) {
  return /^(?:E[A-Z0-9_]+|WS_ERR_[A-Z_]+)$/.test(error?.code) ? error.code : 'unknown'
}

// 只在发生关闭时取调用方类别。接收器发现错误后也会主动回送关闭帧，不能算作驱动主动发起。
function caller() {
  const stack = new Error().stack ?? ''
  if (stack.includes('receiverOnConclude')) return 'reply'
  if (stack.includes('receiverOnError')) return 'protocol'
  if (stack.includes('TCP.onStreamRead')) return 'read'
  if (stack.includes('WebSocketTransport.')) return 'transport'
  return 'other'
}

// 只解析跟踪目标所需的小报文。格式变化或解析失败不能干扰驱动接收、处理原始数据。
function packet(data) {
  if (data.length > 65536) return
  try { return JSON.parse(data.toString()) } catch { return undefined }
}

// 切换预览时，Playwright 可能在处理子帧卸载的途中向已消失的会话发送 Page.enable。
// 只在追踪模式的渲染连接上按请求标识关联回复，不把协议回复交给连接关闭判定。
function watchPageRequests(ws, { phase, report }) {
  const targets = new Map(), pending = new Map()
  function receive(data) {
    const head = typeof data === 'string' ? data.slice(0, 96) : data.toString('utf8', 0, 96)
    if (/^\{"method":"Target\.(?:attachedToTarget|detachedFromTarget)"/.test(head)) {
      const { method, params } = packet(data) ?? {}
      const id = params?.sessionId
      if (typeof id !== 'string') return
      if (method === 'Target.attachedToTarget') {
        const type = params.targetInfo?.type
        targets.set(id, { type: type === 'iframe' || type === 'page' ? type : 'other', detached: false })
      } else {
        const target = targets.get(id)
        if (target) target.detached = true
        targets.delete(id)
      }
      return
    }
    if (!pending.size) return
    const id = Number(/^\{"id":(\d+)[,}]/.exec(head)?.[1])
    const request = pending.get(id)
    if (!request) return
    pending.delete(id)
    const code = packet(data)?.error?.code
    if (!Number.isInteger(code)) return
    report({
      event: 'page-enable-error', code, requestPhase: request.phase,
      target: request.target?.type ?? 'unknown', detached: request.target?.detached
    })
  }
  ws.on('message', receive)
  ws.once('close', () => {
    ws.off('message', receive)
    targets.clear()
    pending.clear()
  })
  return message => {
    const { id, sessionId } = packet(message) ?? {}
    if (!Number.isSafeInteger(id)) return
    // 保留发出时的对象，避免复用标识后将旧回复归给新文档。丢失的回复不能无限占用记录。
    if (pending.size >= 256) pending.delete(pending.keys().next().value)
    pending.set(id, { phase: phase(), target: targets.get(sessionId) })
  }
}

export function watchPvSocket(socket, record, trace) {
  // Playwright 内置 ws 在升级成功后把实例挂在本条连接上。版本不匹配时只报告 TCP 层。
  const key = Object.getOwnPropertySymbols(socket).find(s => s.description === 'websocket')
  const ws = key && socket[key]
  const supported = ws?._socket === socket && !!ws._receiver?.prependOnceListener
  let first, lastMethod
  const restore = []
  const emit = (event, code, source) => {
    first ??= event
    record({ event, first, code, source, lastMethod, read: socket.bytesRead, written: socket.bytesWritten })
  }
  function observe(target, name, before) {
    const original = target[name]
    if (typeof original !== 'function') return
    const own = Object.hasOwn(target, name)
    function wrapped(...args) {
      before(...args)
      return Reflect.apply(original, this, args)
    }
    target[name] = wrapped
    restore.push(() => {
      if (target[name] !== wrapped) return
      if (own) target[name] = original
      else delete target[name]
    })
  }
  if (supported) {
    const remember = trace ? watchPageRequests(ws, trace) : undefined
    ws._receiver.prependOnceListener('conclude', code => emit('peer-close', code))
    ws._receiver.prependOnceListener('error', error => emit('protocol-error', errorCode(error)))
    ws.once('close', code => emit('ws-closed', code))
    observe(ws, 'close', code => emit('client-close', code, caller()))
    observe(ws, 'terminate', () => emit('client-terminate', undefined, caller()))
    observe(ws, 'send', message => {
      // 从命令头识别最近的方法，追踪时也只将 Page.enable 交给目标核验。
      if (typeof message !== 'string') return
      const method = /^\{"(?:id":\d+,"|)method":"([A-Za-z]+\.[A-Za-z]+)"/.exec(message.slice(0, 110))?.[1]
      if (method) lastMethod = method
      if (method === 'Page.enable') remember?.(message)
    })
  }
  // 先于 ws 的自动 end/destroy 观察对端 FIN 和系统错误。Node 的读错误会先 destroy(err) 再发 error。
  socket.prependOnceListener('end', () => emit('tcp-fin'))
  socket.prependOnceListener('error', error => emit('tcp-error', errorCode(error)))
  observe(socket, 'end', () => emit('client-end', undefined, caller()))
  observe(socket, 'destroy', error => {
    const source = caller()
    if (!first) emit(error ? 'tcp-failure' : 'client-destroy', error && errorCode(error), source)
  })
  socket.once('close', hadError => {
    for (const reset of restore) reset()
    emit('tcp-closed', hadError)
  })
  return supported
}

export function pvTransport(verbose, output = line => console.log('PV-WIRE', JSON.stringify(line))) {
  const start = performance.now()
  const seen = new Set()
  let phase = 'launch', interruption, rendererCode
  let ambiguous = false, explicit = false, mainClosed = false
  function report(side, detail) {
    output({ ms: Math.round(performance.now() - start), phase, side, ...detail })
  }
  function attach({ request }) {
    const side = roleOf(request)
    if (!side) return
    request.once('upgrade', (_, socket) => {
      if (!['127.0.0.1', '::1'].includes(socket.remoteAddress)) return
      if (seen.has(side)) ambiguous = true
      const trace = verbose && side === 'renderer' && { phase: () => phase, report: detail => report(side, detail) }
      const supported = watchPvSocket(socket, detail => {
        if (side === 'main') mainClosed = true
        else {
          // FIN 后接收器可能还在解压最后一帧，不能丢掉迟到的关闭帧或协议错误。
          if (detail.event === 'ws-closed') rendererCode = detail.code
          if (['peer-close', 'protocol-error', 'client-close', 'client-terminate'].includes(detail.event)) explicit = true
        }
        if (phase !== 'cleanup') interruption ??= { side, ...detail }
        if (verbose || phase !== 'cleanup') report(side, detail)
      }, trace)
      seen.add(side)
      if (!supported) ambiguous = true
      if (verbose) report(side, { event: supported ? 'connected' : 'tcp-only' })
    })
  }
  return {
    async launch(run) {
      const requests = channel('http.client.request.start')
      requests.subscribe(attach)
      try { return await run() }
      finally { requests.unsubscribe(attach) }
    },
    mark(next) {
      if (phase === next) return
      phase = next
      if (verbose) report('driver', { event: next })
    },
    canRecover() {
      // 明确的关闭帧、驱动主动断开和协议错误必须暴露。仅保留原有的意外断流兜底。
      if (verbose || mainClosed || ambiguous || explicit || rendererCode !== 1006 ||
        seen.size !== 2 || interruption?.side !== 'renderer') return false
      const { first, source, code } = interruption
      return first === 'tcp-fin' || (first === 'tcp-failure' && source === 'read' && code === 'ECONNRESET')
    },
    verify() {
      if (interruption) throw Error('测试结束前控制连接关闭 ' + interruption.side + '/' + interruption.first)
      if (verbose && (ambiguous || seen.size !== 2)) throw Error('未能唯一识别两条控制连接')
    }
  }
}
