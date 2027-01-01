import assert from 'node:assert/strict'
import { checkPlayerTitlebar } from './player-titlebar.mjs'

// 检查可见标签，不能只看空输入的 scrollWidth。Chromium 裁剪占位文字时不会报告额外滚动空间。
function inputProblem(input) {
  const css = getComputedStyle(input)
  const font = getComputedStyle(input, '::placeholder')
  const ctx = document.createElement('canvas').getContext('2d')
  ctx.font = font.fontWeight + ' ' + font.fontSize + ' ' + font.fontFamily
  const room = input.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)
  const width = ctx.measureText(input.placeholder).width
  if (!input.placeholder || width > room + 1) return [input.placeholder, width, room].join(' ')
  const r = input.getBoundingClientRect()
  const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
  if (document.activeElement !== input || hit !== input) return 'unreachable ' + input.placeholder
  return ''
}

function collisions(header) {
  const buttons = [...header.querySelectorAll('button')].filter(b => b.offsetWidth && b.checkVisibility({
    visibilityProperty: true
  }))
  const issues = []
  for (const [index, button] of buttons.entries()) {
    const r = button.getBoundingClientRect()
    const name = button.getAttribute('aria-label') || button.className
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    if (r.left < -1 || r.right > innerWidth + 1 || !button.contains(hit)) issues.push(name)
    for (const other of buttons.slice(index + 1)) {
      const q = other.getBoundingClientRect()
      if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 &&
          Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 1)
        issues.push(name + ' overlaps ' + other.getAttribute('aria-label'))
    }
  }
  return issues
}

