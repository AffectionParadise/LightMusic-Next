import assert from 'node:assert/strict'
import { stableHintWindow } from './tooltip-displays.mjs'

async function testWindows(app, w) {
  const send = (type) => w.evaluate((type) => window.light.send({ type }), type)
  for (const [type, selector] of [
    ['mini', 'button[data-tip="展开主窗口"]'],
    ['desktop', 'button[data-tip="缩小字号"]'],
    ['island', '.island-action[data-action="toggle"]']
  ]) {
    const opened = app.waitForEvent('window', { timeout: 8500 })
    await send(type)
    const page = await opened
    page.setDefaultTimeout(6000)
    await page.locator('.control-hint').waitFor({ state: 'attached' })
    await stableHintWindow(page)
    await page.mouse.move(34, 25)
    if (type === 'island') {
      // The lyrics are a visible caption. Only the transport icons need a hint.
      const center = page.locator('.island-expand')
      await center.hover()
      assert.equal(await center.getAttribute('aria-label'), '展开音乐卡片')
      assert.equal(await center.getAttribute('data-tip'), null)
      await page.waitForTimeout(530)
      assert.equal(await page.locator('.control-hint:popover-open').count(), 0)
    }
    const target = page.locator(selector).first()
    await target.hover()
    const hint = page.locator('.control-hint:popover-open')
    await hint.filter({ hasText: await target.getAttribute('aria-label') }).waitFor()
    assert.equal(await page.locator('[title],svg title').count(), 0)
    assert.equal(await w.locator('.control-hint:popover-open').count(), 0)
    assert(
      await target.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const b = document.querySelector('.control-hint:popover-open').getBoundingClientRect()
        return (
          b.left >= 0 &&
          b.top >= 0 &&
          b.right <= innerWidth &&
          b.bottom <= innerHeight &&
          (b.bottom <= r.top || b.top >= r.bottom || b.left >= r.right || b.right <= r.left)
        )
      }),
      type + ' hint hit the control or window edge'
    )
    await page.mouse.move(1, 1)
    await send(type)
    await w.waitForTimeout(300)
    assert.equal(await w.locator('.control-hint:popover-open').count(), 0)
    console.log('PASS ' + type + ' isolated hints and viewport bounds')
  }
}

