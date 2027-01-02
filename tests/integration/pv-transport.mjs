import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { createRequire } from 'node:module'
import { WebSocket, WebSocketServer } from 'ws'
import { pvTransport, watchPvSocket } from '../helpers/pv-transport.mjs'
import { recoverPvWindow } from '../helpers/pv-window.mjs'
import { enduranceRounds } from '../helpers/pv-endurance.mjs'
import { withFrameRemoval } from '../helpers/pv-preview.mjs'
import { diagnosePvFailure, mainClock } from '../helpers/pv-lifetime.mjs'
import { pvProcessTimeline, pvShutdown } from '../helpers/pv-shutdown.mjs'

const path = '/11111111-2222-3333-4444-555555555555'
const { ws: DriverSocket } = createRequire(import.meta.url)('playwright-core/lib/utilsBundle')

async function fixture(t, verbose = true, Client = DriverSocket, perMessageDeflate = false) {
  const log = []
  const wire = pvTransport(verbose, record => log.push(record))
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0, perMessageDeflate })
  const clients = []
  t.after(async () => {
    for (const connection of [...clients, ...server.clients]) connection.terminate()
    await new Promise(resolve => server.close(resolve))
  })
  await once(server, 'listening')
  async function connect(url) {
    const peer = once(server, 'connection')
    const client = new Client('ws://127.0.0.1:' + server.address().port + url)
    clients.push(client)
    await once(client, 'open')
    return { client, peer: (await peer)[0], closed: once(client, 'close') }
  }
  const { main, renderer } = await wire.launch(async () => {
    const main = await connect(path)
    const renderer = await connect('/devtools/browser' + path)
    return { main, renderer }
  })
  wire.mark('editor')
  wire.verify()
  return { wire, main, renderer, connect, log }
}

test('仅本轮渲染调试连接关闭压缩，主进程和后续连接仍按原方案协商', async t => {
  const { wire, main, renderer, connect, log } = await fixture(t, true, DriverSocket, true)
  assert.equal(main.client.extensions, 'permessage-deflate')
  assert.equal(renderer.client.extensions, '')
  const next = await connect('/devtools/browser' + path)
  assert.equal(next.client.extensions, 'permessage-deflate')
  assert.equal(log.find(e => e.event === 'connected' && e.side === 'renderer').compressed, false)
  wire.verify()
})

// 等待另一端确认收到，按真实报文顺序交错子帧释放和迟到回复。
async function transfer(from, to, payload) {
  const received = once(to, 'message')
  from.send(JSON.stringify(payload))
  await received
}

test('窗口状态读取断开时保留原始失败和阶段，仍核对独立的主进程', async () => {
  const log = []
  const wire = pvTransport(true, row => log.push(row))
  wire.mark('resize')
  const original = Error('等待尺寸超时')
  let read = false
  await assert.rejects(diagnosePvFailure(wire, original, '模拟尺寸',
    () => { throw Error('窗口已关闭') },
    async () => { read = true; return [734, 564] },
    async () => { throw Error('连接已关闭') }
  ), error => error === original)
  wire.mark('diagnosis')
  assert.ok(read)
  assert.deepEqual(log.filter(row => row.event === 'first-failure').map(row => row.phase), ['resize'])
})

test('主进程事件用最短往返给出发生区间，不按管道到达顺序推断', () => {
  const project = mainClock([
    { start: 300, remote: 121, end: 350 },
    { start: 351.25, remote: 140, end: 352.5 },
    { start: 353, remote: 160, end: 390 }
  ])
  assert.deepEqual(project(200), { earliest: 411, latest: 413 })
  assert.deepEqual(project(100), { earliest: 311, latest: 313 })
})

test('长测只接收明确轮数和只读场景修饰选项', () => {
  assert.equal(enduranceRounds(['--redesign']), 0)
  assert.equal(enduranceRounds(['--endurance=1', '--day', '--english']), 1)
  assert.equal(enduranceRounds(['--trace-connection', '--endurance=20']), 20)
  for (const input of ['--endurance', '--endurance=0', '--endurance=21', '--endurance=1.5'])
    assert.throws(() => enduranceRounds([input]), /endurance/)
  for (const input of ['--drop', '--publish', '--preview', '--endurance=1'])
    assert.throws(() => enduranceRounds(['--endurance=2', input]), /endurance/)
})

