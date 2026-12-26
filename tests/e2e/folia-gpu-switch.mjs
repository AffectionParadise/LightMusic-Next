// Requires a working WebGL2 device for the second launch. The first launch
// uses the same player with both hardware and software GL turned off.
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { guideWave } from '../helpers/guide-wave.mjs'
import assert from 'node:assert/strict'
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-stage-player-'))
const id = 'b'.repeat(64)
const path = join(profile.path, id + '.wav')
writeFileSync(path, guideWave(90))
writeFileSync(
  join(profile.path, id + '.lrc'),
  '[00:00.00]Opening\n[00:20.00]Second\n[00:40.00]Third\n[01:00.00]Fourth'
)
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {
      [id]: {
        id,
        path,
        title: 'Preview',
        artist: 'Test',
        album: 'QA',
        format: 'WAV',
        duration: 90,
        qualityChecked: true
      }
    },
    current: id,
    queue: [{ id, key: id }],
    lists: [{ id: 'local', kind: 'local', title: 'Local', ids: [id] }],
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      autoResume: false,
      hotSearch: false,
      output: 'browser',
      followOS: false,
      followSystemMotion: false,
      style: 'partita',
      mode: 101
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
for (const disable of [true, false]) {
  const app = await electron.launch({
    args: [
      resolve('.'),
      '--mute-audio',
      ...(disable ? ['--disable-gpu', '--disable-software-rasterizer'] : [])
    ],
    env
  })
  try {
    const w = await app.firstWindow()
    w.setDefaultTimeout(10000)
    await w.locator('main > header').waitFor()
    const state = () => w.evaluate(() => window.light.initial())
    const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
    assert.equal((await state()).prefs.style, disable ? 'partita' : 'diorama')
    const available = await w.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2')
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
      return !!gl
    })
    assert.equal(available, !disable)
    await send({ type: 'play', ids: [id] })
    await w.getByRole('button', { name: '打开播放页' }).click()
    const frame = w.locator('main > iframe.folia')
    const root = await frame.elementHandle()
    const host = await root.contentFrame()
    const session = (await state()).session
    let previous = (await state()).time
    for (const style of disable
      ? ['diorama', 'monet', 'mod:lizi-559-highway:stage', 'diorama']
      : ['diorama', 'mod:lizi-559-highway:stage', 'partita']) {
      await send({ type: 'settings', patch: { style } })
      const expected = disable && style !== 'monet' ? 'partita' : style
      await host.waitForFunction(
        (mode) => document.getElementById('stage')?.dataset.mode === mode,
        expected
      )
      await frame.and(w.locator('[data-stage-state=ready]')).waitFor()
      assert.equal(await frame.getAttribute('data-stage-state'), 'ready')
      // Poll the asynchronous IPC result in Node, not the Promise object
      // returned to a browser animation-frame predicate.
      const deadline = Date.now() + 10000
      let current = await state()
      while (current.time <= previous + 0.3 && Date.now() < deadline) {
        await w.waitForTimeout(80)
        current = await state()
      }
      assert.ok(current.time > previous + 0.3, style + ' playback stalled')
      assert.equal(current.prefs.style, style)
      assert.equal(current.session, session)
      previous = current.time
      assert.ok(await root.evaluate((el) => el.isConnected))
      if (disable && expected === 'partita')
        await host.waitForFunction(() =>
          document.getElementById('stage').textContent.replace(/\s/g, '').includes('Opening')
        )
      if (!disable && expected === 'diorama')
        await host.locator('canvas').first().waitFor({ state: 'attached' })
      console.log('PASS', disable ? 'No WebGL2' : 'Restored', style, expected, current.time)
    }
    assert.ok((await state()).time > 0)
  } finally {
    await app.close()
  }
}
