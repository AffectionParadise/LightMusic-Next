import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-roll-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const name = readdirSync('out/renderer/assets').find(file => /^stemProcessor-[\w-]+\.js$/.test(file))
assert.ok(name)
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const page = await app.firstWindow()
  await page.locator('main').waitFor()
  const results = await page.evaluate(async name => {
    const rate = 32000
    async function run(roll, silent = false, seek = false) {
      const ctx = new OfflineAudioContext(2, rate * 5, rate)
      await ctx.audioWorklet.addModule(new URL('./assets/' + name, location.href).href)
      const node = new AudioWorkletNode(ctx, 'light-stems', {
        outputChannelCount: [2],
        processorOptions: {
          stems: ['0--------'.repeat(81),'0--------'.repeat(81)],
          side: 0, seconds: 8, lead: 0, pivot: 0.5, beat: 0.5, bass: true, roll
        }
      })
      const source = ctx.createBufferSource()
      source.buffer = ctx.createBuffer(2, rate * 5, rate)
      // Isolated test impulses, no audio fixture or sound device.
      const start = roll >= 75 ? 0 : roll >= 50 ? 1.5 : 2.5
      if (!silent) source.buffer.getChannelData(0)[Math.round(rate * (start + 0.03))] = 0.85
      const clock = node.parameters.get('progress')
      clock.setValueAtTime(0,0)
      if (seek) clock.linearRampToValueAtTime(0.125,1).setValueAtTime(0.375,1.001)
      else clock.linearRampToValueAtTime(0.625,5)
      source.connect(node).connect(ctx.destination)
      source.start()
      const output = await ctx.startRendering()
      const x = output.getChannelData(0)
      const peaks = []
      for (let i = rate * (start + 0.5); i < x.length; i++) {
        if (Math.abs(x[i]) > 0.025 && (!peaks.length || i - peaks.at(-1) > 128)) peaks.push(i)
      }
      return {
        roll, pulses: peaks.length, first: peaks[1] - peaks[0] || 0,
        final: peaks.at(-2) - peaks.at(-3) || 0,
        tail: peaks.filter(i => i >= rate * 3.5).length,
        clean: output.getChannelData(1).every(v => v === 0) &&
          x.every(v => Number.isFinite(v) && Math.abs(v) <= 1) && x.subarray(rate * 4).every(v => v === 0)
      }
    }
    const rows = []
    for (const value of [0,25,50,75,100]) rows.push(await run(value))
    rows.push(await run(100,true), await run(100,false,true))
    return rows
  }, name)
  console.log(results)
  assert.ok(results.every(r => r.clean))
  assert.equal(results[0].pulses, 0)
  assert.equal(results[1].pulses, 4)
  assert.ok(results[2].pulses > results[1].pulses && results[2].first > results[2].final)
  for (const row of results.slice(3,5)) assert.ok(row.pulses > 12 && row.final < row.first && row.tail > 0)
  assert.equal(results[4].tail, 1)
  assert.equal(results[5].pulses, 0)
  assert.ok(results[6].pulses < 4 && !results[6].tail)
  console.log('PASS offline AudioWorklet roll, acceleration, spinback, silence, seek and stereo isolation')
} finally {
  await app.close()
}