export async function testTooltipMotion(app, w) {
  const win = await app.browserWindow(w)
  const wait = (ms) => w.waitForTimeout(ms)
  const tip = w.locator('.control-hint:popover-open')
  const closed = () => tip.waitFor({ state: 'detached' })
  const visible = async (label) => {
    await tip.filter({ hasText: label }).waitFor()
    assert.equal(await tip.count(), 1)
  }
  const hover = async (key, label) => {
    const control = w.locator('#audit-' + key)
    await control.hover()
    await visible(label)
  }
  // Recreate the structures of cover actions, settings switches, responsive
  // buttons, nested metadata and virtualized rows, with a real Chromium pointer.
  await w.evaluate(() => {
    const area = document.createElement('div')
    area.id = 'hint-audit'
    area.style.cssText =
      'position:fixed;inset:0;z-index:9999;padding:110px 30px;background:#253043;-webkit-app-region:no-drag'
    area.innerHTML = `<div style="height:54px;display:flex;gap:10px">
    <span id="audit-role" role="button" tabindex="0" aria-label="Cover"><svg width="42" height="22"></svg></span>
    <button id="audit-switch" role="switch" aria-labelledby="audit-name"><svg width="42" height="22"></svg></button><span id="audit-name">Daylight</span>
    <button id="audit-clipped" aria-label="Filter"><svg width="32" height="24"></svg><span hidden>Filter</span></button>
    <button id="audit-count" aria-label="Selection actions">12<svg width="20" height="22"></svg></button>
    <span data-tip="Metadata"><button id="audit-inner" aria-label="Details"><svg width="40" height="24"></svg></button></span>
    <button id="audit-disabled" disabled data-tip="No file">N/A</button>
    </div><div style="display:flex;gap:2px" id="audit-rail"></div>
    <div id="audit-list" style="margin-top:25px;width:300px;height:96px;overflow:auto"></div>`
    for (let i = 0; i < 12; i++) {
      const button = document.createElement('button')
      button.style.cssText = 'height:40px;width:42px;flex:none'
      button.dataset.tip = 'Action ' + i
      button.id = 'audit-action-' + i
      button.innerHTML = '<svg width="18" height="18"><rect width="18" height="18"/></svg>'
      area.querySelector('#audit-rail').append(button)
      const row = document.createElement('button')
      row.style.cssText = 'display:block;height:46px;width:220px'
      row.dataset.tip = 'Track ' + i
      row.id = 'audit-row-' + i
      row.textContent = 'Item ' + i
      area.querySelector('#audit-list').append(row)
    }
    document.querySelector('main').append(area)
  })
  await hover('role', 'Cover')
  await hover('switch', 'Daylight')
  await hover('clipped', 'Filter')
  await hover('count', 'Selection actions')
  await hover('inner', 'Details')
  await hover('disabled', 'No file')
  await w.keyboard.press('Escape')
  await closed()
  console.log('PASS cover actions, switch names, collapsed labels, counts, nested and disabled buttons')

  await w.evaluate(() => {
    window.auditShown = []
    const hint = document.querySelector('.control-hint')
    window.auditChanges = new MutationObserver(() => {
      if (hint.matches(':popover-open')) window.auditShown.push(hint.textContent)
    })
    window.auditChanges.observe(hint, { childList: true, attributes: true, attributeFilter: ['hidden'] })
  })
  const controls = await w.locator('#audit-rail button').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect()
      return [r.x + r.width / 2, r.y + r.height / 2]
    })
  )
  for (let pass = 0; pass < 3; pass++) for (const [x, y] of controls) await w.mouse.move(x, y)
  await visible('Action 11')
  await wait(170)
  assert.deepEqual(
    await w.evaluate(() => {
      window.auditChanges.disconnect()
      return window.auditShown
    }),
    ['Action 11']
  )
  await hover('action-4', 'Action 4')
  await hover('action-3', 'Action 3')
  await w.locator('#audit-action-3').evaluate((el) => (el.style.opacity = '0'))
  await closed()
  await hover('action-6', 'Action 6')
  await w.locator('#audit-action-6').evaluate((el) => (el.style.transform = 'translateY(100px)'))
  await closed()
  await hover('action-2', 'Action 2')
  await w.evaluate(() => {
    const layer = document.createElement('div')
    layer.id = 'audit-block'
    layer.style = 'position:fixed;inset:0;z-index:10001'
    document.body.append(layer)
  })
  await closed()
  await w.locator('#audit-block').evaluate((el) => el.remove())
  console.log('PASS 36 rapid moves, adjacent handoff, opacity, translation and occlusion')

  await hover('row-0', 'Track 0')
  const list = w.locator('#audit-list')
  const scrolled = await list.evaluate(
    (el) =>
      new Promise((resolve) => {
        el.addEventListener(
          'scroll',
          () =>
            requestAnimationFrame(() => {
              const t = document.querySelector('.control-hint'),
                style = getComputedStyle(t)
              resolve(
                t.matches(':popover-open') ||
                  (style.visibility === 'visible' && +style.opacity > 0 && t.offsetWidth > 0)
              )
            }),
          { once: true }
        )
        el.scrollTop = 138
      })
  )
  assert.equal(scrolled, false, 'old tooltip painted on the first scroll frame')
  await wait(520)
  await closed()
  await w.mouse.move(10, 10)
  await hover('row-3', 'Track 3')
  await w.mouse.wheel(0, 92)
  await w.waitForFunction(() => document.querySelector('#audit-list').scrollTop > 138)
  await closed()
  await wait(530)
  assert.equal(await tip.count(), 0, 'stationary pointer selected a different row')
  await w.mouse.move(10, 10)
  await list.evaluate((el) => (el.scrollTop = 0))
  await w.locator('#audit-row-1').press('Tab')
  await visible('Track 2')
  assert.ok(await list.evaluate((el) => el.scrollTop > 0 && document.activeElement.id === 'audit-row-2'))
  await list.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await closed()
  console.log('PASS Tab scrolls the focused row into view without losing its hint')
  await hover('role', 'Cover')
  await list.evaluate((el) => (el.scrollTop = 0))
  await wait(190)
  assert.equal(await tip.textContent(), 'Cover', 'unrelated list cancelled the hint')
  console.log('PASS wheel, scroll frame, unrelated list and stationary pointer')

  await win.evaluate((b) => b.hide())
  await closed()
  await win.evaluate((b) => b.showInactive())
  await wait(545)
  assert.equal(await tip.count(), 0, 'stale hint on window restore')
  await hover('switch', 'Daylight')
  await w.evaluate(() => window.dispatchEvent(new Event('blur')))
  await closed()
  await w.locator('#audit-inner').hover()
  await w.evaluate(() => window.dispatchEvent(new Event('blur')))
  await wait(530)
  assert.equal(await tip.count(), 0, 'pending tooltip survived blur')
  await w.locator('#hint-audit').evaluate((el) => el.remove())
  console.log('PASS native hide and restore, blur before and after display')

  await testWindows(app, w)
  await win.evaluate((b) => b.setContentSize(1140, 774))
  const toolbar = w.locator('header button[data-tip="主菜单"]')
  const queue = w.locator('footer .queue-trigger')
  for (const percent of [50, 67, 75, 80, 90, 110, 125, 150, 100]) {
    await w.mouse.move(20, 110)
    await w.evaluate(
      (value) =>
        window.light.send({
          type: 'settings',
          patch: value === 100 ? { uiZoomEnabled: false } : { uiZoomEnabled: true, uiZoomStep: value }
        }),
      percent
    )
    await w.waitForFunction((z) => Math.abs(innerWidth - (1140 * 100) / z) < 4, percent)
    const actual = await win.evaluate((b) => b.webContents.getZoomFactor())
    assert.ok(Math.abs(actual - percent / 100) < 0.001, 'unexpected zoom ' + actual)
    for (const [item, label] of [
      [toolbar, '主菜单'],
      [queue, '播放队列']
    ]) {
      await item.hover()
      await visible(label)
      await wait(165)
      const bounds = await item.evaluate((el) => {
        const rect = el.getBoundingClientRect()
        const t = document.querySelector('.control-hint:popover-open')
        if (!t) return 'dismissed'
        const box = t.getBoundingClientRect()
        if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight)
          return 'outside'
        if (
          box.top < rect.bottom &&
          box.bottom > rect.top &&
          box.left < rect.right &&
          box.right > rect.left
        )
          return 'overlap'
        // The decorative arrow intentionally extends beyond the bubble.
        // Check the actual contents instead of the pseudo-element's scroll box.
        const range = document.createRange()
        range.selectNodeContents(t)
        const text = range.getBoundingClientRect()
        if (
          text.left < box.left ||
          text.right > box.right ||
          text.top < box.top ||
          text.bottom > box.bottom
        )
          return 'clipped'
        if (getComputedStyle(t, '::before').content === 'none') return 'missing arrow'
        return 'ok'
      })
      assert.equal(bounds, 'ok', percent + '% ' + label + ' ' + bounds)
    }
    console.log('PASS zoom ' + percent + '% toolbar and player')
  }
  await w.keyboard.press('Escape')
  await closed()
}
