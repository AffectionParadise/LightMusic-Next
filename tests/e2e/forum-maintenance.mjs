// Search through the renderer with an isolated profile and an HTTP 200 maintenance page.
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

for (const language of ['zh', 'en']) {
  using profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-forum-'))
  writeFileSync(
    join(profile.path, 'library.json'),
    JSON.stringify({
      version: 1,
      data: {},
      lists: [],
      queue: [],
      prefs: {
        reduce: true,
        autoResume: false,
        autoCheckUpdates: false,
        language,
        languageSystem: false,
        hotSearch: false,
        suggest: false,
        rememberSources: false,
        defaultSource: 'HF'
      }
    })
  )
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
  try {
    const w = await app.firstWindow()
    await w.locator('main').waitFor()
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].setSize(930, 680)
      globalThis.checks = 0
      globalThis.fetch = async (input) => {
        const url = new URL(input)
        if (url.hostname === 'www.hifiti.net' && url.pathname === '/search') {
          globalThis.checks++
          if (globalThis.recovered) return new Response('<a href="/music/31">Artist - Fixture</a>')
          return new Response(
            '<div class="card-body text-center"><h4 class="card-title mb-2">大版本维护升级中</h4></div>'
          )
        }
        return new Response(null, { status: 404 })
      }
    })
    await w
      .locator('aside .nav')
      .filter({ hasText: language === 'zh' ? '搜索' : 'Search' })
      .first()
      .click()
    const selector = w.locator('.search-page .source-picker select')
    await selector.selectOption('HF')
    const input = w.locator('.search-field input')
    await input.fill('Fixture')
    await input.press('Enter')
    await w
      .getByText(language === 'zh' ? /维护中|正在维护/ : /maintenance/i)
      .first()
      .waitFor()
    assert.ok(await app.evaluate(() => globalThis.checks > 0))
    assert.equal(await w.locator('.search-page .track.item').count(), 0)
    await app.evaluate(() => {
      globalThis.recovered = true
    })
    const retry = w.getByRole('button', { name: language === 'zh' ? '重试' : 'Retry', exact: true }).first()
    await retry.click()
    await w.locator('.search-page .track.item').filter({ hasText: 'Fixture' }).first().waitFor()
    assert.equal(await w.getByText(language === 'zh' ? /维护中|正在维护/ : /maintenance/i).count(), 0)
    console.log('PASS', language, 'maintenance notice and recovery')
  } finally {
    await app.close()
  }
}
