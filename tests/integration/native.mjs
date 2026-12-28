import { createServer } from 'vite'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import assert from 'node:assert/strict'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { sinkProcess } = await dev.ssrLoadModule('/src/services/media/wasapi.ts')
  const dir = mkdtempSync(join(tmpdir(), 'PCM 验证 '))
  const shared = process.argv.includes('--shared')
  const selected = process.argv.includes('--device')
  const device = selected
    ? (await (await dev.ssrLoadModule('/src/services/media/endpoints.ts')).endpoints())[0]?.id
    : ''
  if (selected) assert.ok(shared && device, 'No active Windows output device')
  const proc = sinkProcess(
    resolve('resources'),
    dir,
    44100,
    shared ? 0 : 48000,
    shared ? 'auto' : 'S24LE',
    false,
    !shared,
    device,
    selected ? 7 : 4,
    selected
  )
  proc.stderr.on('data', (b) => console.log(b.toString().slice(0, 200)))
  proc.stdin.on('error', () => {})
  let caps = ''
  proc.stdout.on('data', (b) => (caps += b.toString()))
  const samples = new Float32Array(44100 * 2)
  for (let i = 0; i < 44100; i++)
    samples[2 * i] = samples[2 * i + 1] = Math.sin((440 * 2 * Math.PI * i) / 44100) * 0.25
  proc.stdin.end(shared ? Buffer.alloc(samples.byteLength) : Buffer.from(samples.buffer))
  const [code] = await once(proc, 'close', { signal: AbortSignal.timeout(12000) })
  console.log(
    caps
      .split(/\r?\n/)
      .filter((x) => x.includes(':endpoint'))
      .slice(0, 1)
  )
  assert.equal(code, 0)
  if (shared) {
    assert.ok(caps.includes(':endpoint.GstPad:sink: caps = audio/x-raw'))
    console.log('PASS silent WASAPI shared mode', selected ? 'explicit device' : 'default')
  } else {
    const out = readFileSync(join(dir, 'converted.pcm'))
    let hits = 0
    for (let i = 6; i < out.length - 2; i += 6)
      if (out.readIntLE(i - 6, 3) < 0 && out.readIntLE(i, 3) >= 0) hits++
    console.log('frames', out.length / 6, 'frequency', hits)
    assert.ok(Math.abs(out.length / 6 - 48000) < 48 && Math.abs(hits - 440) < 2)
    console.log('PASS GStreamer PCM transport, stereo 44.1 kHz float -> 48 kHz 24 bit')
  }
} finally {
  await dev.close()
}