test('预览就绪前后都按原帧确认卸载，其他子帧和错误不能代替结果', async () => {
  let removed = true, calls = 0
  const previous = { isDetached: () => removed }
  const ready = async () => '原文档'
  const page = {
    async waitForEvent(name, { predicate, timeout }) {
      calls++
      assert.equal(name, 'framedetached')
      assert.ok(timeout > 0 && timeout <= 10000)
      assert.equal(predicate({}), false)
      assert.equal(predicate(previous), true)
      removed = true
    }
  }
  assert.equal(await withFrameRemoval(page, previous, ready), '原文档')
  assert.equal(calls, 0)
  removed = false
  assert.equal(await withFrameRemoval(page, previous, ready), '原文档')
  assert.equal(calls, 1)
  removed = false
  await assert.rejects(withFrameRemoval(page, previous, async () => { throw Error('切换失败') }), /切换失败/)
  assert.equal(calls, 1)
  await assert.rejects(withFrameRemoval({ waitForEvent: async () => {} }, previous, ready), /仍在挂载/)
  await assert.rejects(withFrameRemoval({
    async waitForEvent() { throw Error('页面关闭') }
  }, previous, ready), /页面关闭/)
})

test('首个传输事件只保留真正未回复的命令，区分目标卸载、崩溃通知和驱动关闭请求', async t => {
  const { wire, renderer: { client, peer, closed }, log } = await fixture(t)
  await transfer(peer, client, { method: 'Target.attachedToTarget', params: {
    sessionId: '测试页面', targetInfo: { type: 'page' }
  } })
  await transfer(client, peer, {
    id: 1, method: 'Input.dispatchKeyEvent', params: { text: '不记录按键' }, sessionId: '测试页面'
  })
  wire.mark('status')
  await transfer(client, peer, { id: 2, method: 'Runtime.evaluate', params: { expression: '不记录表达式' } })
  await transfer(peer, client, { id: 2, result: { data: '不记录大回复'.repeat(12000) } })
  await transfer(peer, client, { method: 'Inspector.detached', sessionId: '测试页面', params: { reason: '不记录原因' } })
  await transfer(peer, client, { method: 'Target.targetCrashed', params: { targetId: '不记录标识' } })
  await transfer(peer, client, { method: 'Target.detachedFromTarget', params: { sessionId: '测试页面' } })
  await transfer(client, peer, { id: 3, method: 'Page.close' })
  await transfer(peer, client, { id: 3, error: { code: -32001 } })
  wire.verify()
  peer.close(1000)
  await closed
  const snapshots = log.filter(e => e.commands)
  assert.equal(snapshots.length, 1)
  assert.equal(snapshots[0].first, 'peer-close')
  const { sent, replies, evicted, peak, pending, oldest, lastReply } = snapshots[0].commands
  assert.deepEqual([sent, replies, evicted, peak, pending, lastReply], [3, 2, 0, 2, 1, 'Page.close'])
  assert.equal(oldest.length, 1)
  assert.equal(oldest[0].method, 'Input.dispatchKeyEvent')
  assert.equal(oldest[0].phase, 'editor')
  assert.equal(oldest[0].target, 'page')
  assert.equal(oldest[0].detached, true)
  assert.equal(snapshots[0].commands.detached, 1)
  assert.ok(oldest[0].ageMs >= 0)
  assert.equal(log.find(e => e.event === 'Inspector.detached').target, 'page')
  assert.ok(log.some(e => e.event === 'Target.targetCrashed'))
  assert.ok(log.some(e => e.event === 'page-detached'))
  assert.equal(log.find(e => e.event === 'close-command').method, 'Page.close')
  assert.doesNotMatch(JSON.stringify(log), /不记录|测试页面/)
})

test('区分按下、松开和乱序回复，无关按键、坐标和错误内容不得进入追踪', async t => {
  const { wire, renderer: { client, peer, closed }, log } = await fixture(t)
  const key = (id, type) => transfer(client, peer, {
    id, method: 'Input.dispatchKeyEvent', params: { type, text: '不记录按键' }
  })
  await key(1, 'keyDown')
  wire.mark('space-eExtra')
  await key(2, 'keyDown')
  await key(3, 'keyUp')
  await key(4, '不记录原文')
  wire.mark('matrix-1192x770-1-Easy')
  for (const [id, type] of [[5, 'mousePressed'], [6, 'mouseReleased'], [7, 'mouseMoved']])
    await transfer(client, peer, { id, method: 'Input.dispatchMouseEvent', params: { type, x: 918273 } })
  await transfer(peer, client, { id: 3, result: {} })
  await transfer(peer, client, { id: 2, error: { code: -32000, message: '不记录原因' } })
  await transfer(peer, client, { id: 3, result: {} })
  await transfer(peer, client, { id: 1, result: {} })
  await transfer(peer, client, { id: 4, result: {} })
  await transfer(peer, client, { id: 7, result: {} })
  peer.close(1000)
  await closed
  const calls = log.filter(e => e.event === 'input-call')
  assert.deepEqual(calls.map(e => e.action), ['keyDown', 'keyUp', 'mousePressed', 'mouseReleased'])
  const replies = log.filter(e => e.event === 'input-reply')
  assert.deepEqual(replies.map(e => [e.input, e.requestPhase, e.result]),
    [[calls[1].input, 'space-eExtra', 'ok'], [calls[0].input, 'space-eExtra', 'error']])
  assert.deepEqual(log.find(e => e.commands).commands.oldest.map(e => e.input), [calls[2].input, calls[3].input])
  assert.notEqual(calls[2].input, calls[3].input)
  assert.doesNotMatch(JSON.stringify(log), /不记录|918273/)
})

