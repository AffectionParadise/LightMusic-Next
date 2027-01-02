import { performance } from 'node:perf_hooks'
import { launchDebugApplication } from './debug-transport.mjs'
import { pvActionTiming } from './pv-action-timing.mjs'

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
  // send 仍在栈内只能证明命令发送尚未返回，无法证明驱动调用过自己的关闭入口。
  if (/WebSocketTransport\.close(?:AndWait)?\b/.test(stack)) return 'transport'
  if (/WebSocketTransport\.send\b/.test(stack)) return 'send'
  return 'other'
}

// 只解析跟踪目标所需的小报文。格式变化或解析失败不能干扰驱动接收、处理原始数据。
function packet(data) {
  if (data.length > 65536) return
  try { return JSON.parse(data.toString()) } catch { return undefined }
}

function trackedClick(phase) {
  return phase === 'entry-click' || phase === 'shot-close'
}

// 只记录历史失败步骤的按下和松开，不保留键值、文本、坐标或协议标识。
function inputAction(phase, method, message) {
  if (method === 'Input.dispatchKeyEvent' && phase === 'space-eExtra') {
    const action = packet(message)?.params?.type
    if (['rawKeyDown', 'keyDown', 'keyUp'].includes(action)) return action
  }
  if (method === 'Input.dispatchMouseEvent' &&
      (trackedClick(phase) || /^matrix-\d+x\d+-[\d.]+-(Easy|Pro|Mobile)$/.test(phase))) {
    const action = packet(message)?.params?.type
    if (['mousePressed', 'mouseReleased'].includes(action)) return action
  }
}

