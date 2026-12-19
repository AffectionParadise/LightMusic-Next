import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-report-entry-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const track = {
  id: 'sample',
  title: '海岸测试',
  artist: '演奏者',
  album: '',
  duration: 30,
  format: 'WAV',
  path: join(profile.path, 'sample.wav')
}
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data: { sample: track },
    history: ['sample'],
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: ['sample'] },
      { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
    ],
    prefs: {
      annualTabEnabled: false,
      autoCheckUpdates: false,
      reduce: true,
      hotSearch: false,
      suggest: false
    }
  })
)
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  const button = (name) => w.getByRole('button', { name, exact: true })
  await button('播放历史').first().click()
  const filter = w.locator('.hist-search input')
  await filter.fill('海岸')
  for (const visible of [false, true, false]) {
    await w.evaluate(
      (annualTabEnabled) => window.light.send({ type: 'settings', patch: { annualTabEnabled } }),
      visible
    )
    await button('听歌报告')
      .first()
      .waitFor({ state: visible ? 'visible' : 'hidden' })
    await w.locator('.hist-report:visible, .hist-report-alt:visible').first().click()
    await w.locator('.annual-head').waitFor()
    await w.waitForTimeout(350)
    assert.equal(await w.locator('.annual-head h1').innerText(), '听歌报告')
    assert.equal((await w.evaluate(() => window.light.initial())).prefs.annualTabEnabled, visible)
    await button('返回播放历史').click()
    await filter.waitFor()
    assert.equal(await filter.inputValue(), '海岸')
  }
  console.log(
    'PASS hidden and visible report navigation preserves history filters and the sidebar preference'
  )
} finally {
  await app.close()
  profile.remove()
}