test('入口点击已完成但挂载超时时，仍能核对按下与松开的回执且不泄露坐标', async t => {
  const { wire, renderer: { client, peer }, log } = await fixture(t)
  wire.mark('entry-click')
  for (const [id, type] of [[1, 'mousePressed'], [2, 'mouseReleased']]) {
    await transfer(client, peer, { id, method: 'Input.dispatchMouseEvent', params: { type, x: 738214 } })
    await transfer(peer, client, { id, result: {} })
  }
  wire.mark('entry-frame')
  for (let id = 3; id <= 22; id++) {
    await transfer(client, peer, { id, method: 'Runtime.callFunctionOn' })
    await transfer(peer, client, { id, result: {} })
  }
  wire.mark('diagnosis')
  assert.equal(log.find(e => e.event === 'entry-click-result').completed, true)
  assert.deepEqual(log.filter(e => e.event === 'input-call').map(e => e.action), ['mousePressed', 'mouseReleased'])
  assert.deepEqual(log.filter(e => e.event === 'input-reply').map(e => e.result), ['ok', 'ok'])
  const { steps } = log.find(e => e.event === 'entry-click-steps')
  assert.equal(steps.length, 2)
  assert.ok(steps.every(row => row.phase === 'entry-click' && row.replyMs >= 0))
  assert.ok(log.find(e => e.event === 'failure-steps').steps.every(row => row.phase === 'entry-frame'))
  assert.doesNotMatch(JSON.stringify(log), /738214/)
})

test('关闭镜头手法超时时按首错冻结最近步骤，区分已回复的定位与仍在途的按下', async t => {
  const { wire, renderer: { client, peer }, log } = await fixture(t)
  wire.mark('shot-close')
  for (let id = 1; id <= 18; id++) {
    await transfer(client, peer, { id, method: 'DOM.getContentQuads', params: { nodeId: 738214 } })
    await transfer(peer, client, { id, result: { quads: [] } })
  }
  await transfer(client, peer, { id: 19, method: 'Input.dispatchMouseEvent', params: { type: 'mousePressed', x: 738214 } })
  wire.mark('diagnosis')
  await transfer(peer, client, { id: 19, result: {} })
  await transfer(client, peer, { id: 20, method: 'Runtime.callFunctionOn', params: { functionDeclaration: '不记录内容' } })
  wire.mark('diagnosis')
  const failures = log.filter(e => e.event === 'failure-steps')
  assert.equal(failures.length, 1)
  const { steps } = failures[0]
  assert.equal(steps.length, 16)
  assert.ok(steps.every(e => e.phase === 'shot-close' && e.ageMs >= 0))
  assert.ok(steps.slice(0, -1).every(e => e.method === 'DOM.getContentQuads' && e.replyMs >= 0))
  assert.equal(steps.at(-1).method, 'Input.dispatchMouseEvent')
  assert.equal(steps.at(-1).replyMs, undefined)
  assert.equal(log.find(e => e.event === 'shot-close-result').completed, false)
  assert.equal(log.find(e => e.event === 'input-reply').requestPhase, 'shot-close')
  assert.doesNotMatch(JSON.stringify(log), /738214|不记录内容/)
})

test('几何查询在途断开时独立记录首事件与定位，后续的关闭握手不能改写首事件', async t => {
  const { wire, renderer: { client, peer, closed }, log } = await fixture(t)
  wire.mark('matrix-1192x770-1-Easy')
  for (let id = 1; id <= 6; id++) await transfer(client, peer, { id, method: 'DOM.getBoxModel' })
  client.close(1000)
  await closed
  wire.mark('diagnosis')
  const first = log.find(e => e.side === 'renderer' && e.first)
  assert.equal(first.event, 'client-close')
  assert.equal(first.commands.pending, 6)
  assert.ok(JSON.stringify(first).length < 1500)
  const timing = log.filter(e => e.event === 'disconnect-action-timing')
  assert.equal(timing.length, 1)
  assert.equal(log.indexOf(timing[0]), log.indexOf(first) + 1)
  assert.equal(timing[0].waiting, 6)
  assert.equal(timing[0].location.length, 6)
  assert.ok(timing[0].location.every(item => item.waiting === 'wire'))
})

