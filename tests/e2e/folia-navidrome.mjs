// Offline Electron regression. The two mono calibration tones are generated in memory.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, watch, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const profile = mkdtempSync(join(tmpdir(), 'lm-folia-navidrome-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const username = 'test-' + randomUUID()
const secret = randomUUID()
const privateValues = new Set([secret, username])
const songs = [
  { id: 'tone-a', title: 'Test signal A', artist: 'Fixture', duration: 30 },
  { id: 'tone-b', title: 'Test signal B', artist: 'Fixture', duration: 36 }
]
function signal(seconds, frequency) {
  const rate = 44100
  const bytes = Buffer.alloc(44 + rate * seconds * 2)
  bytes.write('RIFF')
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(rate, 24)
  bytes.writeUInt32LE(rate * 2, 28)
  bytes.writeUInt16LE(2, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(bytes.length - 44, 40)
  for (let i = 0; i < rate * seconds; i++)
    bytes.writeInt16LE(Math.round(2400 * Math.sin(2 * Math.PI * frequency * i / rate)), i * 2 + 44)
  return bytes
}
const audio = new Map(songs.map((song, i) => [song.id, signal(song.duration, i ? 1321 : 727)]))
const streams = []
let downloads = 0, redirects = 0, invalid = 0
let downloadRole = false, streamRole = true, redirect = false
const listen = async server => {
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  return 'http://127.0.0.1:' + server.address().port
}
const trap = createServer((_req, res) => {
  redirects++
  res.writeHead(403).end()
})
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const method = /^\/rest\/(\w+)\.view$/.exec(url.pathname)?.[1]
  const q = url.searchParams
  const salt = q.get('s')
  const token = q.get('t')
  if (!method || !salt || !token || q.has('p') || q.get('u') !== username ||
      token !== createHash('md5').update(secret + salt).digest('hex') ||
      req.url.includes(secret) || req.headers.authorization) {
    invalid++
    res.writeHead(403).end()
    return
  }
  privateValues.add(token)
  privateValues.add(salt)
  if (method === 'download') {
    downloads++
    if (redirect) res.writeHead(302, { Location: 'http://127.0.0.1:' + trap.address().port + '/rejected' }).end()
    else res.writeHead(403).end()
    return
  }
  if (method === 'stream') {
    const id = q.get('id')
    const bytes = audio.get(id)
    if (!bytes || !streamRole) {
      res.writeHead(403).end()
      return
    }
    const range = req.headers.range
    const m = /^bytes=(\d+)-(\d*)$/.exec(range ?? '')
    const start = m ? Number(m[1]) : 0
    const end = Math.min(bytes.length - 1, m?.[2] ? Number(m[2]) : bytes.length - 1)
    if ((range && !m) || start > end) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + bytes.length }).end()
      return
    }
    streams.push({ id, start, end })
    res.writeHead(m ? 206 : 200, {
      'Content-Type': 'audio/wav',
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      ...(m && { 'Content-Range': 'bytes ' + start + '-' + end + '/' + bytes.length })
    })
    res.end(bytes.subarray(start, end + 1))
    return
  }
  const data = {
    ping: { version: '1.16.1', type: 'navidrome', serverVersion: 'fixture' },
    getUser: { user: { username, streamRole, downloadRole } },
    getOpenSubsonicExtensions: { openSubsonicExtensions: [] },
    getMusicFolders: { musicFolders: { musicFolder: [] } },
    search3: { searchResult3: { song: songs } }
  }
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ 'subsonic-response': { status: 'ok', ...data[method] } }))
})
function publicOnly(text) {
  assert.ok(!text.includes('/rest/stream.view') && !text.includes('/rest/download.view'), 'Raw server URL exposed')
  for (const value of privateValues) assert.ok(!text.includes(value), 'Private login data exposed')
}
const cache = join(profile, 'media-cache')
const imported = join(profile, 'home-library')
let cacheWrite = false
function checkDisk() {
  assert.equal(cacheWrite, false, 'Unexpected playback cache write')
  assert.ok(!existsSync(cache) || !readdirSync(cache).some(name => /^stream-|\.wav$/i.test(name)))
  assert.ok(!existsSync(imported) || !readdirSync(imported).length)
  publicOnly(readFileSync(join(profile, 'library.json'), 'utf8'))
}
let app, watcher
try {
  const address = await listen(server)
  await listen(trap)
  writeFileSync(join(profile, 'library.json'), JSON.stringify({
    version: 1, data: {}, queue: [],
    lists: [
      { id: 'local', title: '本地音乐', kind: 'local', ids: [] },
      { id: 'liked', title: '我喜欢', kind: 'collection', ids: [] }
    ],
    prefs: { autoCheckUpdates: false, onlineLyrics: false, autoResume: false, hotSearch: false }
  }))
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const page = await app.firstWindow()
  page.setDefaultTimeout(10000)
  const rendererRequests = []
  page.on('request', r => rendererRequests.push([r.url(), r.headers()]))
  await page.waitForSelector('#audio-system', { state: 'attached' })
  watcher = watch(cache, (_event, name) => {
    if (name && /^stream-|\.wav$/i.test(name)) cacheWrite = true
  })
  const action = async command => {
    const result = await page.evaluate(c => window.light.integration(c), command)
    publicOnly(JSON.stringify(result))
    return result
  }
  const connect = () => action({ type: 'connect', target: 'navidrome', address, username, secret, remember: false })
  const play = song => action({ type: 'listen', value: song.id })
  const snapshot = async () => {
    const state = await page.evaluate(() => window.light.initial())
    publicOnly(JSON.stringify(state))
    const id = state.queue.find(row => row.key === state.current)?.id
    return { session: state.session, track: state.tracks[id] }
  }
  // Match the live session and a decoded frequency peak. A successful command
  // or an optimistic seek clock alone cannot satisfy this assertion.
  async function advancing(session, frequency, seconds) {
    const frame = await page.waitForFunction(({ session, frequency, seconds }) => {
      const { clock, peak, session: current } = document.querySelector('#audio-system').dataset
      return Number(current) === session && Math.abs(Number(peak) - frequency) < 120 &&
        Number(clock) > seconds && Number(clock)
    }, { session, frequency, seconds })
    return frame.jsonValue()
  }
  async function verify(song, frequency) {
    const before = (await snapshot()).session
    assert.ok(!(await play(song)).error)
    await page.waitForFunction(old => Number(document.querySelector('#audio-system').dataset.session) !== old, before)
    const { session, track } = await snapshot()
    assert.match(track.id, /^nav-[a-f0-9]{64}$/)
    assert.equal(track.title, song.title)
    assert.equal(track.format, 'Navidrome')
    assert.equal(track.noDownload, true)
    const start = await advancing(session, frequency, 0.15)
    await advancing(session, frequency, start + 0.2)
    assert.ok(streams.some(entry => entry.id === song.id))
    checkDisk()
    return session
  }
  const linked = await connect()
  assert.equal(linked.error, undefined)
  const view = linked.accounts.navidrome
  assert.equal(view.server.download, false)
  assert.equal(view.server.stream, true)
  const [first, second] = view.items
  assert.equal((await action({ type: 'import', value: first.id })).error, 'auth')
  assert.equal(downloads, 0)
  const session = await verify(first, 727)
  await page.evaluate(session => window.light.send({ type: 'seek', session, time: 16 }), session)
  const sought = await advancing(session, 727, 16.1)
  assert.ok(sought < 20, 'Seek missed its target')
  await advancing(session, 727, sought + 0.2)
  const next = await verify(second, 1321)
  assert.notEqual(next, session)
  const handle = (await snapshot()).track.id
  const readRange = () => app.evaluate(async ({ net }, id) => {
    const r = await net.fetch('light://media/' + id, { headers: { Range: 'bytes=4096-4111' } })
    return { status: r.status, cache: r.headers.get('cache-control'), bytes: [...new Uint8Array(await r.arrayBuffer())] }
  }, handle)
  assert.deepEqual(await readRange(), {
    status: 206, cache: 'no-store', bytes: [...audio.get(second.id).subarray(4096, 4112)]
  })
  assert.ok(streams.some(row => row.id === second.id && row.start === 4096 && row.end === 4111))
  console.log('PASS Navidrome streams two synthetic WAVs with advancing clocks, decoded peaks and seek')

  assert.equal((await action({ type: 'disconnect', target: 'navidrome' })).notice, 'disconnected')
  const reads = streams.length
  assert.equal((await play(first)).error, 'auth')
  assert.equal((await readRange()).status, 403)
  assert.equal(streams.length, reads)
  streamRole = false
  downloadRole = true
  const restricted = await connect()
  assert.equal(restricted.accounts.navidrome.server.stream, false)
  assert.equal((await play(second)).error, 'auth')
  assert.equal(streams.length, reads)
  assert.equal((await action({ type: 'import', value: first.id })).error, 'auth')
  assert.equal(downloads, 1)
  redirect = true
  assert.ok((await action({ type: 'import', value: second.id })).error)
  assert.equal(downloads, 2)
  assert.equal(redirects, 0)
  assert.equal(invalid, 0)
  publicOnly(JSON.stringify(rendererRequests))
  await app.close()
  app = undefined
  checkDisk()
  console.log('PASS disabled downloads, HTTP 403, disconnect, stream denial, redirect refusal and clean playback cache')
} finally {
  watcher?.close()
  await app?.close().catch(() => {})
  for (const service of [server, trap]) {
    service.closeAllConnections()
    service.close()
  }
  rmSync(profile, { recursive: true, force: true, maxRetries: 4 })
}
