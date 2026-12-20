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
// Filtered reports require a playback event with credited listening time.
const started = new Date(Date.now() - 30_000)
const day = Date.UTC(started.getFullYear(), started.getMonth(), started.getDate()) / 86_400_000
const slots = { [day * 4 + Math.floor(started.getHours() / 6)]: 30_000 }
const credit = { id: track.id, title: track.title, artist: track.artist, slots }
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data: { sample: track },
    history: ['sample'],
    listening: [credit],
    historyLog: [
      {
        ...credit,
        key: 'e1',
        started: +started,
        updated: +started + 30_000,
        duration: 30,
        covered: 30,
        position: 30,
        ms: 30_000,
        end: 'ended'
      }
    ],
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: ['sample'] },
      { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
    ],
    prefs: {
      annualTabEnabled: false,
      autoCheckUpdates: false,
      hotSearch: false,
      suggest: false
    }
  })
)
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  const button = (name) => w.getByRole('button', { name, exact: true })
  const feedback = (back) =>
    back.evaluate(async (el) => {
      await Promise.all(el.getAnimations({ subtree: true }).map((animation) => animation.finished))
      const icon = el.firstElementChild
      return {
        background: getComputedStyle(el).backgroundColor,
        width: icon.getBoundingClientRect().width,
        animated: parseFloat(getComputedStyle(icon).transitionDuration) > 0
      }
    })
  await button('播放历史').first().click()
  const filter = w.locator('.hist-search input')
  await filter.fill('海岸')
  for (const patch of [
    { annualTabEnabled: false, reduce: false, reduceFeedback: false },
    { annualTabEnabled: true, reduce: false, reduceFeedback: true },
    { annualTabEnabled: false, reduce: true, reduceFeedback: false, language: 'en', appearanceMode: 'light' }
  ]) {
    const visible = patch.annualTabEnabled
    const en = patch.language === 'en'
    const title = en ? 'Listening report' : '听歌报告'
    const back = button(en ? 'Back to playback history' : '返回播放历史')
    if (en) {
      const win = await app.browserWindow(w)
      await win.evaluate((b) => b.setSize(734, 564))
    }
    await w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
    await button(title)
      .first()
      .waitFor({ state: visible ? 'visible' : 'hidden' })
    await w.locator('.hist-report:visible, .hist-report-alt:visible').first().click()
    await w.locator('.annual-head').waitFor()
    await w.waitForTimeout(350)
    assert.equal(await w.locator('.annual-head h1').innerText(), title)
    assert.ok(await w.locator('.annual-head').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    assert.equal((await w.evaluate(() => window.light.initial())).prefs.annualTabEnabled, visible)
    await w.mouse.move(1, 1)
    const idle = await feedback(back)
    await back.hover()
    const hover = await feedback(back)
    assert.notEqual(hover.background, idle.background, 'Back button should highlight on hover')
    assert.equal(hover.animated, !patch.reduce && !patch.reduceFeedback)
    await w.mouse.move(1, 1)
    assert.deepEqual(await feedback(back), idle)
    if (patch.reduceFeedback) {
      await button('统计说明').focus()
      await w.keyboard.press('Shift+Tab')
      assert.ok(
        await back.evaluate((el) => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none')
      )
      await w.keyboard.press('Enter')
    } else {
      await back.hover()
      await w.mouse.down()
      const pressed = await feedback(back)
      assert.ok(hover.width > idle.width && pressed.width < idle.width)
      await w.mouse.up()
    }
    await filter.waitFor()
    assert.equal(await filter.inputValue(), '海岸')
  }
  console.log(
    'PASS report back hover, press, reduced motion, keyboard and history filters with both sidebar settings'
  )
} finally {
  await app.close()
  profile.remove()
}
