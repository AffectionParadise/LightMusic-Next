import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-account-chooser-'))
const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/account-chooser')
const scale = process.argv.includes('--200') ? 2 : process.argv.includes('--125') ? 1.25 : 1
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const prefs = {
  language: 'zh',
  appearanceMode: 'dark',
  followOS: false,
  reduce: false,
  followSystemMotion: false,
  autoCheckUpdates: false,
  autoResume: false,
  annualTabEnabled: true,
  recommendTabEnabled: true,
  rememberSources: true,
  suggest: false,
  hotSearch: false,
  showTabText: true
}
const track = { id: 'demo', title: '示例曲目', artist: '轻音', duration: 120 }
const lists = [
  { id: 'local', title: '本地音乐', kind: 'local', ids: [track.id] },
  { id: 'liked', title: '我的收藏', kind: 'collection', ids: [track.id] }
]
const names = ['云端听众', '26530001234', '月光放映室']
const sources = ['网易云', '酷狗', '哔哩哔哩']
let app
try {
  mkdirSync(shots, { recursive: true })
  writeFileSync(
    join(profile.path, 'library.json'),
    JSON.stringify({
      version: 1,
      prefs,
      lists,
      data: { demo: track },
      history: ['demo'],
      sourceMemory: { discover: 'ALL' }
    })
  )
  app = await electron.launch({
    env,
    args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=' + scale]
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(6500)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
  const win = await app.browserWindow(w)
  await win.evaluate((b) => b.setContentSize(1110, 755))
  await app.evaluate(({ ipcMain }, names) => {
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', (_, kind, term, page, source) => ({
      kind,
      term,
      page,
      source,
      items: [],
      songs: [],
      failed: []
    }))
    ipcMain.removeHandler('source-account')
    globalThis.chooserAccounts = ['NC', 'KG', 'BI', 'QQ'].map((source, i) => ({
      source,
      name: names[i],
      revision: 1,
      phase: 'active',
      feeds: i === 3 ? ['likes'] : i === 2 ? ['recent', 'home'] : ['recent', 'likes', 'daily']
    }))
    ipcMain.handle('source-account', (_, q) => {
      const accounts = globalThis.chooserAccounts
      if (q.op === 'status') return { accounts }
      if (q.op === 'feed') {
        globalThis.chooserVisit = [q.source, q.feed]
        return { accounts, page: { items: [], more: false } }
      }
      throw Error('Unexpected operation ' + q.op)
    })
  }, names)
  await w.reload()
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  const nav = (name) => w.locator('aside').getByRole('button', { name, exact: true }).first().click()
  const trigger = w.locator('.account-link:visible')
  const menu = w.locator('.popup-menu.account-chooser')
  const rows = menu.getByRole('menuitem')
  const key = (value) => w.keyboard.press(value)
  const focused = (el) => el.evaluate((node) => node === document.activeElement)
  const settle = (el) =>
    el.evaluate(async (node) => {
      await Promise.allSettled(node.getAnimations({ subtree: true }).map((a) => a.finished))
    })
  async function open(label, expected, keyboard = true) {
    // 上一页的同类入口在切换时仍可见，待目标页的按钮接管后再核对唯一入口及菜单。
    await trigger.and(w.getByRole('button', { name: label, exact: true })).waitFor()
    assert.equal(await trigger.getAttribute('aria-label'), label)
    assert.ok(await trigger.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), label + ' clipped')
    if (keyboard) {
      await trigger.focus()
      await key('ArrowDown')
    } else await trigger.click()
    await menu.waitFor()
    await settle(menu)
    assert.equal(await menu.getAttribute('aria-label'), label)
    assert.deepEqual(await rows.locator('strong').allTextContents(), expected)
    assert.equal(await rows.count(), expected.length)
    const issues = await menu.evaluate((el) => {
      const bad = []
      const rect = el.getBoundingClientRect()
      if (rect.x < 0 || rect.y < 0 || rect.right > innerWidth || rect.bottom > innerHeight)
        bad.push('viewport')
      if (el.scrollWidth > el.clientWidth + 1) bad.push('overflow')
      for (const row of el.querySelectorAll('button')) {
        const icon = row.querySelector('.track-mark')
        const image = [...icon.querySelectorAll('img')].find((i) => i.offsetWidth)
        const title = row.querySelector('strong')
        const name = row.querySelector('small[dir]')
        const gap = title.getBoundingClientRect().left - icon.getBoundingClientRect().right
        if (!image?.naturalWidth || icon.offsetWidth > 40 || gap < 6 || gap > 14) bad.push('badge')
        if (title.scrollWidth > title.clientWidth + 1 || name.clientWidth < 160) bad.push('label')
        if (title.getBoundingClientRect().bottom > name.getBoundingClientRect().top) bad.push('overlap')
        if (name.textContent.length < 15 && name.scrollWidth > name.clientWidth + 1) bad.push('nickname')
      }
      return bad
    })
    assert.deepEqual(issues, [], label)
    if (keyboard) assert.ok(await focused(rows.first()))
  }
  async function close() {
    await key('Escape')
    await menu.waitFor({ state: 'detached' })
    assert.ok(await focused(trigger))
    await w.locator('.menu-exit.account-chooser').waitFor({ state: 'detached' })
  }
  async function shot(name) {
    const box = await menu.boundingBox()
    const button = await trigger.boundingBox()
    await w.screenshot({
      path: join(shots, name + '-' + scale + '.png'),
      clip: {
        x: box.x - 7,
        y: button.y - 6,
        width: box.width + 14,
        height: box.y + box.height - button.y + 14
      }
    })
  }
  await nav('播放历史')
  await open('云端记录', sources)
  assert.deepEqual(await rows.locator('small[dir]').allTextContents(), names)
  await key('End')
  assert.ok(await focused(rows.last()))
  assert.ok((await rows.last().getAttribute('aria-label')).includes(names[2]))
  await key('Home')
  await key('ArrowDown')
  assert.ok(await focused(rows.nth(1)))
  const width = (await trigger.boundingBox()).width
  await key('Enter')
  await w.locator('.account-content .account-heading h1').getByText(names[1], { exact: true }).waitFor()
  await w.locator('.account-content .account-tools').waitFor()
  assert.deepEqual(await app.evaluate(() => globalThis.chooserVisit), ['KG', 'recent'])
  await key('Alt+ArrowLeft')
  await w.waitForFunction(() => document.activeElement?.classList.contains('account-link'))
  assert.equal((await trigger.boundingBox()).width, width)
  await open('云端记录', sources, false)
  assert.equal(await rows.nth(1).locator('.account-recent').innerText(), '上次访问')
  await rows.nth(1).hover()
  await settle(menu)
  assert.ok(await focused(rows.nth(1)))
  await shot('history-dark')
  const exit = await menu.evaluate((el) => {
    const width = el.offsetWidth
    el.querySelector('button').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    return new Promise((resolve) =>
      requestAnimationFrame(() => {
        const copy = document.querySelector('.menu-exit.account-chooser')
        resolve(copy?.inert && copy.getAttribute('aria-hidden') === 'true' && copy.offsetWidth === width)
      })
    )
  })
  assert.ok(exit, 'closing copy is inert and retains the menu width')
  await key('ArrowDown')
  await menu.waitFor()
  assert.equal(await w.locator('.menu-exit.account-chooser').count(), 0)
  await w.mouse.click(10, 10)
  await menu.waitFor({ state: 'detached' })
  console.log('PASS history, pointer, keyboard visit, return, stable trigger and interrupted closing')
  const long = '长昵称' + 'abcdefghij'.repeat(7)
  await app.evaluate((_, name) => {
    globalThis.chooserAccounts[2].name = name
  }, long)
  await w.reload()
  await win.evaluate((b) => b.setContentSize(850, 660))
  await nav('听歌报告')
  await open('云端记录', sources)
  assert.ok((await rows.last().getAttribute('aria-label')).includes(long))
  await shot('report')
  await close()
  await win.evaluate((b) => b.webContents.setZoomFactor(2))
  await open('云端记录', sources)
  await key('End')
  assert.ok(
    await rows.last().evaluate((row) => {
      const box = row.getBoundingClientRect()
      return document.activeElement === row && box.bottom <= innerHeight && box.top >= 0
    })
  )
  await close()
  await win.evaluate((b) => b.webContents.setZoomFactor(1))
  await nav('我的收藏')
  await open('云端收藏', ['网易云', '酷狗', 'QQ 音乐'])
  assert.equal(await rows.last().locator('small[dir]').innerText(), '已登录')
  await shot('favorites')
  await close()
  await nav('推荐')
  await open('个性推荐', sources)
  await close()
  console.log('PASS narrow report, favorites with missing name, recommendation, source filtering')
  await w.evaluate(() =>
    window.light.send({
      type: 'settings',
      patch: { language: 'en', appearanceMode: 'light', followOS: false, reduce: true }
    })
  )
  await w.waitForSelector('main.light.reduce')
  await nav('History')
  await open('Cloud history', sources)
  await shot('history-light')
  assert.equal(
    await trigger.locator('.account-chevron').evaluate((el) => getComputedStyle(el).transitionDuration),
    '0s'
  )
  await close()
  await app.evaluate(() => {
    globalThis.chooserAccounts = globalThis.chooserAccounts.slice(0, 1)
  })
  await w.reload()
  await nav('History')
  await trigger.waitFor()
  assert.equal(await trigger.getAttribute('aria-haspopup'), null)
  await trigger.click()
  await w.locator('.account-content').waitFor()
  assert.equal(await menu.count(), 0)
  await app.evaluate(() => {
    globalThis.chooserAccounts = []
  })
  await w.reload()
  await nav('History')
  await w.locator('.hist-head').waitFor()
  assert.equal(await trigger.count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS English, light, reduced motion, single account and signed out, scale', scale)
} finally {
  await app?.close()
  profile.remove()
}
