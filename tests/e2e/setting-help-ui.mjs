import { answerPrompt } from '../helpers/decision.mjs'
import { checkDisclosure } from '../helpers/disclosure.mjs'
import { _electron as electron } from 'playwright'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { deflateSync } from 'node:zlib'
import assert from 'node:assert/strict'

const temp = mkdtempSync(join(tmpdir(), 'LightMusic-help-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: join(temp, 'profile'), LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/setting-help')
mkdirSync(shots, { recursive: true })
const input = join(temp, 'playlists.json')
const json = JSON.stringify({
  localPlaylists: [
    {
      localPlaylistIsDefault: true,
      localPlaylistName: 'Music',
      localPlaylistMusicList: [join(temp, 'missing.flac')]
    }
  ]
})
writeFileSync(input, json)
writeFileSync(join(temp, 'config.lmd'), 'damaged')
writeFileSync(join(temp, 'config.lmd.bak'), deflateSync(json))
const app = await electron.launch({
  env,
  args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1']
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
  await app.evaluate(
    ({ dialog }, { temp, input }) => {
      globalThis.helpDialogs = []
      dialog.showOpenDialog = async (opts) => {
        globalThis.helpDialogs.push(opts)
        return { filePaths: [opts.properties.includes('openDirectory') ? temp : input] }
      }
      dialog.showSaveDialog = async (opts) => {
        globalThis.helpDialogs.push(opts)
        return { canceled: true }
      }
    },
    { temp, input }
  )
  const dialogs = () => app.evaluate(() => globalThis.helpDialogs)
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const button = (name) => w.getByRole('button', { name, exact: true })
  const setting = (key) => w.locator('[data-pref="' + key + '"]')
  const nav = w.locator('.pref-grid nav button')
  const snap = async (name) => {
    await w.mouse.move(10, 10)
    await w.waitForTimeout(320)
    await w.screenshot({ path: join(shots, name + '.png') })
  }
  await button('设置').click()
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await w.evaluate(() => {
    Object.defineProperty(window, 'queryLocalFonts', {
      configurable: true,
      value: async () => [{ family: 'Arial' }, { family: 'Consolas' }]
    })
  })
  await button('系统字体').click()
  const font = w.locator('.type-item').first()
  await checkDisclosure(font, '.type-name', '.disclosure')
  await w.locator('.type-name').evaluateAll(async ([first, second]) => {
    for (const button of [first, second, first]) {
      button.click()
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    }
  })
  await w.waitForFunction(() =>
    document.querySelectorAll('.type-preview').length === 1 &&
    document.querySelector('.type-item .disclosure:not([inert])')?.clientHeight > 20
  )
  assert.equal(await font.locator('.type-name').getAttribute('aria-expanded'), 'true')
  assert.equal(await font.locator('.type-preview').count(), 1)
  await nav.nth(1).click()
  await setting('romaji').locator('input').check()
  await checkDisclosure(w.locator('details.reading-fields'), 'summary')
  await setting('romaji').locator('input').uncheck()
  await nav.nth(2).click()
  const picture = w.locator('details.picture-settings').first()
  const sizes = await checkDisclosure(picture, 'summary')
  const heading = picture.locator('summary')
  await heading.focus()
  await w.keyboard.press('Enter')
  await picture.evaluate(async (el, { folded, full }) => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const timeout = performance.now() + 350
    while (el.getBoundingClientRect().height <= folded + 1 && performance.now() < timeout)
      await frame()
    const height = el.getBoundingClientRect().height
    if (height <= folded + 1 || height >= full)
      throw Error('No animated disclosure on keyboard activation')
    const trigger = el.querySelector('summary')
    for (let i = 0; i < 3; i++) {
      const before = el.getBoundingClientRect().height
      trigger.click()
      if (Math.abs(el.getBoundingClientRect().height - before) > 1)
        throw Error('Disclosure jumped when reversed')
      await frame()
    }
  }, sizes)
  await w.waitForFunction((folded) => {
    const el = document.querySelector('details.picture-settings')
    return !el.open && Math.abs(el.getBoundingClientRect().height - folded) < 1
  }, sizes.folded)
  assert(await heading.evaluate((el) => el === document.activeElement))
  await w.emulateMedia({ reducedMotion: 'reduce' })
  assert(await picture.evaluate((el) => {
    const start = el.offsetHeight
    el.querySelector('summary').click()
    const full = el.offsetHeight
    el.querySelector('summary').click()
    return full > start && el.offsetHeight === start
  }))
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await w.locator('.pref-grid nav [data-page="sources"]').click()
  const rounded = (el, pseudo) => {
    const style = getComputedStyle(el, pseudo)
    const radius = parseFloat(style.getPropertyValue('--field-radius'))
    return radius > 0 && ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'].every(
      (corner) => parseFloat(style['border' + corner + 'Radius']) === radius
    )
  }
  const entry = w.locator('.source-config-entry')
  await entry.hover()
  await w.waitForFunction(() => {
    const el = document.querySelector('.source-config-entry:hover')
    return el && getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)'
  })
  assert.ok(await entry.evaluate(rounded))
  await entry.click()
  assert.equal(await entry.getAttribute('aria-expanded'), 'true')
  assert.ok(await entry.evaluate(rounded))
  await checkDisclosure(w.locator('.lx-panel'), 'button[aria-expanded]', '.disclosure')
  await w.locator('.source-config-dialog .source-login-title .btn').click()
  await w.locator('.source-config-dialog').waitFor({ state: 'hidden' })
  assert.ok(await entry.evaluate((el) => document.activeElement === el))
  console.log('PASS font preview, reading and picture panels, reduced motion and source URL transitions')
  const search = w.locator('.pref-search input')
  await search.fill('播放失败时自动换源')
  await search.press('Enter')
  const hit = await setting('autoSwitch').elementHandle()
  await hit.evaluate((el) => {
    const glow = el.getAnimations({ subtree: true }).find((a) => a.effect.pseudoElement === '::after')
    if (!glow) throw Error('未显示搜索结果定位高亮')
    glow.pause()
    glow.currentTime = 100
  })
  assert.ok(await hit.evaluate(rounded, '::after'))
  assert.equal(await hit.evaluate((el) => getComputedStyle(el, '::after').pointerEvents), 'none')
  // 高亮过程中切换搜索，旧行不能在新结果页继续着色。
  await search.fill('回滚导入')
  assert.equal(await hit.getAttribute('data-setting-hit'), null)
  await hit.dispose()
  await w.locator('.pref-results button').filter({ hasText: '回滚导入' }).first().click()
  await setting('restore').waitFor()
  const anchor = w.locator('.pref-anchors button').last()
  await anchor.click()
  await w.waitForTimeout(350)
  await checkDisclosure(setting('backup'), '.setting-info', '.setting-description')
  await setting('backup').locator('.setting-info').click()
  await snap('backup')
  await setting('backup').locator('.setting-info').click()
  const revert = w.locator('.settings .dialog > .end button').first()
  await revert.hover()
  // 内容滚动不改变指针下的底栏按钮。
  await w.locator('.pref-page').evaluate((el) => {
    el.scrollTop = 0
  })
  await w.getByRole('tooltip').filter({ hasText: '偏好' }).waitFor()
  await revert.focus()
  await w.keyboard.press('Tab')
  await w.keyboard.press('Shift+Tab')
  await w.getByRole('tooltip').filter({ hasText: '偏好' }).waitFor()
  await w.mouse.move(10, 10)
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((x) => x.isVisible())
      .setContentSize(690, 490)
  )
  for (const language of ['zh', 'en']) {
    const en = language === 'en'
    await send({
      type: 'settings',
      patch: { language, theme: en ? 'day' : 'default', followOS: false, reduce: true }
    })
    await w.locator('.pref-grid nav [data-page="storage"]').click()
    await anchor.click()
    for (const key of ['legacyFolder', 'legacy', 'backup', 'restore']) {
      const control = setting(key).locator('.setting-info')
      const text = setting(key).locator('.setting-description')
      await control.press('Enter')
      assert.equal(await control.getAttribute('aria-expanded'), 'true')
      assert.equal(await control.getAttribute('aria-controls'), await text.getAttribute('id'))
      assert.match(await text.innerText(), en ? /[a-z]{4}/ : /[一-龥]/)
      assert.ok(
        await setting(key).evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth + 1 &&
            el.querySelector('.setting-description').clientHeight > 20
        )
      )
      if (key === 'restore') {
        await w.waitForFunction(() => {
          const help = document.querySelector('[data-pref="restore"] .setting-description')
          const page = document.querySelector('.pref-page')
          return help.getBoundingClientRect().bottom <= page.getBoundingClientRect().bottom + 1
        })
        await snap('rollback-' + language)
      }
      await control.press('Space')
      assert.equal(await control.getAttribute('aria-expanded'), 'false')
      await control.press('Tab')
      assert.ok(
        await setting(key)
          .locator('.import-action')
          .evaluate((el) => el === document.activeElement)
      )
    }
    for (const [tab, key] of [
      ['themes', 'designs'],
      ['storage', 'cacheUsage'],
      ['engine', 'diagnostics'],
      ['playback', 'trackTools']
    ]) {
      await w.locator('.pref-grid nav [data-page="' + tab + '"]').click()
      const info = setting(key).locator('.setting-info')
      await info.click()
      assert.equal(await info.getAttribute('aria-expanded'), 'true')
      await info.click()
    }
    assert.equal((await dialogs()).length, 0)
  }
  await button('Done').click()
  const previewBackup = async (type) => {
    const request = send({ type })
    const preview = await answerPrompt(w, 'backup', 'cancel')
    await request
    return preview
  }
  const fallback = await previewBackup('legacyFolder')
  assert.match(fallback.detail, /config\.lmd\.bak/)
  assert.match(fallback.detail, /replaces the current queue/)
  const preview = await previewBackup('legacy')
  assert.match(preview.detail, /playlists\.json/)
  assert.match(preview.detail, /settings will stay the same/)
  assert.match(await send({ type: 'restore' }), /No pre-import backup/)
  await send({ type: 'settings', patch: { language: 'zh' } })
  const importing = send({ type: 'legacy' })
  await answerPrompt(w, 'backup')
  assert.match(await importing, /已导入/)
  const before = await w.evaluate(() => window.light.initial())
  const rollback = await previewBackup('restore')
  assert(rollback.danger)
  assert.match(rollback.detail, /改动会丢失/)
  assert.deepEqual((await w.evaluate(() => window.light.initial())).lists, before.lists)
  assert.deepEqual(errors, [])
  console.log(
    'PASS action explanations, two languages, search, keyboard, backup preview and rollback cancellation'
  )
} finally {
  await app.close()
}