test('关闭镜头手法与普通移动分开记录，断流后仍保留失败前的步骤', async t => {
  const { wire, renderer: { client, peer, closed }, log } = await fixture(t)
  wire.mark('shot-close')
  for (const [id, type] of [[1, 'mouseMoved'], [2, 'mousePressed'], [3, 'mouseReleased']]) {
    await transfer(client, peer, { id, method: 'Input.dispatchMouseEvent', params: { type } })
    await transfer(peer, client, { id, result: {} })
  }
  wire.mark('shot-return')
  assert.deepEqual(log.filter(e => e.event === 'input-call').map(e => e.action), ['mousePressed', 'mouseReleased'])
  assert.equal(log.find(e => e.event === 'shot-close-result').completed, true)
  client.terminate()
  await closed
  wire.mark('diagnosis')
  const { steps } = log.find(e => e.event === 'failure-steps')
  assert.equal(steps.length, 3)
  assert.ok(steps.every(e => e.replyMs >= 0))
})

test('主页面会话报告子帧关闭与崩溃时按目标归属，卸载后不借用上层会话', async t => {
  const { wire, renderer: { client, peer }, log } = await fixture(t)
  for (const type of ['page', 'iframe']) {
    await transfer(peer, client, {
      method: 'Target.attachedToTarget',
      params: { sessionId: '会话-' + type, targetInfo: { type, targetId: '目标-' + type } }
    })
  }
  const targetId = '目标-iframe', sessionId = '会话-page'
  const crash = { method: 'Target.targetCrashed', sessionId, params: { targetId, errorCode: 5, status: '不记录原文' } }
  await transfer(client, peer, { id: 1, method: 'Target.closeTarget', sessionId, params: { targetId } })
  await transfer(peer, client, crash)
  await transfer(peer, client, { method: 'Inspector.targetCrashed', sessionId })
  await transfer(peer, client, { method: 'Target.detachedFromTarget', params: { sessionId: '会话-iframe' } })
  await transfer(peer, client, crash)
  await transfer(peer, client, { method: 'Inspector.detached', sessionId, params: { reason: 'replaced_with_devtools' } })
  assert.equal(log.find(e => e.event === 'close-command').target, 'iframe')
  assert.deepEqual(log.filter(e => e.event === 'Target.targetCrashed').map(e => [e.target, e.code]),
    [['iframe', 5], ['unknown', 5]])
  assert.equal(log.find(e => e.event === 'Inspector.targetCrashed').target, 'page')
  assert.equal(log.find(e => e.event === 'Inspector.detached').reason, 'replaced_with_devtools')
  wire.mark('diagnosis')
  wire.summarizeExit()
  const summary = log.find(e => e.event === 'exit-summary')
  assert.ok(summary.pageCrashedToFailureMs[0] >= 0)
  assert.equal(summary.closeCommandToFailureMs, undefined)
  assert.doesNotMatch(JSON.stringify(log), /目标-|会话-|不记录/)
  wire.verify()
})

test('只收到最终关闭时先记录队列，积压超过上限后保留最新请求并标出丢弃数', () => {
  const socket = new EventEmitter(), receiver = new EventEmitter()
  const ws = Object.assign(new EventEmitter(), { _socket: socket, _receiver: receiver, send() {} })
  socket[Symbol('websocket')] = ws
  const events = []
  watchPvSocket(socket, e => events.push(e), { phase: () => 'space', report: e => events.push(e) })
  for (let id = 1; id <= 260; id++) ws.send(JSON.stringify({ id, method: 'Runtime.callFunctionOn' }))
  ws.emit('message', '{"id":1,"result":{}}')
  ws.emit('message', '{"id":260,"result":{}}')
  ws.emit('close', 1006)
  const { evicted, peak, pending, replies, oldest } = events[0].commands
  assert.deepEqual([evicted, peak, pending, replies, oldest.length], [4, 256, 255, 1, 3])
  assert.equal(ws.listenerCount('message'), 0)
})

