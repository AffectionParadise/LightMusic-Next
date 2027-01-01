import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-settings-links-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6500)
  await w.waitForSelector('main')
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  const set = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const button = (name) => w.getByRole('button', { name, exact: true }).first()
  const category = (id) => w.locator('.pref-side [data-page="' + id + '"]').click()
  const anchor = (name) => w.locator('.pref-anchors').getByRole('button', { name, exact: true })
  const close = async () => {
    await w.keyboard.press('Escape')
    await w.locator('.pref-grid').waitFor({ state: 'detached' })
  }
  const palette = w.locator('dialog.command-palette')
  const commands = async () => {
    await w.keyboard.press('Control+k')
    await palette.waitFor()
  }
  const run = async (text, id) => {
    await commands()
    await palette.getByRole('combobox').fill(text)
    await palette.locator('[data-command="' + id + '"]').click()
    await palette.waitFor({ state: 'detached' })
  }
  const afterLayout = () =>
    w.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const check = async (name) => {
    await anchor(name).waitFor()
    await afterLayout()
    const position = await w.locator('.pref-page').evaluate((page, name) => {
      const card = [...page.children].find((el) => el.getAttribute('aria-label') === name)
      return card.getBoundingClientRect().top - page.getBoundingClientRect().top
    }, name)
    assert.ok(Math.abs(position) <= 7, name + ' offset ' + position)
    assert.equal(await anchor(name).getAttribute('aria-current'), 'location')
  }
  const fromHistory = async (en) => {
    await button(en ? 'Manage history' : '管理历史').click()
    await w.getByRole('menuitem', { name: en ? 'History and privacy settings' : '历史与隐私设置' }).click()
    await check(en ? 'Playback history and privacy' : '播放历史与隐私')
  }

  await set({ language: 'zh', reduce: true, rememberSettings: true, followOS: false })
  await button('播放历史').click()
  await button('设置').click()
  await category('local')
  await anchor('列表排序').click()
  await check('列表排序')
  await close()
  await button('设置').click()
  await check('列表排序')
  await close()
  await fromHistory(false)
  const page = w.locator('.pref-page')
  async function checkNavigationRows() {
    await afterLayout()
    const rows = await page.locator('.pref-card > .navigation-row').evaluateAll((buttons) =>
      buttons.map((el) => {
        const box = el.getBoundingClientRect()
        const card = el.closest('.pref-card').getBoundingClientRect()
        const icon = el.querySelector('.control-icon').getBoundingClientRect()
        const label = el.querySelector('span').getBoundingClientRect()
        const arrow = el.querySelector(':scope > svg').getBoundingClientRect()
        const centered = [icon, label, arrow].every(
          (r) => Math.abs(r.top + r.height / 2 - box.top - box.height / 2) < 1
        )
        const gap = label.left - icon.right
        return {
          text: el.innerText,
          inset: Math.min(box.left - card.left, card.right - box.right),
          aligned: centered && gap >= 6 && gap <= 12 && box.right - arrow.right <= 12,
          fits: box.height >= 44 && label.right < arrow.left && el.scrollWidth <= el.clientWidth + 1
        }
      })
    )
    assert.ok(rows.length)
    assert.deepEqual(rows.filter((row) => !row.aligned || !row.fits || row.inset < 2), [])
  }
  async function checkTarget(pref) {
    const input = page.locator('[data-pref="' + pref + '"] input').first()
    await input.waitFor()
    await afterLayout()
    assert.ok(await input.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const view = el.closest('.pref-page').getBoundingClientRect()
      return document.activeElement === el && box.top >= view.top && box.bottom <= view.bottom &&
        document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) === el
    }), pref + ' 跳转后控件应聚焦且未被遮挡')
  }
  const first = page.locator('.pref-card').first()
  // 迟到的目录报告可能在目标分区上方增加行。
  await first.evaluate((el) => {
    el.style.paddingBottom = '120px'
  })
  await check('播放历史与隐私')
  await page.hover()
  await w.mouse.wheel(0, -600)
  await w.waitForFunction(() => document.querySelector('.pref-anchors [aria-current]')?.textContent !== '播放历史与隐私')
  await first.evaluate((el) => {
    el.style.paddingBottom = '200px'
  })
  await afterLayout()
  assert.notEqual(await anchor('播放历史与隐私').getAttribute('aria-current'), 'location')
  await close()
  assert.ok(await button('管理历史').evaluate((el) => el === document.activeElement))
  await button('设置').click()
  await anchor('列表排序').click()
  await check('列表排序')
  const find = w.locator('.pref-search input')
  await find.fill('目录与扫描')
  await find.press('Enter')
  await check('目录与扫描')
  await close()
  console.log('PASS settings memory, history link and search for the first section')

  await set({ historyReports: false, annualTabEnabled: true })
  await button('听歌报告').click()
  await w.locator('.annual-copy').getByRole('button', { name: '打开设置' }).click()
  await check('播放历史与隐私')
  await close()
  await run('歌词匹配设置', 'lyricMatch')
  await check('歌词来源')
  await category('lyrics')
  await checkNavigationRows()
  await button('本地曲库 · 歌词来源').click()
  await check('歌词来源')
  assert.ok(await w.locator('[data-pref=onlineLyrics] input').evaluate((el) => el === document.activeElement))
  await category('engine')
  await anchor('解码与日志').click()
  await check('解码与日志')
  await close()
  await run('查看音频信号链路', 'signalPath')
  await check('运行状态')
  await close()
  await commands()
  await palette.getByRole('button', { name: '自定义快捷键' }).click()
  await check('按键绑定')
  await category('playback')
  await checkNavigationRows()
  await page.locator('.playback-jump').click()
  await check('换源与重试')
  await checkTarget('skipFailed')
  for (const [tab, label, group, key] of [
    ['音源', '记住各分类上次音源', '搜索来源', 'rememberSources'],
    ['本地曲库', '记住列表排序', '列表排序', 'rememberSort']
  ]) {
    await category('general')
    await button(tab + ' · ' + label).click()
    await check(group)
    assert.ok(await page.locator('[data-pref="' + key + '"] input').evaluate((el) => el === document.activeElement))
    await find.fill(label)
    assert.deepEqual(await w.locator('.pref-results strong').allTextContents(), [label])
    await find.press('Enter')
    await page.waitFor()
    assert.ok(await page.locator('[data-pref="' + key + '"]').evaluate((el) => el.contains(document.activeElement)))
  }
  await category('general')
  await checkNavigationRows()
  await button('更新通道 · 稳定版').click()
  const channel = page.locator('[data-pref=updateChannel]')
  assert.ok(await channel.evaluate((el) => el.contains(document.activeElement)))
  await find.fill('更新通道')
  assert.deepEqual(await w.locator('.pref-results strong').allTextContents(), ['更新通道'])
  await find.press('Enter')
  assert.ok(await channel.evaluate((el) => el.contains(document.activeElement)))
  await close()
  console.log('PASS report, lyrics, signal path, shortcuts, recovery and browsing memory links')

  const win = await app.browserWindow(w)
  await win.evaluate((win) => win.setContentSize(690, 490))
  await set({ language: 'en', reduce: false, appearanceMode: 'light', rememberSettings: false })
  await button('History').click()
  await fromHistory(true)
  await close()
  assert.ok(await button('Manage history').evaluate((el) => el === document.activeElement))
  await button('Settings').click()
  await w.locator('.pref-page[data-page=appearance]').waitFor()
  await category('desktop')
  await checkNavigationRows()
  const desktop = button('Desktop lyrics style & position')
  await desktop.scrollIntoViewIfNeeded()
  await desktop.press('Enter')
  await checkTarget('desktop')
  assert.equal(await page.locator('[data-pref=desktop] input').isChecked(), false)
  await category('playback')
  await checkNavigationRows()
  await page.locator('.playback-jump').click()
  await checkTarget('skipFailed')
  // 卡片内边距在窄屏断点缩小，分数缩放时检查实际边界和多行标题。
  await win.evaluate((win) => win.webContents.setZoomFactor(1.5))
  await w.waitForFunction(() => innerWidth <= 560)
  const sidebar = w.locator('.pref-side nav')
  const back = w.locator('.pref-side .back-to-top')
  await sidebar.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await back.waitFor()
  await afterLayout()
  const listBox = await sidebar.boundingBox()
  const backBox = await back.boundingBox()
  assert.ok(backBox.y >= listBox.y + listBox.height, '回顶按钮不应遮住设置分类')
  await back.click()
  await w.waitForFunction(() => document.querySelector('.pref-side nav').scrollTop === 0)
  await back.waitFor({ state: 'hidden' })
  assert.deepEqual(await sidebar.boundingBox(), listBox)
  await category('general')
  await checkNavigationRows()
  await category('desktop')
  await checkNavigationRows()
  await desktop.press('Enter')
  await checkTarget('desktop')
  assert.equal(await page.locator('[data-pref=desktop] input').isChecked(), false)
  await win.dispose()
  await close()
  assert.deepEqual(errors, [])
  console.log('PASS narrow English layout, animations and disabled settings memory')
} finally {
  await app.close()
}
