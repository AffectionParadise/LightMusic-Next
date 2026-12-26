import assert from 'node:assert/strict'
import { existsSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const seconds = process.argv.includes('--long') ? 165 : process.argv.includes('--mixer') ? 45 : 18
function sampleWav(file) {
  const rate = 44100
  const pcm = Buffer.alloc(rate * 2 * seconds)
  for (let i = 0; i < pcm.length / 2; i++) {
    const t = (i / rate) % 0.5
    const level = Math.floor(i / rate * 2) % 4 === 0 ? 1 : 0.6
    pcm.writeInt16LE(Math.round(level * Math.sin(t * 380) * Math.exp(-20 * t) * 24000), i * 2)
  }
  const header = Buffer.alloc(44)
  header.write('RIFF')
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  header.writeUInt32LE(36 + pcm.length, 4)
  writeFileSync(file, Buffer.concat([header, pcm]))
  writeFileSync(file.replace(/\.wav$/i, '.lrc'), '[00:00]夜色刚好\n[00:04]微光相随\n[00:08]晚风入梦')
}

const tempRoot = existsSync(tmpdir()) ? tmpdir() : resolve('.scratch')
process.env.TEMP = tempRoot
process.env.TMP = tempRoot
const fixture = mkdtempDisposableSync(join(tempRoot, 'lm-folia-ai-'))
const dir = fixture.path
const wav = join(dir, '夜色刚好.wav')
sampleWav(wav)
const profile = join(dir, 'profile')
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
const models = process.env.LIGHTMUSIC_TEST_MIX_DIR
if (models) {
  const { mkdirSync, copyFileSync } = await import('node:fs')
  mkdirSync(join(profile, 'AutoMix'), { recursive: true })
  for (const file of ['beat_this.onnx', 'mel-filterbank.bin', 'htdemucs-wgsl.bin', 'UVR-MDX-NET-Voc_FT.onnx']) {
    copyFileSync(join(models, file), join(profile, 'AutoMix', file))
  }
}
const fallback = process.argv.includes('--cpu')
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output', ...(fallback ? ['--disable-gpu', '--disable-features=WebGPU'] : [])], env })
try {
  const w = await app.firstWindow()
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, wav)
  await w.getByRole('button', { name: '添加歌曲文件', exact: true }).click()
  await w.locator('[data-track="夜色刚好"]').dblclick()
  const state = () => w.evaluate(() => window.light.initial())
  const patch = changes => w.evaluate(changes => window.light.send({ type: 'settings', patch: changes }), changes)
  if (process.argv.includes('--mixer') || process.argv.includes('--ink')) {
    const { verify } = await import('./folia-inference.mjs')
    await verify(app, w, state, patch, fallback)
  } else {
  assert.equal((await state()).prefs.foliaAnalysis, false)
  await patch({ foliaAnalysis: true, mixSuspend: true })
  assert.equal((await state()).foliaScan?.status, 'waiting')
  await patch({ mixSuspend: false })
  if (models) {
    assert.equal((await state()).foliaScan?.status, 'analyzing')
    await patch({ foliaAnalysis: false })
    assert.equal((await state()).foliaScan, undefined)
    await patch({ foliaAnalysis: true })
    await w.evaluate(() => window.light.send({ type: 'toggle' }))
    const start = Date.now()
    let scan
    let prev
    while (Date.now() - start < 305000) {
      scan = (await state()).foliaScan
      if (!scan || scan.status !== 'analyzing') break
      const phase = scan.job ? 'stems' : 'beats'
      if (phase !== prev) console.log('phase', phase)
      prev = phase
      await new Promise(resolve => setTimeout(resolve, 500))
    }
    console.log('analysis', JSON.stringify({
      status: scan?.status, beats: scan?.data?.beatTimes.length, bars: scan?.data?.downbeats?.length,
      coverage: scan?.data?.coverage, vocalFrames: scan?.data?.vocals?.levels.length, drumHits: scan?.data?.drums?.length,
      backend: scan?.data?.provider, stems: scan?.device, elapsed: Date.now() - start
    }))
    assert.ok(['partial', 'ready'].includes(scan?.status))
    const unexpected = scan.data.beatTimes.filter((time, i, times) =>
      time >= seconds || Math.abs(time - Math.round(time * 2) / 2) > 0.1 || time - times[i - 1] < 0.4)
    console.log('Pulse alignment', { first: scan.data.beatTimes.slice(0, 3), last: scan.data.beatTimes.slice(-3), unexpected: unexpected.slice(0, 4) })
    assert.ok(scan.data.beatTimes.length > 10)
    assert.deepEqual(unexpected, [])
    assert.equal(scan.data.beatTimes.length, seconds * 2)
    assert.ok(scan.data.downbeats.length > 0 && scan.data.downbeats.length < scan.data.beatTimes.length / 2)
    const aligned = scan.data.downbeats.filter(t => Math.abs(t - Math.round(t / 2) * 2) < 0.1)
    assert.ok(aligned.length >= scan.data.downbeats.length * 0.8, 'Expected downbeats on the louder pulses')
    assert.ok(scan.data.vocals.levels.length >= seconds * 10 - 1)
    assert.ok(scan.data.beatTimes.some(t => Math.abs(t - seconds / 2) < 1), 'Missing center beats')
    assert.ok(scan.data.beatTimes.at(-1) > seconds - 2, 'Missing final beats')
    if (scan.device === 'webgpu') assert.ok(scan.data.drums.length > 10)
    if (fallback) {
      assert.equal(scan.device, 'fallback')
      assert.equal(scan.data.drums, undefined)
    }
    assert.equal(await w.evaluate(() => window.light.foliaWindow('x'.repeat(36), 0)), undefined)
  } else assert.equal((await state()).foliaScan?.status, 'missing')
  await patch({ foliaAnalysis: false })
  assert.equal((await state()).foliaScan, undefined)
  console.log('PASS Folia analysis lifecycle', models ? 'with installed models' : 'without weights')
  }
} finally {
  await app.close()
  fixture.remove()
}
