// Opt-in KG hot chart, including the search page with suggestions disabled.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const profile = mkdtempSync(join(tmpdir(), 'lm-kg-trends-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const settings = (hotSearch) =>
    w.evaluate(
      (hotSearch) => window.light.send({ type: 'settings', patch: { hotSearch, suggest: false } }),
      hotSearch
    )
  await settings(true)
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  const picker = w.locator('.source-picker select')
  await picker.selectOption('KG')
  const hot = w.locator('.trending-terms button span')
  await hot.first().waitFor({ timeout: 15000 })
  const expected = await w.evaluate(async () => (await window.light.discover('trends', '', 1, 'KG')).notes)
  assert.deepEqual(await hot.allTextContents(), expected.slice(0, 10))
  if (expected.length > 10) await w.getByRole('button', { name: '显示全部热搜' }).click()
  const words = await hot.allTextContents()
  assert.ok(words.length > 0)
  assert.deepEqual(words, expected)
  assert.equal(new Set(words).size, words.length)
  if (expected.length > 10) {
    await w.getByRole('button', { name: '收起热搜' }).click()
    assert.deepEqual(await hot.allTextContents(), expected.slice(0, 10))
  }
  await settings(false)
  await hot.first().waitFor({ state: 'detached' })
  await settings(true)
  await hot.first().waitFor()
  await hot.first().click()
  assert.equal(await w.locator('.lookup-field input').inputValue(), words[0])
  await w.locator('.track.item').first().waitFor({ timeout: 20000 })
  assert.equal(await picker.inputValue(), 'KG')
  console.log(
    'KG hot search, independent toggles, provider order, click to search',
    words.length,
    words.slice(0, 3)
  )
} finally {
  await app?.close()
  if (dirname(profile) === resolve(tmpdir()) && /^lm-kg-trends-[\w-]+$/.test(basename(profile)))
    rmSync(profile, { recursive: true, force: true, maxRetries: 4 })
}