// 只在追踪模式保留尚未完成的命令头。最后发出的命令可能早已收到回复，不能用它推断阻塞点。
function watchCommands(ws, { phase, report, timing }) {
  timing?.socket(ws)
  const targets = new Map(), retired = new Map(), pending = new Map()
  const recent = []
  let inputs = 0
  let sent = 0, replies = 0, evicted = 0, peak = 0, lastReply, receivedAt
  // Target 事件可能由父会话转发。只在关闭与崩溃时查找当前目标，不能把父页面当成出错的子帧。
  function targetType(id) {
    if (typeof id === 'string' && id) {
      for (const target of targets.values()) if (target.id === id) return target.type
    }
    return 'unknown'
  }
  function receive(data) {
    const head = typeof data === 'string' ? data.slice(0, 96) : data.toString('utf8', 0, 96)
    const event = /^\{"method":"(Inspector\.(?:detached|targetCrashed)|Target\.targetCrashed)"/.exec(head)?.[1]
    if (event) {
      const { sessionId, params } = packet(data) ?? {}
      if (event === 'Target.targetCrashed') {
        const code = Number.isSafeInteger(params?.errorCode) ? params.errorCode : undefined
        report({ event, target: targetType(params?.targetId), code })
        return
      }
      // 分离原因是自由文本。只接受已知的原因代号，避免把地址等内容带进记录。
      const reasons = ['replaced_with_devtools', 'target_closed', 'canceled_by_user']
      const reason = event === 'Inspector.detached' && reasons.includes(params?.reason) ? params.reason : undefined
      report({ event, target: targets.get(sessionId)?.type ?? 'unknown', reason })
      return
    }
    if (/^\{"method":"Target\.(?:attachedToTarget|detachedFromTarget)"/.test(head)) {
      const { method, params } = packet(data) ?? {}
      const id = params?.sessionId
      if (typeof id !== 'string') return
      if (method === 'Target.attachedToTarget') {
        const type = params.targetInfo?.type
        retired.delete(id)
        targets.set(id, {
          id: params.targetInfo?.targetId, type: type === 'iframe' || type === 'page' ? type : 'other', detached: false
        })
      } else {
        const target = targets.get(id)
        if (target) {
          target.detached = true
          target.detachedPhase = phase()
          // 驱动可能在收到分离通知之后才发出 Page.enable。短暂保留类型，不延用旧目标编号。
          if (id.length <= 128) {
            if (retired.size >= 64) retired.delete(retired.keys().next().value)
            retired.set(id, { type: target.type, detached: true, detachedPhase: target.detachedPhase })
          }
        }
        if (target?.type === 'page') report({ event: 'page-detached' })
        targets.delete(id)
      }
      return
    }
    if (!pending.size) return
    const id = Number(/^\{"id":(\d+)[,}]/.exec(head)?.[1])
    const request = pending.get(id)
    if (!request) return
    timing?.received(id)
    pending.delete(id)
    replies++
    lastReply = request.method
    receivedAt = performance.now()
    if (request.step) request.step.reply = receivedAt
    // 一次点击包含多次跨帧检查。早期耗时的定位可能已离开最近步骤，迟到的回复也要关联原来的动作。
    if (receivedAt - request.at >= 500 &&
        (trackedClick(request.phase) || request.phase === 'entry-frame' || request.phase === 'space-eExtra' ||
          request.phase.startsWith('matrix-'))) {
      report({ event: 'slow-reply', requestPhase: request.phase, method: request.method,
        target: request.target?.type, replyMs: Math.round(receivedAt - request.at) })
    }
    if (request.input) {
      const reply = packet(data)
      const result = reply?.error ? 'error' : reply?.result ? 'ok' : 'unknown'
      report({ event: 'input-reply', input: request.input, requestPhase: request.phase, result })
    }
    // Playwright 处理子帧卸载时可能向已消失的会话发送 Page.enable，单独标记这类协议回复。
    if (request.method !== 'Page.enable') return
    const code = packet(data)?.error?.code
    if (!Number.isInteger(code)) return
    report({
      event: 'page-enable-error', code, requestPhase: request.phase,
      target: request.target?.type ?? 'unknown', detached: request.target?.detached,
      detachedWhenSent: request.detachedWhenSent, detachedPhase: request.target?.detachedPhase
    })
  }
  function remember(id, method, message) {
    if (['Browser.close', 'Page.close', 'Target.closeTarget'].includes(method)) {
      const { params, sessionId } = packet(message) ?? {}
      const target = method === 'Target.closeTarget' ? targetType(params?.targetId)
        : method === 'Browser.close' ? 'browser' : targets.get(sessionId)?.type ?? 'unknown'
      report({ event: 'close-command', method, target })
    }
    if (!Number.isSafeInteger(id)) return
    sent++
    // 保留发出时的对象，避免复用标识后将旧回复归给新文档。丢失的回复不能无限占用记录。
    // 当前驱动把会话放在命令末尾。只看尾部，避免解析截图、执行脚本和按键内容。
    const sessionId = /,"sessionId":"([^"\\]{1,128})"\}$/.exec(message.slice(-160))?.[1]
    const target = targets.get(sessionId) ?? retired.get(sessionId)
    if (pending.size >= 256) {
      pending.delete(pending.keys().next().value)
      evicted++
    }
    // 目标对象还会收到分离通知。冻结发送时的状态，区分在途卸载与驱动事后查询。
    const request = { phase: phase(), method, target, detachedWhenSent: target?.detached, at: performance.now() }
    // 只保留最近的协议步骤。等待定位时最后一个已回复的命令与仍在途的命令同样重要。
    request.step = { at: request.at, phase: request.phase, method, target: target?.type }
    if (recent.length === 16) recent.shift()
    recent.push(request.step)
    const action = inputAction(request.phase, method, message)
    timing?.sent(id, method, target?.type, action)
    if (action) {
      // 这里在原 send 之前，只能说明驱动已发起调用。是否送达由编辑器和协议回复独立确认。
      request.input = ++inputs
      report({ event: 'input-call', input: request.input, action })
    }
    pending.set(id, request)
    peak = Math.max(peak, pending.size)
  }
  function snapshot() {
    const now = performance.now()
    const requests = Array.from(pending.values())
    const detached = requests.filter(request => request.target?.detached).length
    const oldest = requests.slice(0, 3).map(request => ({
      method: request.method, phase: request.phase, input: request.input, ageMs: Math.round(now - request.at),
      target: request.target?.type ?? 'unknown', detached: request.target?.detached,
      detachedWhenSent: request.detachedWhenSent, detachedPhase: request.target?.detachedPhase
    }))
    return { sent, replies, evicted, peak, pending: pending.size, detached, oldest, lastReply,
      replyAgeMs: receivedAt === undefined ? undefined : Math.round(now - receivedAt) }
  }
  function steps() {
    const now = performance.now()
    return recent.map(({ at, reply, method, phase, target }) => ({
      phase, method, target, ageMs: Math.round(now - at),
      replyMs: reply === undefined ? undefined : Math.round(reply - at)
    }))
  }
  ws.on('message', receive)
  ws.once('close', () => {
    ws.off('message', receive)
    targets.clear()
    retired.clear()
    pending.clear()
  })
  return { remember, snapshot, steps }
}

