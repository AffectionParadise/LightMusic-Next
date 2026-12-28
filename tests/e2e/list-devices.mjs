import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { listWindow } from '../helpers/list-return.mjs'
import { createServer, get } from 'node:https'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'

// 在仅本机可访问的 HTTPS 端口登记实际连接的测试会话。证书只在临时进程中受信。
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-list-home-'))
const cert = join(profile.path, 'test.crt')
const key = join(profile.path, 'test.key')
execFileSync(process.env.OPENSSL || 'openssl', [
  'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
  '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', key, '-out', cert
], { windowsHide: true, stdio: 'ignore' })
const user = randomBytes(16).toString('hex')
const token = randomBytes(16).toString('hex')
const devices = new Map()
const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
  function reply(body) {
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(body))
  }
  if (req.url === '/client' && req.headers.authorization === token) {
    const id = randomBytes(16).toString('hex')
    devices.set(id, { Id: id, UserId: user, DeviceName: 'Desktop ' + req.socket.remotePort, SupportsRemoteControl: true })
    res.writeHead(200)
    res.flushHeaders()
    res.on('close', () => devices.delete(id))
  } else if (!req.headers.authorization?.includes(token)) res.writeHead(401).end()
  else if (req.url === '/Users/Me') reply({ Id: user, Policy: { EnableContentDownloading: false } })
  else if (req.url.startsWith('/Items?')) reply({ Items: [], TotalRecordCount: 0 })
  else if (req.url === '/Sessions?controllableByUserId=' + user) reply([...devices.values()])
  else res.writeHead(404).end()
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'https://127.0.0.1:' + server.address().port
try {
  const clients = Array.from({ length: 9 }, () => get(url + '/client', {
    ca: readFileSync(cert), headers: { Authorization: token }
  }))
  await Promise.all(clients.map(client => once(client, 'response')))
  const env = { ...process.env, NODE_EXTRA_CA_CERTS: cert, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
  const { w, win, errors, check, resize } = await listWindow(app)
  try {
    await w.locator('main').waitFor()
    await resize(1000, 642)
    await win.evaluate(b => b.webContents.send('track-tool', 'homeLibrary'))
    const panel = w.getByRole('dialog', { name: '家庭媒体库' })
    await panel.getByLabel('服务器地址').fill(url)
    await panel.getByLabel('用户令牌').fill(token)
    await panel.getByRole('button', { name: '连接服务器' }).click()
    await panel.locator('.hub-browser').waitFor()
    await panel.getByRole('button', { name: '遥控设备', exact: true }).click()
    await panel.locator('.hub-device').nth(clients.length - 1).waitFor()
    assert.equal(await panel.locator('.hub-device').count(), clients.length)
    await check('.hub-page', { last: '.hub-device:last-child' })
    assert.deepEqual(errors, [])
  } finally {
    await app.close()
  }
} finally {
  server.close()
  server.closeAllConnections()
}
