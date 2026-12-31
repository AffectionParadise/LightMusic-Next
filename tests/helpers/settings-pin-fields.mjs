import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'

// 隐藏的测试窗口会跳过系统置顶。只对本组显式启动隔离的可见窗口，读取原生标志。
export async function pinFields(t) {
  const check = async value => {
    const win = await t.app.browserWindow(t.w)
    const actual = () => win.evaluate(w => w.isAlwaysOnTop())
    for (let i = 0; i < 40 && (await actual()) !== value; i++) await delay(50)
    assert.equal(await actual(), value)
    assert.equal((await t.prefs()).mainTop, value)
  }
  const box = () => t.row('mainTop').locator('input')
  if (process.platform === 'win32') {
    // 与托盘回归共用同一机制。切换语言触发图标刷新，随后只借托盘实例打开真实菜单。
    await t.app.evaluate(({ Tray }) => {
      const original = Tray.prototype.setToolTip
      Tray.prototype.setToolTip = function (tip) {
        globalThis.settingsTray = this
        Tray.prototype.setToolTip = original
        return original.call(this, tip)
      }
    })
    await t.open('general')
    await t.button('English', t.row('language')).click()
    await t.w.getByRole('navigation', { name: 'Settings categories' }).waitFor()
    await t.button('简体中文', t.row('language')).click()
    await t.w.getByRole('navigation', { name: '设置分类' }).waitFor()
  }
  await t.open('desktop')
  await t.hint('mainTop', /普通窗口/)
  await check(false)
  const original = await t.prefs()
  await box().check()
  await t.mark('mainTop', true)
  await check(true)
  if (process.platform === 'win32') {
    const opened = t.app.waitForEvent('window', { timeout: 7500 })
    await t.app.evaluate(() => globalThis.settingsTray.emit('right-click', {}))
    const menu = await opened
    menu.setDefaultTimeout(7500)
    await menu.waitForURL(/#tray$/)
    const pin = menu.locator('.tray-bottom button[aria-pressed]')
    await menu.getByRole('button', { name: '取消主窗口置顶' }).waitFor()
    for (const value of [false, true]) {
      await pin.click()
      await check(value)
      await t.w.waitForFunction(checked =>
        document.querySelector('[data-pref=mainTop] input')?.checked === checked, value)
      assert.equal(await pin.getAttribute('aria-pressed'), String(value))
    }
    await menu.keyboard.press('Escape')
    console.log('PASS tray and native pin in both directions')
  }
  const next = await t.prefs()
  for (const key of ['miniTop', 'deskTop', 'hideTaskbarIcon']) assert.equal(next[key], original[key], key)
  await t.close()
  await t.restart()
  await check(true)
  await t.open('desktop')
  await t.shown('mainTop', await box().isChecked())
  await box().uncheck()
  await check(false)
  await t.close()
}
