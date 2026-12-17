// Opt-in live check. The URL must point to a trusted LX script supporting Kuwo.
// Usage: node tests/live/lx-live.mjs <https-script-url> [search-term]
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const [, , url, term = '茉莉花'] = process.argv
assert.ok(url, 'Provide the HTTPS URL of a trusted LX source')
const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'lm-lx-live-')) }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const read = () => w.evaluate(() => window.light.initial())
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  await send({
    type: 'settings',
    patch: { autoSwitch: false, skipFailed: false, playQuality: 128000, preferLossless: false }
  })
  assert.equal(await send({ type: 'lxImportUrl', url }), '')
  const source = (await read()).lxSource
  assert.ok(source?.enabled && source.providers.includes('kw'), 'The source must support Kuwo')
  console.log('Imported', source.name, source.version)
  const songs = await w.evaluate((q) => window.light.search(q, 'KW', 1), term)
  const choices = songs.filter((t) => t.source === 'KW' && !t.video && !t.restricted && t.duration > 30)
  assert.ok(choices.length, 'No playable catalogue entries')
  let success = false
  for (const t of choices.slice(0, 3)) {
    const before = await read()
    await send({ type: 'play', ids: [t.id] })
    let s,
      proof,
      decoded = false
    for (let i = 0; i < 45; i++) {
      await w.waitForTimeout(400)
      s = await read()
      if (s.session === before.session) continue
      proof = await w.evaluate(() => ({ ...document.querySelector('#audio-system').dataset }))
      decoded =
        Number(proof.session) === s.session &&
        s.playing &&
        !s.error &&
        !s.actualSource &&
        s.queue.find((e) => e.key === s.current)?.id === t.id &&
        Number(proof.clock) > 3 &&
        Number(proof.peak) > 0
      if (decoded || (!s.playing && s.error)) break
    }
    const lx = s.lxPlayback
    console.log(
      t.title,
      t.artist,
      JSON.stringify({ lx, decoded, seconds: proof?.clock, peakHz: proof?.peak })
    )
    if (decoded && lx?.used && lx.name === source.name) {
      success = true
      break
    }
  }
  if (process.env.LIGHTMUSIC_SHOTS && (await read()).lxPlayback) {
    mkdirSync(process.env.LIGHTMUSIC_SHOTS, { recursive: true })
    await w.locator('.now-actions .track-more').first().click()
    await w.getByRole('menuitem', { name: '歌曲信息', exact: true }).click()
    const info = w.getByRole('dialog', { name: '音频信息' })
    await info.locator('summary').click()
    const row = info.getByText('LX 解析', { exact: true })
    await row.waitFor()
    await w.waitForTimeout(500)
    await row.scrollIntoViewIfNeeded()
    await w.screenshot({ path: join(process.env.LIGHTMUSIC_SHOTS, 'lx-resolution.png') })
  }
  await send({ type: 'lxRemove' })
  assert.ok(success, 'No verified LX playback. Built-in fallback does not count.')
} finally {
  await app.close()
}
