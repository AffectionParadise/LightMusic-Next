import assert from 'node:assert/strict'
import { channel } from 'node:diagnostics_channel'
import { createServer, request } from 'node:http'
import { once } from 'node:events'
import { test } from 'node:test'
import { launchDebugApplication } from '../helpers/debug-transport.mjs'

const path = '/devtools/browser/b16ecb29-7a52-486d-a240-9c8d57714077'
const deflate = 'permessage-deflate; client_max_window_bits'

test('只对本次启动的回环调试连接取消压缩，普通请求、其他扩展和并行任务不变', async () => {
  await using server = createServer((req, res) => res.end(req.headers['sec-websocket-extensions'] ?? ''))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const read = async (url = path, upgrade = 'websocket', extensions = deflate) => {
    const req = request({
      host: '127.0.0.1', port: server.address().port, path: url,
      headers: { Upgrade: upgrade, 'Sec-WebSocket-Extensions': extensions }
    })
    req.end()
    const [res] = await once(req, 'response')
    let value = ''
    for await (const part of res) value += part
    return value
  }
  const [during, parallel] = await Promise.all([
    launchDebugApplication(async () => {
      assert.equal(await read('/api'), deflate)
      assert.equal(await read('/devtools/page/123'), deflate)
      assert.equal(await read(path, 'h2c'), deflate)
      assert.equal(await read(path, 'websocket', deflate + ', other'), deflate + ', other')
      return read()
    }),
    read()
  ])
  assert.equal(during, '')
  assert.equal(parallel, deflate)
  assert.equal(await read(), deflate)
})

test('启动出错仍解除订阅，不触碰外部地址、已写出的请求或普通页面', async () => {
  const created = channel('http.client.request.created')
  const prior = created.hasSubscribers
  const removed = []
  const req = {
    path, host: 'example.org', method: 'GET',
    getHeader: name => name === 'upgrade' ? 'websocket' : deflate,
    removeHeader: name => removed.push(name)
  }
  await assert.rejects(launchDebugApplication(async () => {
    created.publish({ request: req })
    created.publish({ request: { ...req, host: '127.0.0.1', headersSent: true } })
    created.publish({ request: { ...req, host: '127.0.0.1', method: 'POST' } })
    throw Error('测试启动失败')
  }), /测试启动失败/)
  assert.deepEqual(removed, [])
  assert.equal(created.hasSubscribers, prior)
})
