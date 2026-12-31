import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { checkStudioMaterials } from '../helpers/studio-materials.mjs'

const scale = Number(process.env.LIGHTMUSIC_TEST_SCALE || 1.25)
const folder = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/studio-layout-' + scale)
mkdirSync(folder, { recursive: true })
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-studio-layout-'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, lists: [], data: {},
  prefs: { language: 'zh', style: 'normal', autoCheckUpdates: false, onlineLyrics: false, reduce: true }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=' + scale], env
})
try {
  const w = await app.firstWindow()
  const win = await app.browserWindow(w)
  const errors = []
  w.on('pageerror', e => errors.push(e.message))
  w.setDefaultTimeout(12000)
  const studio = w.locator('.fx-workspace')
  const frame = w.frameLocator('.fx-parameters iframe[data-ready]')
  const list = frame.locator('.lm-inspector')
  const finder = studio.locator('.fx-finder input')
  const back = studio.locator('.fx-back')
  const top = studio.locator('.fx-return')
  const shot = async name => {
    const png = await win.evaluate(async b => (await b.webContents.capturePage()).toPNG().toString('base64'))
    writeFileSync(join(folder, name + '.png'), Buffer.from(png, 'base64'))
  }
  const settle = () => w.evaluate(async () => {
    await document.fonts.ready
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame)
  })
  // 直接调节页面倍数，额外覆盖超出应用缩放保护的小工作区。
  async function resize(zoom, width = 690, height = 490) {
    await win.evaluate((b, [x, y, z]) => {
      b.setContentSize(x, y)
      b.webContents.setZoomFactor(z)
    }, [width, height, zoom])
    await w.waitForFunction(d => Math.abs(devicePixelRatio - d) < 0.03, zoom * scale)
    await settle()
  }
  async function toolbar() {
    const issues = await studio.evaluate(root => {
      const bounds = root.getBoundingClientRect()
      const failed = []
      const body = root.closest('.body')
      if (body.scrollHeight > body.clientHeight + 1 || body.nextElementSibling?.matches('.list-return:has(button)'))
        failed.push('outer scroll')
      for (const el of root.querySelectorAll('.fx-toolbar button, .fx-actions button, .fx-finder :is(button, input), .fx-parameters iframe')) {
        if (!el.checkVisibility({ visibilityProperty: true }) || !el.offsetWidth) continue
        const r = el.getBoundingClientRect()
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        if (!el.contains(hit) || r.left < bounds.left - 1 || r.right > bounds.right + 1 ||
            r.top < bounds.top - 1 || r.bottom > bounds.bottom + 1 ||
            (el.matches('button') && el.scrollWidth > el.clientWidth + 1)) failed.push([el.className || el.tagName, r.x, r.y, r.width, r.height, hit?.className])
      }
      return failed
    })
    assert.deepEqual(issues, [])
    assert(await list.evaluate(el => el.clientHeight >= 60 && el.scrollWidth <= el.clientWidth + 1))
    const inset = await list.evaluate(el => el.clientLeft + el.clientWidth)
    const [button, pane] = await Promise.all([top.boundingBox(), list.boundingBox()])
    assert.ok(button && pane)
    const edges = [pane.x + inset - button.x - button.width, pane.y - button.y - button.height]
    assert.ok(Math.abs(button.width - 40) < 1 && Math.abs(button.height - 40) < 1 &&
      edges.every(value => Math.abs(value - 8) <= 1), JSON.stringify({ button, pane, edges }))
  }
  async function findControls() {
    await w.keyboard.press('Control+f')
    await studio.locator('.fx-finder input:focus').waitFor()
    await settle()
    await toolbar()
  }
  async function lastControl() {
    // 可见性检查不能排除折叠但仍挂载的子项。最后一项必须同时命中参数帧和父文档。
    const last = list.locator(':is(button, input:not([type=file]), select):enabled:visible:not([inert], [inert] *, [aria-hidden="true"] *)').last()
    await last.scrollIntoViewIfNeeded()
    await last.focus()
    await last.click({ trial: true })
    await studio.locator('.fx-return:enabled').waitFor()
    assert.equal(await frame.locator('.list-return button').count(), 0)
    await toolbar()
    await top.click()
    // 工具栏状态由滚动通知更新，焦点在参数帧内交接。一次点击后在同一时限内等两边就绪。
    await Promise.all([
      studio.locator('.fx-return:disabled').waitFor(),
      frame.locator('.lm-inspector[data-pointer-focus]:focus').waitFor()
    ])
    assert(await list.evaluate(el => el.scrollTop <= 1 && document.activeElement === el &&
      (matchMedia('(forced-colors: active)').matches || getComputedStyle(el).outlineStyle === 'none')))
  }

  await w.locator('main').waitFor()
  await w.getByRole('button', { name: '歌词选项', exact: true }).first().click()
  await w.getByRole('menuitem', { name: '歌词样式' }).click()
  const entry = id => w.locator('[data-edit="' + id + '"]')
  for (const id of ['normal', 'mod:visualizer-kinetic:kinetic', 'sonnet', 'tune']) {
    await resize(1, 1060, 720)
    if (id === 'sonnet')
      await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'en', theme: 'day' } }))
    await entry(id).click()
    await list.waitFor()
    const name = id.startsWith('mod:') ? 'kinetic' : id
    if (id === 'normal') await checkStudioMaterials({ w, frame, studio, settle, shot })
    await shot(name + '-workspace')
    for (const zoom of [1, 1.25, 1.5, 1.75, 2]) {
      await resize(zoom)
      const preview = studio.locator('.fx-play')
      await preview.scrollIntoViewIfNeeded()
      await preview.click({ trial: true })
      if (zoom === 2) await shot(name + '-preview')
      await findControls()
    }
    if (id === 'normal') {
      await finder.fill('Highlight feather')
      const row = frame.locator('.st-row:has([data-regular=feather])')
      await row.locator('.exact-readout').click()
      const editor = row.locator('.exact-editor input')
      await editor.click({ trial: true })
      await editor.press('Escape')
      await editor.waitFor({ state: 'detached' })
    }
    if (id === 'tune') {
      const field = list.locator('.lm-word-input input')
      await field.fill('ExtraordinarilyLongWord, 着色关键词, another long phrase')
      await list.locator('.lm-word-input .field-clear').click()
      assert.equal(await field.inputValue(), '')
    }
    if (id !== 'normal') {
      const hint = studio.locator('.fx-actions small')
      assert(await hint.evaluate(el => el.tabIndex === 0 && !!el.dataset.tip))
      await studio.locator('.fx-actions .pill').first().focus()
      await w.keyboard.press('Shift+Tab')
      await w.getByRole('tooltip').filter({ hasText: await hint.innerText() }).waitFor()
    }
    await lastControl()
    await shot(name + '-controls')
    await back.click()
    await entry(id).waitFor()
    assert(await entry(id).evaluate(el => document.activeElement === el))
    console.log('PASS', name, 'preview, finder, panel end, toolbar return and focus')
  }
  // 预设组和第三方长选项使用各自的实际内容测量，确认父卡片和滚动区都没有被撑宽。
  const variants = ['pendolo', 'mod:wenflash:wenflash', 'mod:lizi-700-zero-gravity:stage', 'mod:lizi-715-handwriting:stage']
  for (const id of variants) {
    await resize(1, 1060, 720)
    await entry(id).click()
    await list.waitFor()
    await resize(2)
    await findControls()
    if (id === 'pendolo') {
      const preset = list.getByRole('button', { name: 'Preset 3', exact: true }).last()
      await preset.click({ trial: true })
      await shot('presets')
    } else {
      const fields = list.locator('select:visible:not([inert] *)')
      await fields.first().waitFor()
      const clipped = await fields.evaluateAll(items => items.filter(el =>
        el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1
      ).map(el => el.selectedOptions[0]?.textContent))
      assert.deepEqual(clipped, [], id)
      const index = await fields.evaluateAll(items => items.findIndex(el => el.getBoundingClientRect().height > 36))
      assert(index >= 0, id)
      const field = fields.nth(index)
      await field.click()
      await list.locator('select:open').waitFor()
      // 菜单显示在内嵌帧的顶层，收起时的尺寸正常并不代表首尾选项能完整显示。
      for (const key of ['Home', 'End']) {
        await w.keyboard.press(key)
        await settle()
        const option = field.locator('option').nth(key === 'Home' ? 0 : -1)
        assert(await option.evaluate(el => {
          const r = el.getBoundingClientRect()
          return r.top >= -1 && r.bottom <= innerHeight + 1 &&
            el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        }), id + ' ' + key)
        if (id.includes('wenflash') && key === 'Home') await shot('long-menu')
        if (key === 'End') {
          const box = await option.boundingBox()
          await w.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
        }
      }
      await list.locator('select:open').waitFor({ state: 'hidden' })
      assert(await field.evaluate(el => el.selectedIndex === el.options.length - 1), id)
    }
    assert(await list.evaluate(el => el.scrollLeft === 0 && el.scrollWidth <= el.clientWidth + 1), id)
    await back.click()
    await entry(id).waitFor()
  }
  await resize(1, 1060, 720)
  await entry('sonnet').click()
  await list.waitFor()
  await resize(2)
  await w.emulateMedia({ forcedColors: 'active' })
  await findControls()
  await lastControl()
  await shot('contrast')
  await w.emulateMedia({ forcedColors: 'none' })
  // 仅拦截一次读取草稿的请求，复测出错后两个按钮的文字与命中区，以及保留草稿后的重试。
  await w.evaluate(() => {
    const post = MessagePort.prototype.postMessage
    MessagePort.prototype.postMessage = function (message, ...args) {
      if (message?.readProfile) {
        MessagePort.prototype.postMessage = post
        throw Error('模拟读取参数失败')
      }
      return post.call(this, message, ...args)
    }
  })
  const save = studio.locator('.fx-actions .pill').first()
  await save.click()
  const failed = studio.locator('.fx-actions[data-save=failed]')
  await failed.waitFor()
  await settle()
  const visible = await failed.locator('small, button').evaluateAll(items => items.map(el => {
    const r = el.getBoundingClientRect()
    return el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1 &&
      el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
  }))
  assert.deepEqual(visible, [true, true, true])
  await shot('retry')
  await save.click()
  await entry('sonnet').waitFor()
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}
