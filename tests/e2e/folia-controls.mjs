import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import catalog from '../../src/shared/catalog.json' with { type: 'json' }

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folia-controls-'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, lists: [], data: {}, prefs: { autoCheckUpdates: false, hotSearch: false, onlineLyrics: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })

// 模组可在自己的影子树内放按钮。命中检查须在同一棵树中进行，否则读到的是宿主容器。
async function checkHover(item, expected = 'pointer') {
  await item.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await item.hover()
  const hit = await item.evaluate(el => {
    const r = el.getBoundingClientRect()
    const target = el.getRootNode().elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    return [el.matches(':hover'), el.contains(target), target && getComputedStyle(target).cursor]
  })
  assert.deepEqual(hit, [true, true, expected], item.toString())
}

async function checkSwitch(page, item) {
  await checkHover(item)
  const checked = await item.isChecked()
  // 设置页要等主进程回传偏好，参数页则同步更新草稿。等待同一个控件，避免重挂载掩盖失焦。
  const input = await item.elementHandle()
  const frame = await input.ownerFrame()
  const changed = value => frame.waitForFunction(({ el, value }) => el.isConnected && el.checked === value,
    { el: input, value }, { timeout: 2500 })
  const hover = await item.evaluate(el => {
    const css = getComputedStyle(el)
    return [el.offsetWidth, el.offsetHeight, css.outlineStyle, css.outlineColor]
  })
  assert.equal(hover[2], 'solid')
  await page.mouse.down()
  try {
    await page.waitForTimeout(160)
    assert.ok(await item.evaluate(el =>
      el.matches(':active') && Number(getComputedStyle(el, '::after').scale) < 1))
  } finally {
    await page.mouse.up()
  }
  await changed(!checked)
  assert.ok(await item.evaluate(el => el.matches(':focus:not(:focus-visible)')))
  // 指针留在原位，键盘接管时焦点轮廓必须能盖过悬停描边。不得重新聚焦来掩盖焦点丢失。
  await page.keyboard.press('Space')
  await changed(checked)
  assert.ok(await item.evaluate((el, edge) => el.matches(':focus-visible') &&
    getComputedStyle(el).outlineStyle === 'solid' && getComputedStyle(el).outlineColor !== edge, hover[3]))
  return hover.slice(0, 3)
}

// 逐个打开参数页，覆盖当前可见的行、关联标签和原生禁用状态。精确读数点击后进入编辑。
function checkControls(elements) {
  const counts = {}
  const failures = []
  for (const el of elements) {
    if (!el.checkVisibility() || el.closest('[inert]')) continue
    if (el.localName === 'label' && !el.control?.matches('button,input[type=checkbox],input[type=radio]')) continue
    const disabled = (el.control || el).matches(':disabled,[aria-disabled=true]')
    const kind = el.matches('.exact-readout') ? 'number' : el.getAttribute('role') ||
      (el.localName === 'input' ? el.type : el.localName)
    const expected = disabled ? 'default' :
      ['text', 'search', 'url', 'textarea', 'number'].includes(kind) ? 'text' : 'pointer'
    const key = disabled ? 'disabled' : kind
    counts[key] = (counts[key] ?? 0) + 1
    const nodes = el.matches('button,label') ? [el, ...el.querySelectorAll('span,svg,i,strong,div,small,canvas,path')] : [el]
    for (const n of nodes) {
      if (!n.checkVisibility() || (n !== el && getComputedStyle(n).pointerEvents === 'none')) continue
      const cursor = getComputedStyle(n).cursor
      if (cursor !== expected) failures.push({ kind, expected, cursor, node: n.localName, name: el.ariaLabel })
    }
  }
  return { counts, failures }
}

try {
  const page = await app.firstWindow()
  await page.locator('main').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '设置', exact: true }).first().click()
  const settings = page.locator('.pref-page label').filter({ hasText: '紧凑列表' }).locator('input')
  const reference = await checkSwitch(page, settings)
  await checkHover(page.locator('[data-pref="windowSize"] select'))
  await page.keyboard.press('Escape')
  await settings.waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: '歌词选项', exact: true }).first().click()
  await page.getByRole('menuitem', { name: '歌词样式' }).click()
  const modes = process.argv.length > 2 ? process.argv.slice(2) : catalog.styles.map(s => s.id)
  const totals = {}
  const failures = []
  for (const mode of modes) {
    const edit = page.locator('[data-edit="' + mode + '"]')
    await edit.click()
    const editor = page.locator('.fx-parameters iframe[data-ready]')
    await editor.waitFor()
    const host = await (await editor.elementHandle()).contentFrame()
    await host.locator('.lm-inspector').waitFor()
    const controls = host.locator('button,select,input,textarea,summary,[role=button],[role=switch],[role=radio],label')
    const result = await controls.evaluateAll(checkControls)
    if (result.failures.length || !Object.keys(result.counts).length) failures.push({ mode, ...result })
    for (const [key, count] of Object.entries(result.counts)) totals[key] = (totals[key] ?? 0) + count
    console.log(mode, JSON.stringify(result.counts))
    const check = selector => checkHover(host.locator(selector).first())
    if (['normal', 'miro', 'mod:lizi-514-heavy-type:stage', 'mod:moonfall:moonfall'].includes(mode)) {
      const toggle = host.locator('input[role=switch]:enabled').first()
      await page.waitForTimeout(350)
      assert.deepEqual(await checkSwitch(page, toggle), reference)
    }
    if (mode === 'normal') {
      await checkHover(host.locator('input[role=switch]:disabled').first(), 'default')
      await checkHover(host.locator('.segments button:disabled').first(), 'default')
    }
    if (mode === 'tune') {
      await check('.segments button:enabled')
      await check('button[role=radio]')
      await check('.field-clear')
      await checkHover(host.locator('.lm-word-input input').first(), 'text')
    }
    if (mode === 'miro') {
      await check('input[type=range]')
      await checkHover(host.locator('.exact-readout').first(), 'text')
    }
    if (mode === 'nebbia' || mode === 'mod:moonfall:moonfall') await check('select:enabled')
    if (mode === 'mod:visualizer-kinetic:kinetic') await check('button:has-text("文字PV 操作台")')
    if (mode === 'mod:lizi-514-heavy-type:stage') {
      await check('.color-trigger')
      const toggle = host.getByRole('switch', { name: '透明背景', exact: true })
      assert.equal(await toggle.isChecked(), true)
      const label = toggle.locator('..')
      await label.click({ position: { x: 15, y: 14 } })
      assert.equal(await toggle.isChecked(), false)
      await page.getByRole('button', { name: '仅保存', exact: true }).click()
      await edit.click()
      const reopened = page.frameLocator('.fx-parameters iframe[data-ready]')
      assert.equal(await reopened.getByRole('switch', { name: '透明背景', exact: true }).isChecked(), false)
    }
    await page.locator('.fx-back').click()
    await edit.waitFor()
  }
  assert.deepEqual(failures, [])
  console.log('参数面板通过', modes.length, JSON.stringify(totals))
} finally {
  await app.close()
}