test('追踪模式按发出时的目标区分已卸载子帧和主页面，迟到的协议回复不等于断连', async t => {
  const { wire, renderer: { peer, client }, log } = await fixture(t)
  const attach = (sessionId, type) => transfer(peer, client, {
    method: 'Target.attachedToTarget',
    params: { sessionId, targetInfo: { type, url: '不记录页面地址' } }
  })
  const enable = (id, sessionId) => transfer(client, peer, { id, method: 'Page.enable', sessionId })
  const error = { code: -32001, message: '不记录错误原文' }
  await attach('旧子帧', 'iframe')
  await enable(1, '旧子帧')
  await transfer(peer, client, { method: 'Target.detachedFromTarget', params: { sessionId: '旧子帧' } })
  wire.mark('preview')
  await attach('旧子帧', 'page')
  await enable(2, '旧子帧')
  await transfer(peer, client, { id: 2, error })
  await transfer(peer, client, { id: 1, error })
  await enable(3, '未知目标')
  await transfer(peer, client, { id: 3, error })
  await enable(4, '旧子帧')
  await transfer(peer, client, { id: 4, result: {} })
  await transfer(peer, client, { id: 4, error })
  await transfer(client, peer, { id: 5, method: 'Runtime.evaluate', params: { expression: '不记录表达式' } })
  await transfer(peer, client, { id: 5, error })
  const replies = log.filter(e => e.event === 'page-enable-error')
  const late = replies.find(e => e.target === 'iframe')
  assert.equal(late.detachedWhenSent, false)
  assert.equal(late.detachedPhase, 'editor')
  assert.deepEqual(replies.map(e => [e.requestPhase, e.phase, e.target, e.detached, e.code]), [
    ['preview', 'preview', 'page', false, -32001],
    ['editor', 'preview', 'iframe', true, -32001],
    ['preview', 'preview', 'unknown', undefined, -32001]
  ])
  assert.doesNotMatch(JSON.stringify(log), /旧子帧|未知目标|不记录/)
  assert.equal(wire.canRecover(), false)
  wire.verify()
})

test('分离通知之后才发出的子帧命令仍有归属，重用标识时只影响后续命令', async t => {
  const { wire, renderer: { peer, client, closed }, log } = await fixture(t)
  const sessionId = '临时子帧'
  const attach = type => transfer(peer, client, {
    method: 'Target.attachedToTarget', params: { sessionId, targetInfo: { type } }
  })
  await attach('iframe')
  await transfer(peer, client, { method: 'Target.detachedFromTarget', params: { sessionId } })
  await transfer(client, peer, { id: 1, method: 'Page.enable', sessionId })
  await attach('page')
  await transfer(client, peer, { id: 2, method: 'Page.enable', sessionId })
  wire.mark('diagnosis')
  client.terminate()
  await closed
  wire.summarizeExit()
  const commands = log.find(e => e.commands)?.commands
  assert.equal(commands.detached, 1)
  assert.deepEqual(commands.oldest.map(e => [e.target, e.detached]), [['iframe', true], ['page', false]])
  assert.deepEqual(commands.oldest.map(e => e.detachedWhenSent), [true, false])
  assert.equal(commands.oldest[0].detachedPhase, 'editor')
  assert.equal(log.find(e => e.event === 'exit-summary').pageDetachedToFailureMs, undefined)
  assert.doesNotMatch(JSON.stringify(log), /临时子帧/)
})

test('页面已分离但控制连接尚存时独立记录关闭命令和页面事件，不将子帧崩溃记到页面', async t => {
  const { wire, renderer: { peer, client }, log } = await fixture(t)
  for (const type of ['iframe', 'page']) {
    await transfer(peer, client, { method: 'Target.attachedToTarget', params: { sessionId: type, targetInfo: { type } } })
  }
  await transfer(peer, client, { method: 'Inspector.targetCrashed', sessionId: 'iframe' })
  await transfer(client, peer, { id: 1, method: 'Page.close', sessionId: 'page' })
  await transfer(peer, client, { method: 'Target.detachedFromTarget', params: { sessionId: 'page' } })
  wire.lifecycle('page-closed')
  wire.mark('diagnosis')
  wire.lifecycle('context-closed')
  wire.summarizeExit()
  const summary = log.find(e => e.event === 'exit-summary')
  assert.ok(summary.closeCommandToFailureMs[0] >= 0)
  assert.ok(summary.pageDetachedToFailureMs[0] >= 0)
  assert.ok(summary.pageClosedToFailureMs[0] >= 0)
  assert.ok(summary.contextClosedToFailureMs[1] <= 0)
  assert.equal(summary.pageCrashedToFailureMs, undefined)
  assert.equal(summary.rendererEvent, undefined)
  wire.verify()
})

test('普通模式不追踪目标回复，协议错误不替换后续首个关闭事件', async t => {
  const { wire, renderer: { peer, client, closed }, log } = await fixture(t, false)
  await transfer(client, peer, { id: 1, method: 'Page.enable', sessionId: '页面' })
  await transfer(peer, client, { id: 1, error: { code: -32001 } })
  assert.deepEqual(log, [])
  wire.verify()
  peer.close(1000)
  await closed
  assert.equal(log[0].first, 'peer-close')
  assert.ok(log.every(e => !e.commands))
  assert.equal(wire.canRecover(), false)
})

