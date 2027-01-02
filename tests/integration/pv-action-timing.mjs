import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { pvActionTiming } from '../helpers/pv-action-timing.mjs'

function setup({ mismatch = false } = {}) {
  const log = [], forwarded = []
  let clock = 0, listener
  const timing = pvActionTiming(entry => log.push(entry), () => clock)
  const ws = new EventEmitter()
  const progress = { log(line) { assert.equal(this, progress); forwarded.push(line) } }
  const connection = {
    _transport: { _ws: ws, _progress: progress },
    _protocolLogger(direction, data) {
      assert.equal(this, connection)
      forwarded.push([direction, data])
      return data
    }
  }
  const context = {
    _browser: { _connection: connection },
    instrumentation: {
      addListener(item, owner) { assert.equal(owner, context); listener = item },
      removeListener(item) { assert.equal(item, listener); listener = undefined }
    }
  }
  const app = { _connection: { toImpl() { return { _browserContext: context } } } }
  const logger = connection._protocolLogger, originalLog = progress.log
  timing.socket(mismatch ? new EventEmitter() : ws)
  assert.equal(timing.connect(app), !mismatch)
  return { timing, ws, progress, connection, logger, originalLog, log, forwarded,
    at: value => { clock = value }, listener: () => listener }
}

test('滚动完成后并发等待几何与视口，区分未收包、收包未分派和迟到分派', () => {
  const { timing, at, connection, listener, log } = setup()
  timing.begin('shot-close')
  const note = text => listener().onCallLog(null, null, 'api', text)
  note('  locator resolved to <button>不记录按钮内容</button>')
  at(7)
  note('  done scrolling')
  timing.sent(917384, 'DOM.getContentQuads', 'iframe')
  timing.sent(917385, 'Runtime.callFunctionOn', 'page')
  at(8)
  timing.received(917384)
  at(11)
  timing.received(917385)
  const message = { id: 917385, result: { value: '保密' } }
  assert.equal(connection._protocolLogger('receive', message), message)
  at(10000)
  timing.finish()
  const [first] = log
  assert.deepEqual(first.at, { found: 0, scrolled: 7, quads: 7 })
  assert.equal(first.waiting, 0)
  assert.equal(first.processing, 1)
  assert.deepEqual(first.location, [
    { method: 'DOM.getContentQuads', target: 'iframe', sent: 7, wireMs: 1, queueMs: 9992, waiting: 'driver' }
  ])
  timing.begin('entry-click')
  timing.sent(917386, 'DOM.getFrameOwner', 'page')
  at(10408)
  connection._protocolLogger('receive', { id: 917384 })
  assert.deepEqual(log[1], { event: 'slow-dispatch', requestPhase: 'shot-close', method: 'DOM.getContentQuads', queueMs: 10400 })
  assert.equal(first.queued.queueMs, 9992)
  const current = timing.snapshot()
  assert.equal(current.waiting, 1)
  assert.equal(current.processing, 0)
  assert.equal(current.firstPending.waiting, 'wire')
  assert.equal(current.firstPending.wireMs, 408)
  assert.doesNotMatch(JSON.stringify(log), /91738|保密|不记录/)
})

test('记录可点击点、命中、按下和松开的相对时刻，保留输入位置与日志隐私', () => {
  const { timing, at, listener, log } = setup()
  const note = text => listener().onCallLog(null, null, 'api', text)
  at(100)
  timing.begin('entry-click')
  note(' <div>私密</div> intercepts pointer events')
  note('retrying click action')
  at(180)
  listener().onBeforeInputAction(null, null, { x: 918273, y: 817263 })
  at(239)
  timing.sent(1, 'Input.dispatchMouseEvent', 'page', 'mousePressed')
  at(243)
  timing.sent(2, 'Input.dispatchMouseEvent', 'page', 'mouseReleased')
  timing.finish()
  assert.deepEqual(log[0].at, { point: 80, pressed: 139, released: 143 })
  assert.equal(log[0].blocked, 1)
  assert.equal(log[0].retry, 1)
  assert.doesNotMatch(JSON.stringify(log), /918273|817263|私密/)
})

test('驱动提前关闭仅取固定原因，透传原调用并在连接释放时还原本实例', () => {
  const { timing, listener, ws, progress, originalLog, connection, logger, log, forwarded } = setup()
  const lines = ['<closing ws> Closing websocket due to malformed JSON. eventData=敏感数据',
    '<closing ws> Closing websocket due to failed onmessage callback. eventData=敏感内容',
    '其他未经筛选的日志']
  for (const line of lines) progress.log(line)
  assert.deepEqual(forwarded, lines)
  assert.deepEqual(log, [
    { event: 'driver-close-reason', reason: 'malformed' },
    { event: 'driver-close-reason', reason: 'callback' }
  ])
  assert.equal(timing.snapshot(), undefined)
  ws.emit('close')
  assert.equal(listener(), undefined)
  assert.equal(connection._protocolLogger, logger)
  assert.equal(progress.log, originalLog)
})

test('其他窗口、未知驱动和被接管的观察器不会串联，缺少分派记录不能算零等待', () => {
  const a = setup({ mismatch: true }), b = setup()
  assert.equal(a.listener(), undefined)
  assert.equal(a.connection._protocolLogger, a.logger)
  a.timing.begin('shot-close')
  a.timing.sent(1, 'DOM.getContentQuads', 'iframe')
  a.timing.received(1)
  b.connection._protocolLogger('receive', { id: 1 })
  const item = a.timing.snapshot()
  assert.equal(item.observed, false)
  assert.equal(item.location[0].queueMs, undefined)
  assert.equal(item.processing, undefined)
  const later = () => {}
  b.connection._protocolLogger = later
  b.ws.emit('close')
  assert.equal(b.connection._protocolLogger, later)
  assert.equal(pvActionTiming(() => {}).connect({}), false)
})

test('持续重试时限制记录数量并标明截断，下一操作重新计数', () => {
  const { timing, log } = setup()
  timing.begin('shot-close')
  for (let i = 0; i < 300; i++) timing.sent(i, 'DOM.getFrameOwner', 'page')
  timing.finish()
  assert.equal(log[0].truncated, true)
  assert.equal(log[0].count, 256)
  assert.equal(log[0].location.length, 6)
  timing.begin('shot-close')
  timing.finish()
  assert.equal(log[1].count, 0)
  assert.equal(log[1].truncated, false)
})
