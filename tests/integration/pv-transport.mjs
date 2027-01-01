import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { createRequire } from 'node:module'
import { WebSocket, WebSocketServer } from 'ws'
import { pvTransport, watchPvSocket } from '../helpers/pv-transport.mjs'
import { recoverPvWindow } from '../helpers/pv-window.mjs'

const path = '/11111111-2222-3333-4444-555555555555'
const { ws: DriverSocket } = createRequire(import.meta.url)('playwright-core/lib/utilsBundle')

async function fixture(t, verbose = true, Client = DriverSocket) {
  const log = []
  const wire = pvTransport(verbose, record => log.push(record))
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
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
  const renderer = await wire.launch(async () => {
    await connect(path)
    return connect('/devtools/browser' + path)
  })
  wire.mark('editor')
  wire.verify()
  return { wire, renderer, connect, log }
}

// 等待另一端确认收到，按真实报文顺序交错子帧释放和迟到回复。
async function transfer(from, to, payload) {
  const received = once(to, 'message')
  from.send(JSON.stringify(payload))
  await received
}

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
  assert.deepEqual(replies.map(e => [e.requestPhase, e.phase, e.target, e.detached, e.code]), [
    ['preview', 'preview', 'page', false, -32001],
    ['editor', 'preview', 'iframe', true, -32001],
    ['preview', 'preview', 'unknown', undefined, -32001]
  ])
  assert.doesNotMatch(JSON.stringify(log), /旧子帧|未知目标|不记录/)
  assert.equal(wire.canRecover(), false)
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

test('收尾时对端直接断流，记录 FIN 和 1006，不能误报成操作中断', async t => {
  const { wire, renderer, log } = await fixture(t, true, WebSocket)
  wire.mark('cleanup')
  renderer.peer.terminate()
  await renderer.closed
  assert.equal(log.find(e => e.first).first, 'tcp-fin')
  assert.ok(log.some(e => e.event === 'ws-closed' && e.code === 1006))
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