test('对端发起的关闭先于驱动回送，忽略启动后新建的无关连接和报文内容', async t => {
  const { wire, renderer, connect, log } = await fixture(t, false)
  const other = await connect(path)
  other.client.close()
  await other.closed
  wire.verify()
  const received = once(renderer.peer, 'message')
  renderer.client.send(JSON.stringify({ id: 7, method: 'Input.dispatchKeyEvent', params: { text: '不记录参数' } }))
  await received
  renderer.peer.close(1000, '不记录原因')
  await renderer.closed
  const events = log.filter(e => e.first)
  assert.equal(events[0].event, 'peer-close')
  assert.ok(events.every(e => e.first === 'peer-close' && e.side === 'renderer'))
  assert.ok(events.some(e => e.event === 'client-close'))
  assert.equal(events[0].lastMethod, 'Input.dispatchKeyEvent')
  assert.doesNotMatch(JSON.stringify(log), /不记录|11111111|127\.0\.0\.1/)
  assert.throws(() => wire.verify(), /renderer\/peer-close/)
  assert.equal(wire.canRecover(), false)
})

for (const action of ['close', 'terminate', 'destroy']) {
  test('客户端先操作 ' + action + ' 时保留首个原因和原方法返回值', async t => {
    const { renderer, log, wire } = await fixture(t, false)
    const socket = renderer.client._socket
    if (action === 'destroy') assert.equal(socket.destroy(), socket)
    else renderer.client[action]()
    await renderer.closed
    assert.equal(log.find(e => e.first).first, 'client-' + action)
    assert.equal(wire.canRecover(), false)
    assert.equal(Object.hasOwn(socket, 'destroy'), false)
  })
}

test('发命令期间嵌套触发的本地关闭不能记为驱动的主动关闭入口', async t => {
  const { renderer: { client, closed }, log } = await fixture(t)
  class WebSocketTransport {
    send() {
      client.send(JSON.stringify({ id: 1, method: 'Input.dispatchKeyEvent' }))
      client.terminate()
    }
  }
  new WebSocketTransport().send()
  await closed
  const event = log.find(e => e.first)
  assert.equal(event.first, 'client-terminate')
  assert.equal(event.source, 'send')
  assert.equal(event.commands.oldest[0].method, 'Input.dispatchKeyEvent')
})

test('收尾时对端直接断流，记录 FIN 和 1006，不能误报成操作中断', async t => {
  const { wire, renderer, log } = await fixture(t, true, WebSocket)
  wire.mark('cleanup')
  renderer.peer.terminate()
  await renderer.closed
  assert.equal(log.find(e => e.first).first, 'tcp-fin')
  assert.ok(log.some(e => e.event === 'ws-closed' && e.code === 1006))
  wire.verify()
})

test('最后一次断言后释放句柄时对端断开，不能按正常退出通过', async t => {
  const { wire, renderer, log } = await fixture(t)
  const shutdown = pvShutdown(wire, true)
  shutdown.release()
  renderer.peer.terminate()
  await renderer.closed
  shutdown.beforeClose([])
  assert.throws(() => shutdown[Symbol.dispose](), /renderer\/tcp-fin/)
  assert.equal(log.find(e => e.first).phase, 'release-handles')
})

test('退出请求之后的连接读完和页面关闭属于正常清理', async t => {
  const { wire, renderer } = await fixture(t)
  using shutdown = pvShutdown(wire, true)
  shutdown.release()
  shutdown.beforeClose([])
  shutdown.pageClosed()
  renderer.peer.terminate()
  await renderer.closed
  assert.ok(shutdown.requested && !shutdown.premature)
})

test('最后一条进程记录在句柄释放前取得，后续清理不覆盖超时现场', () => {
  const log = []
  const shutdown = pvShutdown(pvTransport(true, row => log.push(row)), true)
  let disposed = false, probes = 0
  shutdown.beforeClose([{ pid: 1234567, type: 'Tab' }], () => {
    probes++
    return disposed ? 'unknown' : 'active'
  })
  shutdown.afterClose()
  disposed = true
  shutdown[Symbol.dispose]()
  assert.equal(probes, 2)
  assert.deepEqual(log.filter(row => row.event.endsWith(' Tab')).map(row => row.event), ['process-active Tab'])
})

test('页面关闭或进程先退出时不允许仅凭退出码成功，失败现场仍保留原异常', () => {
  for (const requested of [true, false]) {
    const shutdown = pvShutdown(pvTransport(false), false)
    shutdown.release()
    if (requested) {
      shutdown.pageClosed()
      shutdown.beforeClose([])
    }
    assert.throws(() => shutdown[Symbol.dispose](), /请求前/)
  }
  const failed = pvShutdown(pvTransport(true), true)
  failed.pageClosed()
  assert.doesNotThrow(() => failed[Symbol.dispose]())
})

test('原生退出意图经管道迟到时用发生区间核对，重叠时不武断归因', async t => {
  const { wire } = await fixture(t)
  const start = Math.floor(wire.elapsed())
  wire.mark('cleanup')
  wire.lifecycle('window close', { earliest: start, latest: Math.ceil(wire.elapsed()) })
  wire.verify()
  wire.lifecycle('quit-intent', { earliest: start - 2, latest: start - 1 })
  assert.throws(() => wire.verify(), /原生关闭意图 quit-intent/)
})

