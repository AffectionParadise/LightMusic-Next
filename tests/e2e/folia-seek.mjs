// Run after npm run build. Suspend only the muted player's Web Audio graph.
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { guideWave } from '../helpers/guide-wave.mjs'
import assert from 'node:assert/strict'

const root = mkdtempSync(join(tmpdir(), 'lm-folia-seek-'))
const id = 'a'.repeat(64)
const path = join(root, id + '.wav')
writeFileSync(path, guideWave(90))
writeFileSync(
  join(root, id + '.lrc'),
  '[00:00.00]First\n[00:09.00]Current\n[00:10.00]Boundary\n[00:12.00]Next\n[00:20.00]Far\n[00:25.00]End'
)
writeFileSync(
  join(root, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {
      [id]: {
        id,
        path,
        filename: id + '.wav',
        format: 'WAV',
        title: 'Seek',
        artist: 'Synthetic',
        duration: 90,
        qualityChecked: true
      }
    },
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [id] }],
    queue: [{ id, key: 'entry' }],
    current: 'entry',
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      autoResume: false,
      hotSearch: false,
      effectsOn: true,
      output: 'browser',
      theme: 'default',
      followOS: false
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: root, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
const w = await app.firstWindow()
w.setDefaultTimeout(8000)
const errors = []
w.on('pageerror', (e) => errors.push(e.message))
const send = (c) => w.evaluate((c) => window.light.send(c), c)

try {
  await w.locator('main').waitFor()
  await w.evaluate(() => {
    const sample = AnalyserNode.prototype.getByteFrequencyData
    AnalyserNode.prototype.getByteFrequencyData = function (bins) {
      window.outputContext = this.context
      AnalyserNode.prototype.getByteFrequencyData = sample
      return sample.call(this, bins)
    }
  })
  await send({ type: 'play', ids: [id] })
  await w.waitForFunction(
    () => window.outputContext && +document.querySelector('#audio-system').dataset.clock > 0.45
  )
  await w.getByRole('button', { name: /^(打开播放页|Now playing)$/ }).click()
  // This test reads the upcoming subtitle, which is optional and off by default.
  const display = await w.evaluate(async () => (await window.light.initial()).prefs.foliaDisplay)
  await send({ type: 'settings', patch: { style: 'sonnet', foliaDisplay: { ...display, upcoming: true } } })
  const stage = w.frameLocator('iframe.folia').locator('#stage')
  await stage.locator('canvas').first().waitFor()
  const { session } = await w.evaluate(() => window.light.initial())
  await w.evaluate(async () => {
    const ctx = window.outputContext
    ctx.resume = () => Promise.reject(new DOMException('Test endpoint busy', 'AbortError'))
    await ctx.suspend()
  })

  // Sonnet shows upcoming lines. At 9.98 s the 10 s line must not alternate
  // with the 12 s line as identical clock packets arrive every 40 ms.
  const seek = (time) => send({ type: 'seek', time, session })
  const boundary = async () => {
    await seek(9.98)
    await w.waitForFunction(() => {
      const time = +document.querySelector('#audio-system').dataset.clock
      return time > 9.94 && time < 10
    })
    await stage.getByText('Boundary', { exact: true }).first().waitFor()
    const changes = await stage.evaluate(
      (el) =>
        new Promise((resolve) => {
          const initial = el.innerText
          let changed = false
          const watch = new MutationObserver(() => {
            if (el.innerText !== initial) changed = true
          })
          watch.observe(el, { childList: true, characterData: true, subtree: true })
          setTimeout(() => {
            watch.disconnect()
            resolve(changed)
          }, 800)
        })
    )
    assert.equal(changes, false, 'Folia crossed a line boundary while output was frozen')
  }
  await boundary()

  // Read only timestamps on the real renderer port. The first packet after
  // pointer release must not revert to the position from before the drag.
  const bar = await w.locator('.progress input[type=range]').first().boundingBox()
  await w.mouse.move(bar.x + bar.width * 0.2, bar.y + bar.height / 2)
  await w.mouse.down()
  await w.mouse.move(bar.x + bar.width * 0.46, bar.y + bar.height / 2, { steps: 5 })
  await w.evaluate(() => {
    const post = MessagePort.prototype.postMessage
    window.anchors = []
    MessagePort.prototype.postMessage = function (data, ...rest) {
      if (data?.bins && typeof data.time === 'number') window.anchors.push(data.time)
      return post.call(this, data, ...rest)
    }
    window.restorePort = () => {
      MessagePort.prototype.postMessage = post
    }
  })
  await w.mouse.up()
  await w.waitForFunction(() => window.anchors.length >= 4)
  const anchors = await w.evaluate(() => window.anchors)
  assert.ok(
    anchors.every((time) => time > 38 && time < 44),
    JSON.stringify(anchors)
  )
  await boundary()

  // A small seek within the old acknowledgement tolerance crosses the same line.
  await w.locator('.progress .exact-readout:visible').first().click()
  const position = w.locator('.progress .exact-value input:visible').first()
  await position.fill('10.18')
  await w.evaluate(() => {
    window.anchors = []
  })
  await position.press('Enter')
  await w.waitForFunction(() => window.anchors.filter((t) => t > 10).length >= 4)
  const small = await w.evaluate(() => {
    window.restorePort()
    return window.anchors.slice(window.anchors.findIndex((t) => t > 10))
  })
  assert.ok(
    small.every((time) => time > 10.1 && time < 10.2),
    JSON.stringify(small)
  )
  await boundary()
  await w.evaluate(async () => {
    const ctx = window.outputContext
    delete ctx.resume
    await ctx.resume()
  })
  await w.waitForFunction(() => +document.querySelector('#audio-system').dataset.clock > 10.25)
  await stage.getByText('Far', { exact: true }).first().waitFor()
  await send({ type: 'toggle' })
  await seek(9.98)
  await stage.getByText('Boundary', { exact: true }).first().waitFor()
  const state = await w.evaluate(() => window.light.initial())
  assert.equal(state.playing, false)
  assert.equal(state.session, session)
  assert.deepEqual(errors, [])
  console.log('PASS Folia stalled output, drag, short seek, backward seek, recovery and pause')
} finally {
  await app.close()
}