export async function checkToolbars({ app, w, nav, frame, label }) {
  const page = w.locator('.library > .content:visible')
  const header = w.locator('main > header')
  const visit = async index => {
    await nav.nth(index).click()
    await frame()
  }
  const fits = async row => {
    await frame()
    assert.ok(await row.evaluate(el => el.scrollWidth <= el.clientWidth + 1), label + ' ' + row)
  }
  const checkInput = async input => {
    await frame()
    const problem = await input.evaluate(inputProblem)
    assert.equal(problem, '', [label, input, problem].join(' '))
  }
  for (const [index, selector] of [
    [0, '.heading .filter'], [1, '.heading .filter'], [2, '.hist-search'],
    [3, '.queue-bar .filter'], [6, '.lookup-field']
  ]) {
    await visit(index)
    const field = page.locator(selector)
    const input = field.locator('input')
    await input.click()
    await checkInput(input)
    await input.fill('Light')
    await field.locator('.field-clear').click()
    assert.equal(await input.inputValue(), '')
    await checkInput(input)
    if (index === 2) {
      const tabs = page.locator('.hist-tabs')
      const select = async n => {
        const tab = tabs.locator('button:not(.page-tab-more)').nth(n)
        if (await tab.getAttribute('data-hidden')) {
          await tabs.locator('button.page-tab-more').click()
          const name = await tab.getAttribute('aria-label')
          await w.locator('.page-tab-menu:visible').getByRole('menuitem', { name }).click()
        } else await tab.click()
        await frame()
      }
      await select(1)
      const repeat = page.locator('.hist-row .hist-group').first()
      await repeat.waitFor()
      assert.ok(await repeat.evaluate(button => {
        const row = button.closest('.hist-row')
        const bounds = row.getBoundingClientRect()
        const toggle = button.getBoundingClientRect()
        const links = row.querySelectorAll('.hist-song button')
        return toggle.bottom <= bounds.bottom + 1 && toggle.top >= bounds.top - 1 &&
          links.length === 3 && [...links].every(link => link.offsetWidth >= 24)
      }), label + ' repeat count crowds the artist or album')
      await page.locator('.hist-grouping').click()
      await fits(page.locator('.hist-view-tools'))
      const filters = page.locator('.hist-filter-button')
      await filters.click()
      await page.locator('.hist-options').waitFor()
      await filters.click()
      await select(0)
    }
  }
  await visit(7)
  const heading = page.locator('.explore-heading')
  const toggle = heading.locator('.page-filter button[aria-expanded]')
  await toggle.click()
  await fits(heading)
  await checkInput(heading.locator('.page-filter input'))
  await w.keyboard.press('Escape')
  await frame()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.ok(await toggle.evaluate(el => el === document.activeElement))

  await visit(0)
  const saved = await w.evaluate(async () => {
    const { titlebarSide, nativeMacTrafficLights, immersiveCover, persistentBack, wallSuite } =
      (await window.light.initial()).prefs
    return { titlebarSide, nativeMacTrafficLights, immersiveCover, persistentBack, wallSuite }
  })
  const configure = patch => w.evaluate(patch => window.light.send({ type: 'settings', patch }), patch)
  try {
    await configure({ immersiveCover: true, persistentBack: true, nativeMacTrafficLights: false })
    await w.locator('.playback-bar .openSong').first().click()
    const swap = header.locator('.art-switch')
    await swap.waitFor()
    const spectrum = w.locator('.album .bars')
    await frame()
    assert.ok(await spectrum.evaluate(el => {
      const r = el.getBoundingClientRect()
      return r.top >= document.querySelector('main > header').getBoundingClientRect().bottom - 1 &&
        document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el
    }), label + ' spectrum under title bar')
    await spectrum.click()
    await w.locator('.spectrum-layout').waitFor()
    await w.keyboard.press('Escape')
    await w.locator('.spectrum-layout').waitFor({ state: 'hidden' })
    for (const titlebarSide of ['left', 'right']) {
      await configure({ titlebarSide })
      await w.locator('main > header[data-controls=' + titlebarSide + ']').waitFor()
      await checkPlayerTitlebar(app, w)
      for (let i = 0; i < 2; i++) {
        await frame()
        assert.deepEqual(await header.evaluate(collisions), [], label + ' ' + titlebarSide)
        const name = await swap.getAttribute('aria-label')
        assert.ok(name)
        if (i) await swap.press('Enter')
        else await swap.click()
        await frame()
        assert.notEqual(await swap.getAttribute('aria-label'), name)
      }
    }
    await header.locator('.collapse').click()
    await nav.first().waitFor()
    await configure({ wallSuite: 'bravais' })
    await w.locator('.cover-trigger').click()
    const wall = w.locator('.cover-browser[data-suite=bravais]')
    await wall.waitFor()
    await w.keyboard.press(process.platform === 'darwin' ? 'Meta+f' : 'Control+f')
    await checkInput(wall.locator('.wall-search input:focus'))
    const search = wall.locator('.wall-search input')
    // 密度、折叠和清空共用第二行。收起文字后仍须能点击，且搜索框不能被挤出视口。
    const count = wall.locator('.wall-collection small')
    const total = await count.textContent()
    await search.fill('Light')
    await wall.locator('.wall-search .field-clear').click()
    assert.equal(await search.inputValue(), '')
    await checkInput(search)
    assert.equal(await count.textContent(), total, label)
    await fits(wall.locator('.wall-scope'))
    const density = wall.locator('.wall-density select')
    assert.ok(await density.evaluate(el => {
      const r = el.getBoundingClientRect()
      const box = el.parentElement.getBoundingClientRect()
      return r.left >= box.left - 1 && r.right <= box.right + 1 &&
        document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === el
    }), label + ' density')
    const fold = wall.locator('.wall-fold')
    for (const state of ['1', '2', '0']) {
      assert.ok(await fold.getAttribute('aria-label'), label)
      await fold.click()
      await frame()
      assert.equal(await wall.getAttribute('data-fold'), state, label)
    }
    await header.locator('.collapse').click()
    await nav.first().waitFor()
  } finally {
    await configure(saved)
  }
  console.log('Checked title bar, search, timeline, page filters and cover search', label)
}
