import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtempDisposableSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import update from '../../resources/update.cjs'
import blocks from '../../resources/update-blocks.cjs'

using temp = mkdtempDisposableSync(join(tmpdir(), 'lm-transfer-'))
const install = join(temp.path, 'app'),
  cache = join(temp.path, 'cache')
mkdirSync(install)
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const delivery = update.target()
const current = '1.0.0'
let body,
  map,
  envelope,
  sent = 0,
  ranges = [],
  mode = ''
const server = createServer((req, res) => {
  if (req.url === '/' + update.blockFile(delivery.feed)) return res.end(mode === 'badMap' ? '[]' : map)
  if (req.url === '/' + delivery.feed) return res.end(envelope)
  assert.equal(req.url, '/' + delivery.file)
  const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range || '')
  if (range) ranges.push(req.headers.range)
  if (range && mode !== 'ignore') {
    if (mode === 'unsatisfiable') return res.writeHead(416).end()
    const start = Number(range[1]),
      end = Number(range[2])
    const bytes = body.subarray(start, end + 1)
    sent += bytes.length
    res.writeHead(206, {
      'Content-Range': 'bytes ' + (mode === 'invalid' ? start + 1 : start) + '-' + end + '/' + body.length
    })
    return res.end(mode === 'corrupt' ? Buffer.alloc(bytes.length) : bytes)
  }
  if (mode === 'hold') return res.write(body.subarray(0, 65536))
  sent += body.length
  res.end(body)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const config = {
  url: 'http://127.0.0.1:' + server.address().port + '/' + delivery.feed,
  publicKey: publicKey.export({ type: 'spki', format: 'pem' })
}
async function prepare(bytes, channel = 'stable') {
  body = bytes
  const indexed = await blocks.indexBlocks([bytes])
  map = Buffer.from(JSON.stringify(indexed.blocks) + '\n')
  const payload = Buffer.from(
    JSON.stringify({
      appId: 'org.lightmusic.desktop.electron',
      platform: process.platform,
      arch: process.arch,
      version: '1.1.0',
      channel,
      kind: delivery.kind,
      file: delivery.file,
      size: bytes.length,
      sha256: indexed.sha256,
      blocks: blocks.digest(map),
      notes: '更新'
    })
  )
  envelope = JSON.stringify({
    payload: payload.toString('base64'),
    signature: sign(null, payload, privateKey).toString('base64')
  })
  sent = 0
  ranges = []
  mode = ''
}
async function download(expected) {
  const seen = new Set()
  const stage = await update.download(
    install,
    config,
    current,
    envelope,
    (_, stats) => seen.add(stats.mode),
    { cache }
  )
  assert.ok(seen.has(expected), [...seen].join(','))
  assert.ok(readFileSync(join(stage, delivery.file)).equals(body))
  await update.verifyStage(stage, config, current, envelope)
}
try {
  const bytes = Buffer.alloc(4 * 1024 * 1024)
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 17 + (i >>> 16)) % 251
  await prepare(bytes, 'preview')
  await assert.rejects(update.check(config, current), /通道/)
  assert.equal((await update.check({ ...config, channel: 'preview' }, current)).m.channel, 'preview')
  await prepare(bytes)
  await assert.rejects(update.check({ ...config, channel: 'preview' }, current), /通道/)
  const controller = new AbortController()
  mode = 'hold'
  await assert.rejects(
    update.download(
      install,
      config,
      current,
      envelope,
      (p) => {
        if (p) controller.abort()
      },
      { cache, signal: controller.signal }
    ),
    { name: 'AbortError' }
  )
  const part = join(cache, 'partial-' + blocks.digest(body) + '.bin')
  const prefix = readFileSync(part).length
  assert.ok(prefix > 0 && prefix < body.length)
  mode = ''
  await download('resume')
  assert.deepEqual(ranges, ['bytes=' + prefix + '-' + (body.length - 1)])
  assert.equal(sent, body.length - prefix)
  console.log('PASS isolated channels, cancellation and verified resume', sent, 'of', body.length)
  for (const failure of ['ignore', 'invalid', 'unsatisfiable', 'corrupt']) {
    mode = failure
    writeFileSync(part, bytes.subarray(0, 65536))
    await download('fallback')
  }
  const next = Buffer.from(bytes)
  next.fill(74, 0, 2048)
  await prepare(next)
  await download('delta')
  assert.ok(sent > 0 && sent < next.length / 2)
  console.log('PASS incremental download', sent, 'of', next.length, 'bytes via', ranges.length, 'range(s)')
  await prepare(bytes)
  mode = 'corrupt'
  await download('fallback')
  await prepare(next)
  mode = 'badMap'
  await download('full')
  assert.equal(sent, body.length)
  assert.equal(ranges.length, 0)
  writeFileSync(join(cache, 'keep.txt'), 'keep')
  await update.clearCache(cache)
  assert.deepEqual(readdirSync(cache), ['keep.txt'])
  console.log('PASS ignored, invalid, corrupt or unavailable ranges, bad index, cache cleanup')
} finally {
  server.closeAllConnections()
  server.close()
}
