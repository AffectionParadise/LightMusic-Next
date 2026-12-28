import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { renderSVG } from 'uqr'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-login-dialog-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  await w.waitForSelector('main')
  const main = await app.browserWindow(w)
  const settings = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const shots = process.env.LIGHTMUSIC_SHOTS
  const shot = async (name) => {
    if (!shots) return
    mkdirSync(shots, { recursive: true })
    await w.waitForTimeout(300)
    await w.screenshot({ path: join(shots, name + '.png') })
  }
  // 使用本地非登录二维码与内置头像，截图不含真实凭据。
  const image =
    'data:image/jpeg;base64,' + readFileSync('resources/theme/images/autumn.jpg').toString('base64')
  const sample =
    'data:image/svg+xml;base64,' +
    Buffer.from(renderSVG('LightMusic offline sample for QR layout only', { border: 4 })).toString('base64')
  await app.evaluate(
    ({ ipcMain }, { image, sample }) => {
      ipcMain.removeHandler('source-account')
      const accounts = ['NC', 'KG', 'QQ', 'QS', 'BI', 'MG', 'HF', 'FA', 'YY'].map((source, i) => ({
        source,
        revision: 1,
        phase: i < 8 ? 'guest' : 'public',
        feeds: ['daily', 'likes', 'playlists', 'recent', 'following']
      }))
      let firstLogin = true
      ipcMain.handle('source-account', (_, q) => {
        if (q.op === 'status') return { accounts: globalThis.noSources ? [] : accounts }
        const row = accounts.find((a) => a.source === q.source)
        if (q.revision !== row.revision) throw Error('Stale account')
        if (q.op === 'login' || q.op === 'refreshQr') {
          if (q.op === 'refreshQr') {
            if (row.phase !== 'pending') throw Error('Not pending')
            globalThis.refreshCount = (globalThis.refreshCount ?? 0) + 1
          }
          if (firstLogin) {
            firstLogin = false
            return { accounts, error: 'network' }
          }
          row.phase = 'pending'
          row.revision++
          if (q.source === 'NC') {
            if (!q.official) throw Error('Expected website sign-in')
            row.officialLogin = 'pending'
            return { accounts }
          }
          if (q.source === 'QQ' && q.op === 'refreshQr') {
            row.issuingQr = true
            return new Promise((resolve) => {
              globalThis.finishQr = () => resolve({ accounts, error: 'changed' })
            })
          }
          return { accounts, qr: sample + '#' + row.revision }
        }
        if (q.op === 'check') {
          if (q.source === 'QQ') {
            Object.assign(row, { phase: 'expired', revision: row.revision + 1 })
            return { accounts, error: 'expired' }
          }
          if (q.source === 'QS') {
            Object.assign(row, {
              phase: 'guest',
              revision: row.revision + 1,
              loginRetryAt: Date.now() + 2300
            })
            return { accounts, error: 'qrLimited' }
          }
          if (globalThis.acceptScan) {
            Object.assign(row, {
              phase: 'active',
              officialLogin: undefined,
              revision: row.revision + 1,
              name: row.source === 'NC' ? '听风' : '秋日' + '音乐'.repeat(40),
              avatar: row.source === 'NC' ? image : undefined,
              checked: Date.now()
            })
          }
        } else if (q.op === 'disconnect') {
          Object.assign(row, {
            phase: 'guest',
            issuingQr: false,
            revision: row.revision + 1,
            avatar: undefined,
            name: undefined,
            checked: undefined
          })
          if (q.source === 'QQ') globalThis.finishQr?.()
        } else if (q.op === 'feed') return { accounts, page: { items: [], more: false } }
        else throw Error('Unexpected account operation')
        return { accounts }
      })
    },
    { image, sample }
  )
  const trigger = w.locator('.account-login-trigger')
  const fold = w.locator('aside .account-toggle')
  const sources = w.locator('aside .account-sources')
  const dialog = w.locator('.source-login-dialog')
  const row = (source) => w.locator('.source-account[data-account="' + source + '"]')
  const action = (source, name) => row(source).getByRole('button', { name, exact: true })
  const nav = (source) => w.locator('aside .account-nav[data-source="' + source + '"]')
  const openSettings = async () => {
    await w.getByRole('button', { name: '设置', exact: true }).first().click()
    await w.locator('.pref-side nav button[data-page="sources"]').click()
    await row('NC').waitFor()
  }
  const escape = async () => {
    await w.keyboard.press('Escape')
    await w.locator('.source-accounts').waitFor({ state: 'detached' })
  }
  const checkDialog = async () => {
    await row('QS').waitFor()
    assert.equal(await dialog.locator('.source-account').count(), 8)
    assert.ok(await row('BI').isVisible())
    assert.ok(await row('MG').getByRole('button', { name: /在官网登录|Sign in on website/ }).isVisible())
    for (const site of ['HF', 'FA'])
      assert.ok(await row(site).getByRole('button', { name: /在官网登录|Sign in on website/ }).isVisible())
    assert.equal(await dialog.locator('[data-account="YY"]').count(), 0)
    assert.ok(await dialog.locator('.account-public-note').isVisible())
    assert.equal(await dialog.getAttribute('aria-modal'), 'true')
    assert.ok(await dialog.evaluate((el) => el.contains(document.activeElement)))
    assert.ok(await trigger.evaluate((el) => !!el.closest('[inert]')))
    assert.deepEqual(
      await dialog.evaluate((el) =>
        [
          el,
          ...el.querySelectorAll('.body,.account-line,.source-login-title,.account-qr,.account-qr-actions')
        ]
          .filter((r) => r.scrollWidth > r.clientWidth + 1)
          .map((r) => r.className)
      ),
      []
    )
  }

  async function checkSidebar() {
    const metrics = await w.locator('.library > aside').evaluate((aside) => {
      function label(el) {
        const range = document.createRange()
        const node = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim())
        range.selectNodeContents(node)
        return range.getBoundingClientRect().left
      }
      const centers = [...aside.querySelectorAll('.caption .btn')].map((button) => {
        const rect = button.getBoundingClientRect()
        return rect.left + rect.width / 2
      })
      if (aside.classList.contains('icons-only')) return { centers }
      const captions = [...aside.querySelectorAll('.caption')]
      const names = [...aside.querySelectorAll('.account-nav > span:last-child')]
      return {
        centers,
        captions: captions.map((el) => label(el.querySelector('.account-toggle') ?? el)),
        names: [label(aside.querySelector('.nav:not(.account-nav)')), ...names.map(label)],
        clipped: captions.some((el) => el.scrollWidth > el.clientWidth + 1)
      }
    })
    for (const values of [metrics.centers, metrics.captions, metrics.names]) {
      if (values)
        assert.ok(
          values.length >= 2 && Math.max(...values) - Math.min(...values) < 1,
          JSON.stringify(metrics)
        )
    }
    assert.ok(!metrics.clipped)
  }

  await main.evaluate((win) => win.setSize(1120, 740))
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await settings({ language: 'zh', appearanceMode: 'dark', followOS: false, reduce: false })
  assert.equal(await fold.count(), 0)
  await trigger.focus()
  await w.keyboard.press('Enter')
  await checkDialog()
  for (const site of ['FA', 'HF', 'MG']) {
    await w.keyboard.press('Shift+Tab')
    assert.ok(await action(site, '在官网登录').evaluate((e) => e === document.activeElement))
  }
  for (const site of ['HF', 'FA']) {
    await w.keyboard.press('Tab')
    assert.ok(await action(site, '在官网登录').evaluate((e) => e === document.activeElement))
  }
  await w.keyboard.press('Tab')
  assert.ok(
    await dialog.getByRole('button', { name: '关闭' }).evaluate((e) => e === document.activeElement)
  )
  await action('KG', '登记设备并登录').click()
  await w.locator('dialog:modal').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('dialog:modal').waitFor({ state: 'hidden' })
  await action('NC', '在官网登录').click()
  await row('NC').getByText('无法验证平台响应，请稍后重试').waitFor()
  assert.equal(await nav('NC').count(), 0)
  await action('BI', '登录').click()
  await row('BI').locator('.account-qr img').waitFor()
  const code = row('BI').locator('.account-qr img')
  const original = await code.getAttribute('src')
  const search = dialog.getByRole('searchbox', { name: '搜索音源或账号名' })
  await row('BI').locator('.login-steps [aria-current="step"]').filter({ hasText: '扫码' }).waitFor()
  await search.fill(' ＱＱ Music ')
  await row('BI').waitFor({ state: 'detached' })
  assert.ok(await row('QQ').isVisible())
  await search.fill('无匹配的昵称')
  await dialog.getByText('没有匹配的音源或账号').waitFor()
  await search.press('Escape')
  await code.waitFor()
  assert.equal(await code.getAttribute('src'), original)
  assert.equal(await search.inputValue(), '')
  assert.ok(await search.evaluate((input) => input === document.activeElement))
  await action('BI', '刷新二维码').focus()
  await w.keyboard.press('Enter')
  await row('BI').locator('.account-qr img[src$="#3"]').waitFor()
  await code.evaluate((image) => image.decode())
  assert.ok((await code.getAttribute('src')) !== original)
  assert.equal(await app.evaluate(() => globalThis.refreshCount), 1)
  assert.ok(await action('BI', '刷新二维码').evaluate((e) => e === document.activeElement))
  await checkDialog()
  await shot('pending')
  await action('QQ', '登录').click()
  await action('QQ', '检查登录').click()
  await row('QQ').getByText('二维码已失效').waitFor()
  assert.equal(await row('QQ').locator('.account-qr img').count(), 0)
  await action('QQ', '刷新二维码').click()
  await row('QQ').locator('.account-qr img').waitFor()
  await action('QQ', '刷新二维码').click()
  await row('QQ').getByText('正在获取二维码…').waitFor()
  assert.equal(await row('QQ').locator('.account-qr img').count(), 0)
  assert.ok(await action('QQ', '检查登录').isDisabled())
  await action('QQ', '取消').click()
  await action('QQ', '登录').waitFor()
  assert.equal(await row('QQ').locator('.account-qr img').count(), 0)
  assert.equal(app.windows().length, 1)
  await action('QS', '登录').click()
  await action('QS', '检查登录').click()
  await row('QS')
    .getByText(/操作频繁/)
    .waitFor()
  assert.equal(await row('QS').locator('.account-qr').count(), 0)
  assert.ok(await action('QS', '登录').isDisabled())
  await escape()
  assert.ok(await trigger.evaluate((el) => el === document.activeElement))
  await openSettings()
  await row('BI').locator('.account-qr img').waitFor()
  await action('BI', '刷新二维码').click()
  await row('BI').locator('.account-qr img[src$="#4"]').waitFor()
  assert.equal(await app.evaluate(() => globalThis.refreshCount), 3)
  await row('QS')
    .getByText(/操作频繁/)
    .waitFor()
  assert.ok(await action('QS', '登录').isDisabled())
  await row('QS')
    .getByText(/可手动重试/)
    .waitFor()
  assert.ok(await action('QS', '登录').isEnabled())
  assert.equal(await nav('QS').count(), 0)
  console.log('PASS shared QR cooldown across the sidebar and settings, no automatic sign-in')
  await action('BI', '取消').click()
  await action('NC', '在官网登录').click()
  await row('NC').locator('.login-steps [aria-current="step"]').filter({ hasText: '网页登录' }).waitFor()
  assert.equal(await row('NC').locator('.account-qr').count(), 0)
  await app.evaluate(() => {
    globalThis.acceptScan = true
  })
  await action('NC', '检查登录').click()
  await row('NC').locator('.account-avatar img[data-ready]').waitFor()
  const settingsFilter = w.locator('.source-accounts').getByRole('searchbox')
  await settingsFilter.fill('听风')
  await row('QQ').waitFor({ state: 'detached' })
  assert.ok(await row('NC').isVisible())
  await settingsFilter.press('Escape')
  await row('QQ').waitFor()
  await escape()
  assert.equal(await w.locator('.account-caption').innerText(), '已登录音源')
  assert.equal(await fold.count(), 0)
  await checkSidebar()
  await trigger.click()
  await checkDialog()
  await row('NC').locator('.account-avatar img[data-ready]').waitFor()
  await action('KG', '登录').click()
  await action('KG', '检查登录').click()
  await action('KG', '退出账号').waitFor()
  assert.equal(
    await dialog.locator('.source-login-title').getByRole('status').innerText(),
    '已登录 2 个音源'
  )
  await shot('signed-in')
  await dialog.getByRole('button', { name: '关闭' }).click()
  await dialog.waitFor({ state: 'detached' })
  await checkSidebar()
  assert.equal(await fold.getAttribute('aria-controls'), await sources.getAttribute('id'))
  assert.equal(await fold.getAttribute('aria-expanded'), 'true')
  assert.equal(await fold.locator('small').innerText(), '2')
  // 在旧行移除前采样退场并反向。
  const movement = await sources.evaluate(async (group) => {
    const button = document.querySelector('aside .account-toggle')
    const height = () => group.getBoundingClientRect().height
    const transitions = () => group.getAnimations({ subtree: true })
      .filter(a => a.transitionProperty === 'height' || a.transitionProperty === 'block-size')
    await Promise.allSettled(transitions().map(a => a.finished))
    const full = height()
    button.click()
    await Promise.resolve()
    const exiting = transitions()
    for (const a of exiting) {
      a.pause()
      a.currentTime = a.effect.getTiming().duration * 0.35
    }
    const mid = height()
    const inert = group.querySelectorAll('[inert][aria-hidden=true] .account-nav').length
    button.click()
    await Promise.resolve()
    const reverse = height()
    await Promise.allSettled(transitions().map(a => a.finished))
    return { full, mid, inert, reverse, end: height(), exits: exiting.length }
  })
  assert.equal(movement.inert, 2)
  assert.ok(movement.exits > 0, JSON.stringify(movement))
  assert.ok(movement.mid > 0 && movement.mid < movement.full, JSON.stringify(movement))
  assert.ok(Math.abs(movement.mid - movement.reverse) < 1, JSON.stringify(movement))
  assert.equal(movement.end, movement.full)
  await fold.press('Space')
  await sources.locator('button').first().waitFor({ state: 'detached' })
  assert.equal(await fold.getAttribute('aria-expanded'), 'false')
  assert.ok(await fold.evaluate(el => el === document.activeElement))
  await w.keyboard.press('Tab')
  assert.ok(await trigger.evaluate(el => el === document.activeElement))
  await w.keyboard.press('Enter')
  await dialog.waitFor()
  await escape()
  assert.equal(await fold.getAttribute('aria-expanded'), 'false')
  await fold.press('ArrowRight')
  await nav('NC').click()
  const heading = w.locator('.account-heading')
  const tabs = w.locator('.account-content .account-tabs')
  await heading.locator('.account-avatar img[data-ready]').waitFor()
  assert.equal(await heading.locator('h1').innerText(), '听风')
  assert.match(await heading.locator('small').innerText(), /^网易云.*本次登录.*已验证/)
  assert.ok(
    await tabs.evaluate((el) => {
      const title = el.previousElementSibling.getBoundingClientRect()
      const bar = el.getBoundingClientRect()
      // 共享页签收缩以容纳全部标签和已选图标。
      const css = getComputedStyle(el)
      const labels = [...el.querySelectorAll(':scope > button:not(.page-tab-more) > .page-tab-content')]
      const natural =
        labels.reduce((sum, label) => sum + label.getBoundingClientRect().width, 0) +
        (labels.length - 1) * parseFloat(css.columnGap) +
        parseFloat(css.paddingLeft) + parseFloat(css.paddingRight) +
        parseFloat(css.borderLeftWidth) + parseFloat(css.borderRightWidth)
      return bar.top > title.bottom && Math.abs(bar.left - title.left) < 1 &&
        bar.right <= title.right + 1 && labels.length === 4 &&
        Math.abs(bar.width - Math.min(title.width, Math.ceil(natural + 1))) < 1
    })
  )
  await tabs.getByRole('button', { name: '推荐' }).focus()
  await w.keyboard.press('ArrowRight')
  assert.equal(await tabs.locator('button:focus').innerText(), '收藏')
  await w.keyboard.press('Enter')
  await tabs.locator('[aria-label="收藏"][aria-pressed="true"]').waitFor()
  await shot('profile')
  await fold.press('ArrowLeft')
  await nav('KG').waitFor({ state: 'detached' })
  assert.equal(await nav('NC').getAttribute('aria-current'), 'page')
  assert.ok(await tabs.locator('[aria-label="收藏"][aria-pressed="true"]').isVisible())
  await fold.press('Enter')
  await nav('KG').waitFor()
  console.log('PASS source disclosure, interruption, keyboard, independent sign-in and current account')
  await trigger.click()
  await escape()
  assert.ok(await tabs.locator('[aria-label="收藏"][aria-pressed="true"]').isVisible())
  await nav('KG').click()
  await heading.getByText(/^秋日/).last().waitFor()
  assert.equal(await heading.locator('.account-avatar').innerText(), '秋')
  assert.ok(await heading.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await openSettings()
  await action('KG', '退出账号').click()
  await action('KG', '登录').waitFor()
  await escape()
  assert.equal(await nav('KG').count(), 0)
  await settings({ language: 'en', appearanceMode: 'light' })
  await main.evaluate((win) => win.setSize(790, 540))
  await w.locator('aside:not(.icons-only) .account-caption', { hasText: 'SIGNED IN' }).waitFor()
  await checkSidebar()
  await nav('NC').click()
  await settings({ language: 'en', appearanceMode: 'light', showTabText: false })
  await main.evaluate((win) => win.setSize(690, 490))
  await w.locator('main.light aside.icons-only .account-login-trigger').click()
  await checkSidebar()
  await checkDialog()
  await action('KG', 'Sign in').waitFor()
  await shot('narrow')
  await main.evaluate((win) => win.webContents.setZoomFactor(1.5))
  await w.waitForFunction(() => innerWidth < 510)
  await checkDialog()
  await shot('zoom')
  await main.evaluate((win) => win.webContents.setZoomFactor(2))
  await w.waitForFunction(() => innerWidth < 370)
  await action('KG', 'Sign in').click()
  await action('KG', 'Refresh QR code').click()
  await checkDialog()
  await action('KG', 'Cancel').click()
  await escape()
  await settings({ showTabText: true })
  await w.locator('aside.icons-only .account-login-trigger').waitFor()
  // 矮视口中页头随结果一起滚动。确认页头滚出后列表能实际占满播放器上方空间。
  await w
    .locator('.account-viewport .account-results')
    .evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }))
  assert.ok(
    await w.locator('.account-results').evaluate((el) => {
      const bar = document.querySelector('.playback-bar')
      const viewport = el.closest('.scroll').getBoundingClientRect()
      const results = el.getBoundingClientRect()
      return (
        Math.min(bar.getBoundingClientRect().top, results.bottom) - Math.max(viewport.top, results.top) >=
        72
      )
    })
  )
  const more = tabs.getByRole('button', { name: 'More categories' })
  await more.waitFor()
  assert.ok(await tabs.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await more.evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await more.click()
  await w.getByRole('menuitem', { name: 'History', exact: true }).click()
  await tabs.locator('[aria-label="History"][aria-pressed="true"]').waitFor()
  await trigger.click()
  await action('NC', 'Sign out').click()
  await action('NC', 'Sign in on website').waitFor()
  await escape()
  assert.equal(await nav('NC').count(), 0)
  assert.equal(await heading.count(), 0)
  // 退出账号不改变主窗口独立的紧凑布局断点。
  await w.locator('aside.icons-only .account-login-trigger').waitFor()
  assert.ok(await trigger.evaluate((el) => el === document.activeElement))
  await main.evaluate((win) => win.webContents.setZoomFactor(1))
  await w.locator('aside:not(.icons-only) .account-login-trigger').waitFor()
  assert.ok(await trigger.evaluate((el) => el === document.activeElement))
  await app.evaluate(() => {
    globalThis.noSources = true
  })
  await trigger.click()
  await dialog.getByText('No music sources available.').waitFor()
  await w.locator('.popup-layer:not([inert]) > .backdrop').click({ position: { x: 2, y: 2 } })
  await dialog.waitFor({ state: 'detached' })
  assert.ok(await trigger.evaluate((el) => el === document.activeElement))
  console.log('PASS sidebar sign-in, shared QR, two-way session updates, focus, profile and account tabs')
} finally {
  try {
    await app?.close()
  } finally {
    profile.remove()
  }
}