test('进程观察限定本实例且不输出标识，无法读取不当作退出，已离开的进程不再探测', () => {
  let time = 10, round = 0
  const records = [], seen = []
  const wire = {
    elapsed: () => time,
    lifecycle: (event, range) => records.push({ event, ...range })
  }
  const processes = [
    { pid: -2, type: 'Tab' }, { pid: process.pid, type: 'Tab' },
    { pid: 1234567, type: 'GPU' }, { pid: 1234567, type: 'Browser' },
    { pid: 2345678, type: '不保留名称' }, { pid: 3456789, type: 'Utility' }
  ]
  const sample = pvProcessTimeline(wire, processes, pid => {
    seen.push(pid)
    if (pid === 2345678) return 'unknown'
    return pid === 1234567 && round ? 'gone' : 'active'
  }, pid => {
    assert.equal(pid, 1234567)
    return { exitToSignalMs: [10, 15] }
  })
  time = 51
  assert.equal(sample(), 2)
  round++
  time = 99
  assert.equal(sample(), 1)
  time = 126
  assert.equal(sample(true), 0)
  assert.deepEqual(seen, [1234567, 2345678, 3456789, 1234567, 3456789, 3456789])
  assert.deepEqual(records, [
    { event: 'process-count 3' },
    { event: 'process-unknown Other', earliest: undefined, latest: 51 },
    { event: 'process-gone GPU', earliest: 51, latest: 99, exitToSignalMs: [10, 15] },
    { event: 'process-active Utility', earliest: undefined, latest: 126 }
  ])
})

test('视频采集与通用服务各自报告退出码，未就绪的进程不读取退出码', () => {
  const readings = [], records = []
  const wire = { elapsed: () => 20, lifecycle: (event, range) => records.push({ event, ...range }) }
  const processes = ['VideoCapture', 'Utility', 'Network'].map((type, i) => ({ type, pid: 995500 + i }))
  pvProcessTimeline(wire, processes, pid => pid === 995502 ? 'active' : 'gone', pid => {
    readings.push(pid)
    return { exitCode: pid === 995500 ? 0 : 17, cpuMs: 0, pid }
  })(true)
  assert.deepEqual(readings, [995500, 995501])
  assert.equal(records[1].cpuMs, 0)
  assert.doesNotMatch(JSON.stringify(records), /99550/)
  assert.deepEqual(records.slice(1).map(e => [e.event, e.exitCode]), [
    ['process-gone VideoCapture', 0], ['process-gone Utility', 17], ['process-active Network', undefined]
  ])
})

test('退出汇总按进程内时钟和已校准的主进程事件计算，保留早于退出通知的断开', async t => {
  const { wire, renderer, log } = await fixture(t)
  renderer.client.terminate()
  await renderer.closed
  wire.mark('diagnosis')
  const later = Math.ceil(wire.elapsed()) + 100
  wire.lifecycle('window close', { earliest: later, latest: later + 5 })
  wire.lifecycle('will-quit', { earliest: later, latest: later + 5 })
  wire.lifecycle('quit-intent', { earliest: later - 20, latest: later - 18 })
  wire.summarizeExit()
  const result = log.find(e => e.event === 'exit-summary')
  assert.equal(result.rendererEvent, 'client-terminate')
  assert.equal(result.rendererPhase, 'editor')
  assert.deepEqual(result.intentToWillQuitMs, [18, 25])
  assert.ok(result.willQuitToRendererMs[1] <= -100)
  assert.ok(result.rendererToFailureMs[0] >= 0)
  assert.ok(result.windowCloseToFailureMs[1] <= -100)
  assert.equal(result.mainToFailureMs, undefined)
  assert.equal(result.rendererToLauncherMs, undefined)
})

test('主进程、启动壳、错误管道和渲染控制连接分别计时，进程采样不完整时保留未知', async t => {
  for (const known of [true, false]) {
    const { wire, renderer, log } = await fixture(t)
    wire.mark('cleanup')
    wire.lifecycle('launcher-exit')
    renderer.client.terminate()
    await renderer.closed
    wire.lifecycle('stderr-end')
    // 模拟较迟送达的进程快照。缺少上一次存活读数时，不把观察上界当成就绪时刻。
    wire.lifecycle('process-gone Browser', { earliest: known ? -120 : undefined, latest: -100 })
    wire.summarizeExit()
    const result = log.find(e => e.event === 'exit-summary')
    assert.ok(result.rendererToLauncherMs[1] <= 0)
    assert.ok(result.stderrToRendererMs[1] <= 0)
    for (const range of [result.browserToRendererMs, result.browserToStderrMs]) {
      if (known) assert.ok(range[0] >= 100 && range[1] >= range[0] + 20)
      else assert.equal(range, undefined)
    }
  }
})