export function watchPvSocket(socket, record, trace) {
  // Playwright 内置 ws 在升级成功后把实例挂在本条连接上。版本不匹配时只报告 TCP 层。
  const key = Object.getOwnPropertySymbols(socket).find(s => s.description === 'websocket')
  const ws = key && socket[key]
  const supported = ws?._socket === socket && !!ws._receiver?.prependOnceListener
  let first, lastMethod, commands
  const restore = []
  const emit = (event, code, source) => {
    // 先冻结两份快照，分行输出。即使观察器限制单行长度，连接首事件也不能被几何明细挤掉。
    const action = !first && commands ? trace.timing?.snapshot() : undefined
    const boundary = !first && commands ? { commands: commands.snapshot() } : undefined
    first ??= event
    record({ event, first, code, source, lastMethod, read: socket.bytesRead, written: socket.bytesWritten, ...boundary })
    if (action) trace.report({ event: 'disconnect-action-timing', ...action })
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
    ws._receiver.prependOnceListener('conclude', code => emit('peer-close', code))
    ws._receiver.prependOnceListener('error', error => emit('protocol-error', errorCode(error)))
    // 只有 close 事件时也必须先拍下待回复队列，再释放记录。
    ws.once('close', code => emit('ws-closed', code))
    if (trace) {
      commands = watchCommands(ws, trace)
      trace.observeSteps?.(commands.steps)
    }
    observe(ws, 'close', code => emit('client-close', code, caller()))
    observe(ws, 'terminate', () => emit('client-terminate', undefined, caller()))
    observe(ws, 'send', message => {
      // 只读取命令标识和方法名，额外的会话跟踪仅用于显式追踪。
      if (typeof message !== 'string') return
      const header = /^\{"(?:id":(\d+),")?method":"([A-Za-z]+\.[A-Za-z]+)"/.exec(message.slice(0, 110))
      if (!header) return
      lastMethod = header[2]
      commands?.remember(Number(header[1]), lastMethod, message)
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

// 跨进程时间使用上下界。负值保留断开早于退出通知的情况，缺任一端时不推断。
function elapsedRange(from, to) {
  if (from && to && [from.earliest, from.latest, to.earliest, to.latest].every(Number.isFinite))
    return [Math.floor(to.earliest - from.latest), Math.ceil(to.latest - from.earliest)]
}

export function pvTransport(verbose, output = line => console.log('PV-WIRE', JSON.stringify(line))) {
  const start = performance.now()
  const seen = new Set()
  let phase = 'launch', interruption, rendererCode
  let requestTime, earlyQuit
  let intent, accepted, willQuit, jsExit, launcherEnd, browserEnd, stderrEnd, windowClose, failure
  let pageDetached, pageClosed, contextClosed, pageCrashed, closeCommand
  let steps, clickStarted, entrySteps
  const timing = verbose && pvActionTiming(detail => report('driver', detail))
  const ended = {}
  let ambiguous = false, explicit = false, mainClosed = false
  function point() {
    const at = performance.now() - start
    return { earliest: at, latest: at }
  }
  function report(side, detail) {
    output({ ms: Math.round(performance.now() - start), phase, side, ...detail })
  }
  function attach(request) {
    const side = roleOf(request)
    if (!side) return
    request.once('upgrade', (response, socket) => {
      if (!['127.0.0.1', '::1'].includes(socket.remoteAddress)) return
      if (seen.has(side)) ambiguous = true
      const trace = verbose && side === 'renderer' && {
        timing,
        phase: () => phase,
        observeSteps(read) { steps = read },
        report(detail) {
          // 页面会话可能先于整个调试连接消失。子帧卸载和子帧崩溃都不能算整页中断。
          if (detail.event === 'page-detached') pageDetached ??= point()
          if (detail.target === 'page' && ['Inspector.targetCrashed', 'Target.targetCrashed'].includes(detail.event))
            pageCrashed ??= point()
          if (detail.event === 'close-command' && ['page', 'browser'].includes(detail.target)) closeCommand ??= point()
          report(side, detail)
        }
      }
      const supported = watchPvSocket(socket, detail => {
        // 主进程调试端可以先主动关闭，不能用它代替渲染端的首个传输事件。
        if (verbose) ended[side] ??= { ...point(), event: detail.event, source: detail.source, code: detail.code, phase }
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
      if (verbose) report(side, {
        event: supported ? 'connected' : 'tcp-only',
        compressed: /\bpermessage-deflate\b/i.test(response.headers['sec-websocket-extensions'] ?? '')
      })
    })
  }
  return {
    elapsed: () => performance.now() - start,
    lifecycle(event, interval) {
      if (!verbose) return
      // 退出管道可能晚于控制连接到达。仅在事件已到达或整个时间区间都早于请求时归为提前退出。
      if ((event === 'quit-intent' || event === 'window close') &&
          (!requestTime || interval?.latest < requestTime.earliest)) earlyQuit ??= event
      if (event === 'quit-intent') intent ??= interval
      if (event === 'window close') windowClose ??= interval
      if (event === 'page-closed') pageClosed ??= point()
      if (event === 'context-closed') contextClosed ??= point()
      if (event === 'quit-accepted') accepted ??= interval
      if (event === 'will-quit') willQuit ??= interval
      // Electron 触发 JavaScript 的退出回调后，原生主进程与控制连接仍可能存活。
      if (/^process-exit \d+$/.test(event)) jsExit ??= interval
      if (event === 'launcher-exit') launcherEnd ??= point()
      // 启动壳和 Electron 主进程均已退出时，继承的管道和调试连接仍可能在其他进程内保持打开。
      if (event === 'process-gone Browser') browserEnd ??= interval
      if (event === 'stderr-end') stderrEnd ??= point()
      report('lifetime', { event, ...interval })
    },
    summarizeExit() {
      // 管道排队可能使外层日志的行间隔比实际耗时长或短。等进程和管道交接后再汇总。
      if (!verbose) return
      const { main, renderer: rendererEnd } = ended
      report('driver', {
        event: 'exit-summary', mainEvent: main?.event, mainSource: main?.source, mainPhase: main?.phase,
        rendererEvent: rendererEnd?.event, rendererSource: rendererEnd?.source,
        rendererPhase: rendererEnd?.phase, firstCode: rendererEnd?.code, webSocketCode: rendererCode, earlyQuit,
        mainToFailureMs: elapsedRange(main, failure),
        rendererToFailureMs: elapsedRange(rendererEnd, failure),
        pageDetachedToFailureMs: elapsedRange(pageDetached, failure),
        pageClosedToFailureMs: elapsedRange(pageClosed, failure),
        contextClosedToFailureMs: elapsedRange(contextClosed, failure),
        pageCrashedToFailureMs: elapsedRange(pageCrashed, failure),
        closeCommandToFailureMs: elapsedRange(closeCommand, failure),
        windowCloseToFailureMs: elapsedRange(windowClose, failure),
        intentToFailureMs: elapsedRange(intent, failure),
        requestToMainMs: elapsedRange(requestTime, main),
        requestToIntentMs: elapsedRange(requestTime, intent),
        intentToAcceptedMs: elapsedRange(intent, accepted),
        acceptedToWillQuitMs: elapsedRange(accepted, willQuit),
        intentToWillQuitMs: elapsedRange(intent, willQuit),
        willQuitToJsExitMs: elapsedRange(willQuit, jsExit),
        jsExitToRendererMs: elapsedRange(jsExit, rendererEnd),
        willQuitToRendererMs: elapsedRange(willQuit, rendererEnd),
        browserToRendererMs: elapsedRange(browserEnd, rendererEnd),
        browserToStderrMs: elapsedRange(browserEnd, stderrEnd),
        stderrToRendererMs: elapsedRange(stderrEnd, rendererEnd),
        rendererToLauncherMs: elapsedRange(rendererEnd, launcherEnd)
      })
    },
    async launch(run) {
      const app = await launchDebugApplication(run, attach)
      if (timing && !ambiguous) {
        let observed = false
        try { observed = timing.connect(app) } catch { /* 私有接口不可用时仍检查两条原始连接。 */ }
        report('driver', { event: 'dispatch-observer', observed })
      }
      return app
    },
    mark(next) {
      if (phase === next) return
      if (next === 'cleanup') requestTime ??= point()
      if (verbose && next === 'diagnosis' && !failure) {
        failure = point()
        report('driver', { event: 'first-failure' })
        // 诊断本身也会向页面发请求。在读状态或截图之前记录首错时的协议现场。
        if (!ambiguous && steps) report('driver', { event: 'failure-steps', steps: steps() })
        if (!ambiguous && entrySteps && phase === 'entry-frame')
          report('driver', { event: 'entry-click-steps', steps: entrySteps })
      }
      if (verbose && trackedClick(phase) && clickStarted !== undefined) {
        const ms = Math.round(performance.now() - clickStarted)
        const completed = next === (phase === 'entry-click' ? 'entry-frame' : 'shot-return')
        report('driver', { event: phase + '-result', durationMs: ms, completed })
        if (!failure && !ambiguous && steps && (ms >= 500 || next === 'entry-frame')) {
          const recent = steps().filter(row => row.phase === phase)
          if (ms >= 500) report('driver', { event: phase + '-steps', steps: recent })
          // 等待挂载时的轮询会挤掉入口点击。仅在本次等待失败时补发尚未输出的快照。
          else entrySteps = recent
        }
      }
      if (timing && !ambiguous) {
        timing.finish()
        if (trackedClick(next) || next === 'space-eExtra' || next.startsWith('matrix-')) timing.begin(next)
      }
      if (next !== 'entry-frame') entrySteps = undefined
      clickStarted = verbose && trackedClick(next) ? performance.now() : undefined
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
      if (earlyQuit) throw Error('测试请求退出之前已收到原生关闭意图 ' + earlyQuit)
      if (verbose && (ambiguous || seen.size !== 2)) throw Error('未能唯一识别两条控制连接')
    }
  }
}
