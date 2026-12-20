// Public samples only. No playback cache, third-party resolver or persistent media.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { parseBuffer } from 'music-metadata'
import { createServer } from 'vite'
const vite = await createServer({
  configFile: false,
  envFile: false,
  server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  logLevel: 'error'
})
const load = (name) => vite.ssrLoadModule('/src/services/' + name + '.ts')
const signal = () => AbortSignal.timeout(15000)
let step = 'catalogue'
try {
  const { stream } = await load('online')
  const { resolveMedia, NotAvailable } = await load('media/mediaSources')
  const { audioDetails, recording } = await load('sources/kg/records')
  const { downloadTiers } = await load('sources/kg/availability')
  const rows = (await audioDetails(['265053481', '995881286', '32155307'], signal())).flatMap((r) =>
    recording(r)
  )
  const track = (id) => rows.find((t) => t.remote.kgMixId === id)
  const tiers = (r) => downloadTiers(r.kgMixId, r.releaseId, r.hash, signal())
  step = 'restricted samples'
  const listen = track('995881286')
  const unavailable = track('32155307')
  assert.deepEqual(await tiers(listen.remote), [])
  assert.ok(await resolveMedia(listen, signal(), 128000, 'play'))
  await assert.rejects(resolveMedia(listen, signal(), 128000, 'download'), NotAvailable)
  for (const purpose of ['play', 'download'])
    await assert.rejects(resolveMedia(unavailable, signal(), 128000, purpose), NotAvailable)
  console.log('PASS play-only and unavailable recordings')
  const t = track('265053481'),
    r = t.remote
  const grants = await tiers(r)
  for (const [q, key, name] of [
    [128000, 'hash', '128 kbps'],
    [320000, 'hqHash', '320 kbps'],
    [999000, 'sqHash', 'FLAC']
  ]) {
    step = name
    assert.ok(grants.includes(name) && r[key])
    const res = await stream(t, null, AbortSignal.timeout(30000), q, 'download', false, false)
    const size = Number(res.headers.get('content-length'))
    assert.ok(res.status === 200 && size > 0 && size < 16000000)
    const buf = Buffer.from(await res.arrayBuffer())
    assert.equal(buf.length, size)
    assert.ok(createHash('md5').update(buf).digest('hex') === r[key].toLowerCase())
    const { format } = await parseBuffer(buf, { duration: true })
    assert.ok(Math.abs(format.duration - t.duration) < 1)
    assert.equal(format.container, key === 'sqHash' ? 'FLAC' : 'MPEG')
    console.log('PASS', name, res.status, buf.length, format.container, format.duration, 'file hash')
  }
} catch (error) {
  console.log('FAIL', step, error.name, error.code || '')
  process.exitCode = 1
} finally {
  await vite.close()
}
