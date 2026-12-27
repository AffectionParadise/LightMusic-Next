import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-dialog-fields-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const scale = Number(process.env.LIGHTMUSIC_TEST_SCALE || 1)
const filename = 'sample.wav'
const path = join(profile.path, filename)
writeFileSync(path, guideWave(5))
writeFileSync(
  join(profile.path, 'subscriptions.json'),
  JSON.stringify([{ url: 'https://example.org/feed.xml', title: '测试播客' }])
)
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    prefs: {
      autoCheckUpdates: false,
      autoResume: false,
      showTabText: true,
      onlineLyrics: false,
      hotSearch: false,
      suggest: false,
      followOS: false,
      appearanceMode: scale > 1 ? 'light' : 'dark'
    },
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: ['one'] },
      { id: 'liked', title: '我的收藏', kind: 'collection', ids: [] }
    ],
    data: {
      one: {
        id: 'one',
        path,
        filename,
        format: 'WAV',
        title: '测试音乐',
        duration: 5,
        qualityChecked: true
      }
    }
  })
)
const app = await electron.launch({
  env,
  args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=' + scale]
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(5500)
  await w.locator('main').waitFor()
  const win = await app.browserWindow(w)
  const cdp = await w.context().newCDPSession(w)
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false })
  const key = (name) => w.keyboard.press(name)
  async function check(field, action, into, back) {
    await action.scrollIntoViewIfNeeded()
    const style = () =>
      action.evaluate(async (el) => {
        await new Promise(requestAnimationFrame)
        await Promise.allSettled(
          el
            .getAnimations()
            .filter((a) => a instanceof CSSTransition)
            .map((a) => a.finished)
        )
        const css = getComputedStyle(el)
        return [css.backgroundColor, css.color]
      })
    await w.mouse.move(7, 5)
    const idle = await style()
    await action.hover()
    assert.notDeepEqual(await style(), idle)
    await field.press(into)
    await key(back)
    await key(into)
    assert.ok(await action.evaluate((el) => el.matches(':focus-visible')))
    assert.notDeepEqual(await style(), idle)
    await win.evaluate((b) => b.blurWebView())
    await w.waitForFunction(() => !document.hasFocus())
    await win.evaluate((b) => b.focusOnWebView())
    await w.waitForFunction(() => document.hasFocus())
    await w.mouse.move(9, 7)
    assert.ok(await action.evaluate((el) => el === document.activeElement && !el.matches(':hover')))
    assert.deepEqual(await style(), idle, String(action) + ' retained hover after pointer exit')
    await action.click()
    assert.ok(await field.evaluate((el) => el === document.activeElement))
    console.log('PASS field hover, keyboard handoff, focus restoration', String(action))
  }
  for (const [width, height] of [
    [1120, 760],
    [720, 530]
  ]) {
    await win.evaluate((b, size) => b.setContentSize(...size), [width, height])
    console.log('Viewport', await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]))
    await w.getByRole('button', { name: '主菜单', exact: true }).click()
    await w.getByRole('menuitem', { name: '播客订阅', exact: true }).click()
    const search = w.getByLabel('搜索订阅', { exact: true })
    await search.fill('测试')
    await check(search, w.locator('.podcast-shelf .hub-input button'), 'Tab', 'Shift+Tab')
    assert.equal(await search.inputValue(), '')
    await key('Escape')
    await w.locator('.media-hub').waitFor({ state: 'detached' })
    await w.locator('aside .nav[aria-label="本地音乐"]').click()
    await w.locator('.local-music [data-track]').first().click({ button: 'right' })
    await w.getByRole('menuitem', { name: '编辑文件标签' }).click()
    const title = w.locator('.tag-editor').getByRole('textbox', { name: '标题', exact: true })
    const original = await title.inputValue()
    await title.fill('修改测试')
    await check(
      title,
      w.locator('.tag-field button:has([data-icon="fieldRestore"])').first(),
      'Shift+Tab',
      'Tab'
    )
    assert.equal(await title.inputValue(), original)
    await w
      .locator('.tag-editor input[type=file]')
      .setInputFiles(resolve('resources/theme/images/default.png'))
    const resetCover = w.locator('.tag-editor button:has([data-icon="coverRestore"])')
    await resetCover.press('Enter')
    await resetCover.waitFor({ state: 'hidden' })
    assert.ok(
      await w
        .locator('.tag-cover button')
        .first()
        .evaluate((el) => el === document.activeElement)
    )
    await key('Escape')
    await w.locator('.tag-editor').waitFor({ state: 'detached' })
  }
} finally {
  await app.close()
}