test('退出耗时分开计算请求、保存放行、窗口退出和原生等待，迟到的通知不按接收顺序相减', async t => {
  const { wire, log } = await fixture(t)
  wire.mark('cleanup')
  const base = Math.ceil(wire.elapsed()) + 50
  const between = ms => ({ earliest: base + ms, latest: base + ms + 2 })
  wire.lifecycle('process-exit 0', between(46))
  wire.lifecycle('quit-accepted', between(17))
  wire.lifecycle('quit-intent', between(0))
  wire.lifecycle('will-quit', between(43))
  wire.lifecycle('quit-accepted', between(500))
  wire.summarizeExit()
  const result = log.find(e => e.event === 'exit-summary')
  assert.ok(result.requestToIntentMs[0] >= 50)
  assert.deepEqual(result.intentToAcceptedMs, [15, 19])
  assert.deepEqual(result.acceptedToWillQuitMs, [24, 28])
  assert.deepEqual(result.willQuitToJsExitMs, [1, 5])
  assert.equal(result.jsExitToRendererMs, undefined)
  wire.verify()
})

test('主进程调试端主动关闭后，渲染控制连接仍保留自己的首个事件和最终关闭码', async t => {
  const { wire, main, renderer, log } = await fixture(t)
  wire.mark('cleanup')
  main.client.close(1000)
  await main.closed
  renderer.peer.close(1001)
  await renderer.closed
  wire.summarizeExit()
  const summary = log.find(e => e.event === 'exit-summary')
  assert.equal(summary.mainEvent, 'client-close')
  assert.equal(summary.mainPhase, 'cleanup')
  assert.ok(summary.requestToMainMs[0] >= 0)
  assert.equal(summary.rendererEvent, 'peer-close')
  assert.equal(summary.firstCode, 1001)
  assert.equal(summary.webSocketCode, 1001)
  wire.verify()
})

test('驱动自动回送错误帧不能覆盖协议错误，未知实现只保留传输事件', () => {
  const socket = new EventEmitter(), receiver = new EventEmitter()
  const ws = Object.assign(new EventEmitter(), { _socket: socket, _receiver: receiver, close() {} })
  socket[Symbol('websocket')] = ws
  receiver.on('error', () => ws.close(1002))
  const events = []
  assert.equal(watchPvSocket(socket, event => events.push(event)), true)
  receiver.emit('error', Object.assign(Error('不记录错误原文'), { code: 'WS_ERR_INVALID_OPCODE' }))
  assert.equal(events[0].code, 'WS_ERR_INVALID_OPCODE')
  assert.equal(events[1].event, 'client-close')
  assert.equal(events[1].first, 'protocol-error')
  assert.doesNotMatch(JSON.stringify(events), /不记录错误原文/)
  socket.emit('close', true)
  const unknown = new EventEmitter()
  assert.equal(watchPvSocket(unknown, event => events.push(event)), false)
  unknown.emit('end')
  assert.equal(events.at(-1).event, 'tcp-fin')
})

test('同一驱动并行启动的其他调试连接断开，不得串到本编辑器或改变重开资格', async t => {
  const { wire, connect, log } = await fixture(t)
  const gate = Promise.withResolvers()
  const launching = wire.launch(() => gate.promise)
  try {
    const other = await connect('/devtools/browser' + path)
    other.peer.terminate()
    await other.closed
  } finally {
    gate.resolve()
    await launching
  }
  assert.equal(log.filter(e => e.event === 'connected').length, 2)
  assert.ok(!log.some(e => e.first))
  wire.verify()
})

test('重复的连接身份拒绝归因，启动失败后撤销握手监听', async t => {
  const { wire, connect } = await fixture(t)
  await assert.rejects(wire.launch(async () => { throw Error('启动失败') }), /启动失败/)
  await connect(path)
  wire.verify()
  await wire.launch(() => connect(path))
  assert.throws(() => wire.verify(), /唯一识别/)
  assert.equal(wire.canRecover(), false)
})

for (const verbose of [true, false]) {
  test('意外断流只有非追踪模式可以继续核对重跑资格，追踪=' + verbose, async t => {
    const { wire, renderer } = await fixture(t, verbose)
    renderer.peer.terminate()
    await renderer.closed
    assert.equal(wire.canRecover(), !verbose)
  })
}

test('禁用重跑时也核对原生文档，绝不执行第二次编辑', async () => {
  let checks = 0
  const session = {
    async disconnected() { checks++; return true },
    async close() { assert.fail('不应重开') }
  }
  assert.equal(await recoverPvWindow({ session, errors: [], wire: pvTransport(true) }), false)
  assert.equal(checks, 1)
})
