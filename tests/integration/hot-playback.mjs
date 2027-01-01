import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import { capturePlayback, watchAudioGraph } from '../helpers/hot-playback.mjs'

test('热更新时只向当前停滞的音频图采样，不让诊断请求排队或跨会话回写', async () => {
  const requests = []
  const pending = Promise.withResolvers()
  let notify, stopped = 0, disposed = 0
  const session = {
    send(method, args) {
      if (method === 'Performance.enable') return
      requests.push([method, args])
      return pending.promise
    }
  }
  const page = {
    exposeFunction(_name, fn) { notify = fn },
    evaluateHandle: () => ({
      evaluate: fn => fn({ stop() { stopped++ } }),
      dispose() { disposed++ }
    })
  }
  const graphs = new Set(['original'])
  const trace = await capturePlayback(page, session, graphs)
  const sample = (id, time, seeking = false) => [1000, id, time, time, false, 4, seeking]
  try {
    await notify(sample('a', 12000))
    await notify(sample('a', 12639))
    await notify(sample('b', 12639))
    await notify(sample('b', 12639, true))
    assert.equal(requests.length, 0)
    const stalled = sample('b', 12639)
    const waiting = notify(stalled)
    await notify(sample('b', 12639))
    assert.deepEqual(requests, [['WebAudio.getRealtimeData', { contextId: 'original' }]])
    graphs.clear()
    const next = sample('c', 12639)
    await notify(next)
    pending.resolve({ realtimeData: { currentTime: 4.181 } })
    await waiting
    assert.equal(stalled[7], 4181)
    assert.equal(next.length, 7)
  } finally {
    await trace.stop()
  }
  assert.equal(stopped, 1)
  assert.equal(disposed, 1)
})

test('热更新断言失败也解除音频图观察连接', async () => {
  let detached = 0
  const dev = Object.assign(new EventEmitter(), { async detach() { detached++ } })
  const page = { context: () => ({ newCDPSession: async () => dev }), isClosed: () => false }
  await assert.rejects(async () => {
    await using tracker = await watchAudioGraph(page)
    dev.emit('WebAudio.contextCreated', { context: { contextId: 'a' } })
    assert.equal(tracker.graphs.size, 1)
    dev.emit('WebAudio.contextWillBeDestroyed', { contextId: 'a' })
    assert.equal(tracker.graphs.size, 0)
    throw Error('模拟中断')
  }, /模拟中断/)
  assert.equal(detached, 1)
})
