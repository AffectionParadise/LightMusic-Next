// Opt-in: anonymous chart metadata only. A temporary CONNECT proxy forwards
// TLS unmodified to one fixed endpoint. Never inspect the encrypted payload.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-online-proxy-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {},
    lists: [],
    prefs: {
      language: 'zh',
      languageSystem: false,
      autoResume: false,
      autoCheckUpdates: false,
      hotSearch: false,
      suggest: false,
      reduce: true
    }
  })
)
const sockets = new Set()
const watch = (socket) => {
  sockets.add(socket)
  socket.on('close', () => sockets.delete(socket))
  socket.setTimeout(15000, () => socket.destroy())
  return socket
}
const server = createServer((_req, res) => {
  res.writeHead(403)
  res.end()
})
let connections = 0,
  bytes = 0
const host = 'haokan.baidu.com'
server.on('connect', (req, client, head) => {
  if (req.url !== host + ':443') return client.destroy()
  watch(client)
  const remote = watch(connect(443, host))
  const stop = () => {
    client.destroy()
    remote.destroy()
  }
  for (const socket of [remote, client]) {
    socket.on('error', stop)
    socket.on('close', stop)
  }
  remote.on('connect', () => {
    connections++
    client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    if (head.length) remote.write(head)
    remote.on('data', (chunk) => {
      bytes += chunk.length
    })
    remote.pipe(client)
    client.pipe(remote)
  })
})
let app, page
const launch = async () => {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  page = await app.firstWindow()
  await page.locator('main').waitFor()
}
const read = () => page.evaluate(async () => (await window.light.initial()).prefs.proxy)
const apply = async (value) => {
  await page.getByRole('button', { name: '设置', exact: true }).first().click()
  await page.locator('.pref-grid nav [data-page="network"]').click()
  const field = page.locator('.proxy-address')
  assert.equal(await field.inputValue(), await read())
  await field.fill(value)
  await page.getByRole('button', { name: '应用代理', exact: true }).click()
  await page.waitForFunction((value) => window.light.initial().then((s) => s.prefs.proxy === value), value)
}
const check = async (proxied) => {
  const before = bytes,
    count = connections
  const n = await page.evaluate(async () => {
    const r = await window.light.discover('mvTop', '', 1, 'HK')
    return r.songs.filter((t) => t.source === 'HK').length
  })
  console.log('chart', n, 'tunnels', connections - count, 'bytes', bytes - before)
  assert.ok(n > 0)
  if (proxied) assert.ok(connections > count && bytes > before)
  else assert.ok(connections === count && bytes === before)
}
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const addr = 'http://127.0.0.1:' + server.address().port
  await launch()
  assert.equal(await read(), '')
  await check(false)
  await apply(addr)
  await check(true)
  await app.close()
  await launch()
  assert.equal(await read(), addr)
  await check(true)
  await apply('')
  await check(false)
  await app.close()
  await launch()
  assert.equal(await read(), '')
  await check(false)
} finally {
  await app?.close()
  server.close()
  for (const socket of sockets) socket.destroy()
}
