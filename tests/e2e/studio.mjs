import '../helpers/test-output.mjs'
import stageCatalog from '../../src/shared/catalog.json' with { type: 'json' }
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempDisposableSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { needsWebGL2 } from '../../src/folia/graphics.ts'
import { checkControls } from '../helpers/browser-ui.mjs'
import { launchDebugApplication } from '../helpers/debug-transport.mjs'
import { monitor } from '../helpers/folia-gpu.mjs'
import { checkHoverContrast } from './hover-contrast.mjs'
import { cardMaterials, scenePicture } from '../../src/shared/appearance.ts'
// 这些舞台直接布局歌词字形，仅有背景、元数据面板或隐藏读屏副本不能通过预览检查。
const domLyrics = new Map([
  ['mod:lizi-305-cobalt-grid:stage', '#lnCur .ch'],
  ['mod:lizi-672-bobo-pop:stage', '#beatRig .ch'],
  ['mod:lizi-681-kinetic-type:stage', '#shot-layer .kinetic-text'],
  ['mod:lizi-685-swiss-collage:stage', '#pv-grid .pv-hero-word'],
  ['mod:lizi-690-dada-collage:stage', '#stage .clip .word']
])
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-studio-'))
process.once('exit', () => profile.remove())
const shots = resolve('.scratch/runs/controls')
mkdirSync(shots, { recursive: true })
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({ version: 1, lists: [], data: {}, prefs: { autoCheckUpdates: false } })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: process.env.LIGHTMUSIC_TEST_WINDOWS || 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const args = [resolve('.'), '--mute-audio']
// 托管 macOS 桌面可能缺少 Metal 适配器。只在隔离检查器测试中请求软件 GL，不能改动发行版。
const noWebGL = process.argv.includes('--no-webgl')
if (noWebGL) args.push('--disable-gpu', '--disable-software-rasterizer')
else if (env.LIGHTMUSIC_UI_DESKTOP === 'mac') args.push('--use-gl=angle', '--use-angle=swiftshader')
const app = await launchDebugApplication(() => electron.launch({ args, env, timeout: 45000 }))
const w = await app.firstWindow()
w.setDefaultTimeout(process.env.LIGHTMUSIC_UI_DESKTOP ? 30000 : 12000)
const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
const state = () => w.evaluate(() => window.light.initial())
const snap = (name) => w.screenshot({ path: join(shots, name + '.png') })
// 只检查当前舞台中已画出且真正可见的场景。画布尺寸正常时，父级仍可能因为上下文丢失而完全透明。
async function checkSandglint(canvas) {
  const host = await canvas.ownerFrame()
  await host.waitForFunction(el => {
    const layer = el.parentElement
    return el.isConnected && layer.matches('.is-on.is-ready.is-painted') &&
      getComputedStyle(layer).opacity === '1' && el.checkVisibility({ visibilityProperty: true })
  }, canvas, { polling: 50 })
}

async function restoreSandglint(canvas, value) {
  const editor = await value.elementHandle()
  const host = await canvas.ownerFrame()
  const before = await canvas.evaluate(el => {
    const ext = el.getContext('webgl2').getExtension('WEBGL_lose_context')
    const lost = window.__foliaDraws.lost
    el.addEventListener('webglcontextlost', () => {
      // 先让应用的丢失事件完成，下一轮事件才允许恢复。
      setTimeout(() => ext.restoreContext(), 50)
    }, { once: true })
    ext.loseContext()
    return lost
  })
  await host.waitForFunction(count => window.__foliaDraws.lost > count, before, { polling: 50 })
  await checkSandglint(canvas)
  assert.ok(await editor.evaluate(el => el.isConnected && el === document.activeElement))
  console.log('PASS Sandglint context restore and editor focus')
}

async function checkLayout(id, controls) {
  const dialog = w.locator('.style-adjust .dialog')
  assert.equal(await dialog.locator('h2').count(), 1, id)
  assert.ok(await dialog.locator('.fx-toolbar h2').innerText(), id)
  assert.ok(
    await dialog.evaluate((el) =>
      [...el.querySelectorAll('.fx-toolbar, .fx-actions, .fx-workspace')].every(
        (row) => row.scrollWidth <= row.clientWidth + 1 && row.scrollHeight <= row.clientHeight + 1
      )
    ),
    id + ' actions must fit'
  )
  assert.ok(
    await controls.locator('.lm-inspector').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    id + ' controls must fit without horizontal scrolling'
  )
}
w.on('console', (m) => {
  if (m.type() === 'error') console.log('console', m.text().slice(0, 210))
})
w.on('pageerror', (e) => console.log('page', e.message.slice(0, 150)))
try {
  await w.waitForSelector('main')
  await w.context().addInitScript(monitor)
  await w.waitForTimeout(650)
  await w.keyboard.press('Escape')
  await click('设置')
  await w.locator('.pref-grid nav button').nth(1).click()
  await w.locator('[data-pref=foliaProfiles]').waitFor()
  assert.equal(await w.locator('.pref-page [data-pref^=tune]').count(), 0)
  assert.match(await w.locator('.folia-panel-guide').innerText(), /单独设置/)
  await w.locator('.folia-panel-guide').scrollIntoViewIfNeeded()
  await snap('folia-settings')
  const checkFinishes = async () => {
    for (const cardMaterial of cardMaterials) {
      await w.evaluate(cardMaterial => window.light.send({ type: 'settings', patch: { cardMaterial } }), cardMaterial)
      await w.locator('main[data-card-material="' + cardMaterial + '"]').waitFor()
      await checkHoverContrast(w.locator('.style-tune-current'))
    }
    await w.evaluate(() => window.light.send({ type: 'settings', patch: { cardMaterial: 'classic' } }))
  }
  await checkFinishes()
  const surface = '.settings .dialog > .ambient[data-art]'
  const before = await w.locator(surface).getAttribute('data-art')
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { theme: 'day' } }))
  await w.locator('main:not(.dark)').waitFor()
  // 调色板先切换，设置画布随后才开始混合新图。
  await w.waitForFunction(({ surface, before }) => {
    const art = document.querySelector(surface)?.dataset.art
    return art && art !== before
  }, { surface, before })
  await w.waitForTimeout(scenePicture(await state(), 'dialog').fade)
  await checkFinishes()
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { theme: 'default' } }))
  await w.locator('main.dark').waitFor()
  await w.keyboard.press('Escape')
  await click('歌词选项')
  assert.ok((await w.locator('[role=menuitemcheckbox] .menu-switch').count()) > 0)
  await w.getByRole('menuitem', { name: '歌词样式' }).click()
  await w.waitForSelector('[data-edit]')
  assert.deepEqual((await w.locator('[data-edit]').evaluateAll(nodes => nodes.map(n => n.dataset.edit))).sort(),
    stageCatalog.styles.map(s => s.id).sort())
  const regular = w.locator('[data-edit="normal"]')
  await regular.click()
  const regularPanel = w.frameLocator('.fx-parameters iframe[data-ready]')
  await regularPanel.locator('[data-regular="fontSize"]').waitFor()
  await regularPanel.locator('.lm-inspector[data-card-material="classic"]').waitFor()
  assert.equal(await regularPanel.locator('.lm-common [data-regular]').count(), 5)
  assert.equal(await regularPanel.locator('[data-settings-fold]').count(), 6)
  await w.locator('.fx-screen .words .line').first().waitFor()
  assert.equal(await w.locator('.fx-screen iframe').count(), 0)
  await checkLayout('normal', regularPanel)
  await click('返回歌词样式')
  await w.locator('[data-edit="normal"]:focus').waitFor()
  const webGL = await w.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!gl
  })
  if (noWebGL) assert.equal(webGL, false)
  if (env.LIGHTMUSIC_UI_DESKTOP || noWebGL) console.log('BACKEND WebGL2', webGL)
  const ids = process.argv.includes('--all')
    ? await w.locator('[data-edit]:not([data-edit="normal"])').evaluateAll((elements) => elements.map((e) => e.dataset.edit))
    : ['monet', 'sonnet', 'tune', 'mod:lizi-001-particles:stage', 'mod:huajian:stage',
        'mod:lizi-008-snow:stage', 'mod:signal-channel:signal-channel', 'mod:sandglint:sandglint']
  for (const id of ids) {
    if (process.env.LIGHTMUSIC_UI_DESKTOP || process.argv.includes('--all')) console.log('Inspector', id)
    const entry = w.locator('[data-edit="' + id + '"]')
    await entry.scrollIntoViewIfNeeded()
    const position = () => w.locator('.style .dialog > .body').evaluate((el) => el.scrollTop)
    const y = await position()
    const checkOrigin = async () => {
      assert.ok(await entry.evaluate((el) => document.activeElement === el), id + ' focus')
      assert.ok(Math.abs((await position()) - y) <= 1, id + ' scroll')
    }
    await entry.click()
    const frame = w.frameLocator('.fx-parameters iframe')
    const readouts = frame.locator('.exact-readout')
    const particles = id === 'mod:lizi-001-particles:stage'
    const inspectorReady = async () => {
      await w.locator('.fx-parameters iframe[data-ready]').waitFor()
      await frame.locator('.lm-inspector').waitFor()
    }
    await inspectorReady()
    // 舞台冷启动时单独验证编辑器，与后续渲染表面的指针和持久化检查分开。
    let earlyEditor
    if (particles) {
      await readouts.nth(2).press('Enter')
      earlyEditor = await frame.locator('.exact-editor input').elementHandle()
    }
    const particlePreview = async () => {
      // 切换样式期间旧预览可能仍在退场。通过当前舞台的实际内容取得子帧，跳过临时空文档。
      const screen = w.frameLocator('.fx-screen iframe[data-stage-state=ready][data-stage-mode="' + id + '"]')
      const stage = screen.frameLocator('#stage[data-mode="' + id + '"] iframe[data-folia-clock]:not([inert] *)')
      const glyph = domLyrics.get(id)
      const snow = id === 'mod:lizi-008-snow:stage'
      const checkCanvas = !glyph && (snow || webGL || !env.LIGHTMUSIC_UI_DESKTOP)
      const canvasSelector = snow ? 'canvas#c' : 'canvas'
      const content = glyph
        ? stage.locator(glyph + ':visible').filter({ hasText: /\S/ })
        : stage.locator(checkCanvas ? canvasSelector : 'body:has(*)')
      const element = await content.first().elementHandle()
      const child = await element.ownerFrame().finally(() => element.dispose())
      assert.equal(child?.url(), 'about:srcdoc', id + ' preview document')
      await child.waitForLoadState('load')
      if (checkCanvas) {
        // 初始化时画布可能被重建。只在已确认的子文档中重取当前节点，暂停时也按原时限检查。
        const ready = await child.waitForFunction(selector => {
          const canvas = document.querySelector(selector)
          return canvas?.isConnected && canvas.width > 0 && canvas.height > 0
        }, canvasSelector, { polling: 50 })
        await ready.dispose()
      }
      return child
    }
    let preview, sandglint
    if (!webGL && needsWebGL2.has(id)) {
      await w.frameLocator('.fx-screen iframe').locator('#stage[data-mode=partita]').waitFor()
      await w.locator('.fx-sample').getByText('WebGL2 不可用，暂用「云阶」').waitFor()
    } else if (id === 'mod:lizi-imessage-504:delivered') {
      // Delivered 直接将图片挂在舞台的影子根节点下。
      await w
        .frameLocator('.fx-screen iframe')
        .locator('.lizi504-root canvas.grain')
        .waitFor({ state: 'attached' })
    } else if (id.startsWith('mod:lizi-')) {
      // 新检查器就绪后 Chromium 才可能移除上一效果的 srcdoc。只有当前预览能通过检查。
      preview = await particlePreview()
      if (earlyEditor) {
        assert.ok(await earlyEditor.evaluate(el => el.isConnected && el === document.activeElement),
          'particle preview must preserve the original keyboard editor')
        await earlyEditor.press('Escape')
        await frame.locator('.exact-editor input').waitFor({ state: 'detached' })
      }
    } else {
      const ready = w.locator('.fx-screen iframe[data-stage-state=ready][data-stage-mode="' + id + '"]')
      const host = await (await ready.elementHandle()).contentFrame()
      await host.locator('#stage[data-mode="' + id + '"]').waitFor({ state: 'attached' })
      // 驱动仍在编译时可能显示占位图，切至下一检查器前先核对实际预览。
      if (webGL && [
        'nebbia', 'mod:cocteau-dreams:lyric', 'mod:signal-channel:signal-channel'
      ].includes(id)) await host.waitForFunction(() => window.__foliaDraws?.gl2 > 0, undefined, { polling: 50 })
      if (webGL && id === 'mod:signal-channel:signal-channel') {
        // 绘制计数包含其他图层和编译准备。确认本次失真频道已交付可见画布，不能把退场层当成首帧。
        await host.waitForFunction(mode => {
          const canvas = document.querySelector(
            '#stage[data-mode="' + mode + '"] [data-signal-state=ready] canvas:not([inert] *)'
          )
          return canvas?.width && canvas.height && canvas.clientWidth && canvas.clientHeight &&
            canvas.checkVisibility({ visibilityProperty: true, opacityProperty: true })
        }, id, { polling: 50 })
      }
      if (webGL && id === 'mod:sandglint:sandglint') {
        // 该舞台同时挂载两张画布。驱动编译期间有可见占位画布，须等真实场景绘制后再操作。
        sandglint = await host.locator('#stage .sg-folia-root .is-painted canvas').elementHandle()
        await checkSandglint(sandglint)
      }
    }
    await checkLayout(id, frame)
    await checkControls(frame, id + ' inspector')
    await checkControls(w.frameLocator('.fx-screen iframe'), id + ' preview')
    if (preview) await checkControls(preview, id + ' embedded stage')
    const value = frame.locator('.exact-editor input')
    assert.equal(await value.count(), 0)
    const sliders = frame.locator('input[type=range]')
    assert.equal(await readouts.count(), await sliders.count(), id + ' should have one value per slider')
    assert.equal(await readouts.first().textContent(), '100%')
    if (['fume', 'claddagh', 'machi'].includes(id)) {
      const control = id === 'machi' ? readouts.filter({ hasText: /^f\// }).first() : readouts.nth(2)
      const text = await control.textContent()
      if (await control.isEnabled()) {
        await control.click()
        assert.equal(Number(await value.inputValue()), parseFloat(text.replace('f/', '')), id)
        await value.press('Escape')
      }
    }
    assert.ok(await w.locator('.fx-screen').evaluate((el) => el.inert))
    if (id === 'sonnet') {
      const opacity = sliders.first()
      const old = await opacity.inputValue()
      await opacity.press('PageDown')
      assert.equal(+await opacity.inputValue(), +old - 10 * Number(await opacity.getAttribute('step')))
      await opacity.press('End')
      const rect = await opacity.boundingBox()
      await w.mouse.move(rect.x + rect.width * 0.4, rect.y + rect.height / 2)
      await w.mouse.down()
      await w.waitForFunction(() => +document.querySelector('.fx-screen iframe').style.opacity < 0.8)
      await w.keyboard.press('Escape')
      await w.mouse.up()
      assert.equal(await opacity.inputValue(), old)
      await w.waitForFunction(() => document.querySelector('.fx-screen iframe').style.opacity === '1')
      await checkHoverContrast(w.locator('.fx-reset'))
      await checkHoverContrast(w.locator('.fx-actions .primary'))
      await checkHoverContrast(w.locator('.fx-actions .pill:not(.primary)'))
    }
    if (id === 'sonnet' || id === 'mod:lizi-001-particles:stage') await snap(id.split(':')[0])
    const dedicated = id === 'sonnet' || particles || id === 'mod:huajian:stage'
    if (id === 'tune') {
      const words = frame.getByLabel('着色词语', { exact: true })
      const initial = (await state()).prefs.tuneKeywords
      assert.equal(await words.inputValue(), initial)
      await words.fill('夜空，海，光')
      await words.press('Escape')
      await frame.locator('.lm-inspector').waitFor()
      assert.ok(await w.locator('.fx-workspace').isVisible())
      const radius = await w.locator('main').evaluate((el) => getComputedStyle(el).getPropertyValue('--field-radius'))
      const textStyle = await words.evaluate(async (el) => {
        await Promise.allSettled(el.getAnimations().map((a) => a.finished))
        const css = getComputedStyle(el)
        const selected = getComputedStyle(el, '::selection')
        return [css.borderRadius, css.outlineStyle, css.boxShadow.endsWith(' inset'), selected.color !== selected.backgroundColor]
      })
      assert.deepEqual(textStyle, [radius.trim(), 'none', true, true])
      const toggle = frame.getByRole('switch', { name: /关键字着色/ })
      await toggle.click()
      await words.waitFor({ state: 'hidden' })
      await toggle.click()
      assert.equal(await words.inputValue(), '夜空，海，光')
      const snow = frame.getByText('雪地', { exact: true })
      await snow.click()
      const group = frame.locator('.segments').filter({ hasText: '雪地' })
      await group.locator('[aria-pressed=true]').press('Home')
      assert.equal(await group.locator('[aria-pressed=true]').innerText(), '自动')
      await group.locator('[aria-pressed=true]').press('End')
      assert.equal(await group.locator('[aria-pressed=true]').innerText(), '雪地')
      await frame.getByText('Folia', { exact: true }).click()
      await words.scrollIntoViewIfNeeded()
      assert.equal((await state()).prefs.tuneKeywords, initial)
      await snap('tune-settings')
    }
    let changed
    if (particles) {
      const color = frame.locator('.color-trigger').first()
      const initialColor = await color.innerText()
      const colorClosed = async () => {
        // Esc 先关闭父弹窗，客户端经端口收到取消，模态层独立停用并退场。
        await w.locator('dialog[open], [data-surface-exit="modal"]').first().waitFor({ state: 'detached' })
        await color.and(frame.locator('[aria-expanded=false]')).waitFor()
      }
      await color.click()
      const hex = w.getByLabel('HEX', { exact: true })
      await hex.fill('#529abc')
      await hex.press('Escape')
      await hex.waitFor({ state: 'hidden' })
      await colorClosed()
      assert.equal(await color.innerText(), initialColor)
      await color.click()
      await hex.fill('#529abc')
      await hex.press('Enter')
      await hex.waitFor({ state: 'hidden' })
      await colorClosed()
      assert.equal(await color.innerText(), '#529ABC')
      assert.ok(await w.locator('.fx-actions .primary').isEnabled())
      // 重建嵌套预览曾让下一输入框在输入途中失焦。
      const stage = await preview.frameElement()
      const host = await stage.ownerFrame()
      // 调色板与读数不在同一屏。先把整行移入检查器，避免点击与嵌套滚动同时发生。
      const opacity = readouts.nth(2)
      await opacity.evaluate(button => button.scrollIntoView({ block: 'center', behavior: 'instant' }))
      const openOpacity = async () => {
        await opacity.click()
        // 只检验此次点击打开的字段，不能让填值动作替用户重新获取焦点。
        assert.ok(await opacity.evaluate(button => {
          const input = button.closest('.exact-value').querySelector('.exact-editor input')
          return input && input === document.activeElement
        }), 'opacity editor must receive focus on click')
      }
      for (const level of ['0.45', '0.8', '0.6']) {
        await openOpacity()
        await value.fill(level)
        await value.press('Enter')
        await openOpacity()
        await host.waitForFunction(([el, n]) => Number(el.style.opacity) === n, [stage, Number(level)])
        assert.ok(await value.evaluate((el) => el === document.activeElement))
        assert.ok(!preview.isDetached())
        await value.press('Escape')
      }
    }
    if (dedicated) {
      await readouts.nth(2).click()
      const field = value
      const initial = await field.inputValue()
      await field.press(Number(initial) > Number(await field.getAttribute('min')) ? 'ArrowDown' : 'ArrowUp')
      await w.waitForTimeout(100)
      changed = await field.inputValue()
      assert.notEqual(changed, initial)
      if (id === 'sonnet') await snap('sonnet-edit')
      await field.press('Enter')
    }
    if (id === 'monet') {
      const upload = frame.locator('input[type=file]').first()
      await upload.setInputFiles(resolve('resources/theme/images/autumn.jpg'))
      await frame.getByText('autumn.jpg', { exact: true }).first().waitFor()
    }
    if (sandglint) {
      // 软件绘制的首帧可能和检查器字体重排相遇。先将真实读数滚入嵌套视口并核对命中，再单击一次。
      const hit = await readouts.first().evaluate(async button => {
        await document.fonts.ready
        button.scrollIntoView({ block: 'center', behavior: 'instant' })
        const r = button.getBoundingClientRect()
        return button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      })
      assert.ok(hit, id + ' readout hit')
    }
    await readouts.first().click()
    if (sandglint || id === 'mod:signal-channel:signal-channel')
      assert.ok(await value.evaluate(el => el === document.activeElement), id + ' editor focus')
    if (sandglint && process.argv.includes('--restore-gl')) await restoreSandglint(sandglint, value)
    if (id === 'mod:lizi-559-highway:stage' || id === 'mod:lizi-563-arcade:stage') {
      // 即使用户暂缓输入，输入框也必须在预览前几帧保持打开。过去首次点击时短暂失焦会将其关闭。
      const editor = await value.elementHandle()
      await w.waitForTimeout(350)
      assert.ok(await editor.evaluate((el) => el.isConnected && el === document.activeElement), id + ' editor focus')
    }
    if (id === 'mod:lizi-559-highway:stage') {
      await value.fill('61')
      await value.press('Tab')
      await value.waitFor({ state: 'hidden' })
      assert.equal(await readouts.first().textContent(), '61%')
      await readouts.first().click()
      await value.fill('73')
      assert.equal(await value.inputValue(), '73')
      // 直接保存应包含草稿，无需等重新渲染。
      await click('仅保存')
    } else if (id === 'mod:lizi-563-arcade:stage') {
      // 保持焦点在内嵌页中触发真实保存，确保各桌面稳定复现缺少失焦事件时的顺序。
      await value.fill('73')
      assert.ok(await value.evaluate(el => el === document.activeElement))
      await w.getByRole('button', { name: '仅保存', exact: true }).evaluate(button => button.click())
    } else {
      await value.fill('73')
      await value.press('Enter')
      await readouts.first().filter({ hasText: '73%' }).waitFor()
      await w.waitForFunction(() => document.querySelector('.fx-screen iframe')?.style.opacity === '0.73')
      if (id === 'sonnet') {
        // 在此隔离窗口中模拟一次资料请求失败。
        await w.evaluate(() => {
          const post = MessagePort.prototype.postMessage
          MessagePort.prototype.postMessage = function (message, ...args) {
            if (!message?.readProfile) return post.call(this, message, ...args)
            MessagePort.prototype.postMessage = post
            throw Error('Test: profile unavailable')
          }
        })
        await click('仅保存')
        await w.locator('.fx-actions[data-save=failed]').waitFor()
        assert.equal(await readouts.first().textContent(), '73%')
        assert.ok(await w.getByRole('button', { name: '仅保存', exact: true }).isEnabled())
      }
      await click('仅保存')
    }
    await w.locator('.styles, .fx-actions[data-save=failed]').first().waitFor()
    assert.equal(await w.locator('.fx-actions[data-save=failed]').count(), 0, id + ' save failed')
    await w.locator('.styles').waitFor()
    await checkOrigin()
    assert.equal((await state()).prefs.foliaProfiles[id].opacity, 0.73)
    if (dedicated || id === 'monet') {
      await w.locator('[data-edit="' + id + '"]').click()
      await inspectorReady()
      if (particles) await particlePreview()
      // 检查器和外层面板各有打开动画，首次布局完成后再验证保存值。
      await w.locator('.fx-parameters iframe[data-ready]').evaluate(async pane => {
        const animations = [pane, pane.closest('.body')].flatMap(el => el.getAnimations())
        await Promise.allSettled(animations.map(a => a.finished))
      })
      await frame.locator('.lm-inspector').evaluate(() => document.fonts.ready.then(() => true))
      if (dedicated) {
        await readouts.nth(2).click()
        assert.equal(await value.inputValue(), changed)
        await value.press('Escape')
        assert.equal(await value.count(), 0)
      }
      if (id === 'monet') await frame.getByText('autumn.jpg', { exact: true }).first().waitFor()
      await click('恢复默认')
      await frame.locator('.lm-inspector').waitFor()
      await w.waitForFunction(() => document.querySelector('.fx-screen iframe')?.style.opacity === '1')
      await click('返回歌词样式')
      await w.locator('.styles').waitFor()
      await checkOrigin()
      assert.equal((await state()).prefs.foliaProfiles[id].opacity, 0.73)
    }
  }
  await w.keyboard.press('Escape')
  await w.locator('.styles').waitFor({ state: 'hidden' })
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'en' } }))
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .setContentSize(734, 564)
  )
  await click('Lyric options')
  await w.getByRole('menuitem', { name: 'Lyric style' }).click()
  await w.locator('[data-edit=sonnet]').click()
  const sheet = w.frameLocator('.fx-parameters iframe')
  await sheet.getByText('Presentation', { exact: true }).waitFor()
  assert.equal(await sheet.locator('.exact-readout').first().textContent(), '73%')
  await checkHoverContrast(w.locator('.fx-reset'))
  await sheet.locator('.exact-readout').first().click()
  const opacity = sheet.getByRole('spinbutton', { name: 'Opacity' })
  assert.equal(await opacity.inputValue(), '73')
  await opacity.press('Escape')
  await w.waitForTimeout(420)
  await snap('studio-en')
  await checkLayout('sonnet-en', sheet)
  await click('Pause preview')
  assert.equal(await w.locator('.fx-sample small').innerText(), 'Paused')
  assert.equal(await w.locator('.fx-play').getAttribute('data-tip'), 'Play preview')
  // 播放器空闲时样本也有定时歌词。透明度须合成同一画布，不得重启舞台或时间线。
  const stage = w.frameLocator('.fx-screen iframe')
  const canvas = await stage.locator('#stage[data-mode=sonnet] canvas:visible').first().elementHandle()
  const slider = sheet.getByRole('slider', { name: 'Opacity' })
  await slider.press('ArrowUp')
  await w.waitForFunction(() => document.querySelector('.fx-screen iframe')?.style.opacity === '0.74')
  await slider.press('ArrowDown')
  await w.waitForFunction(() => document.querySelector('.fx-screen iframe')?.style.opacity === '0.73')
  assert.ok(await canvas.evaluate((el) => el.isConnected))
  // Sonnet 在无 WebGL 的桌面上可用二维画布。核对同一个可见节点的画面，不能用播放按钮状态代替绘制。
  const previewFrame = await canvas.ownerFrame()
  const drawCount = () => stage.locator('body').evaluate(() => {
    const draws = window.__foliaDraws
    return draws ? draws.gl1 + draws.gl2 : null
  })
  const pausedDraws = await drawCount()
  assert.equal(typeof pausedDraws, 'number')
  const software = !webGL && pausedDraws === 0
  const still = software ? await canvas.evaluateHandle(el => {
    const context = el.getContext('2d')
    if (!context) throw Error('Missing Sonnet 2D canvas')
    const snapshot = () => context.getImageData(0, 0, el.width, el.height).data
    const pixels = snapshot()
    if (!pixels.some(x => x)) throw Error('Empty Sonnet canvas')
    return () => snapshot().every((x, i) => x === pixels[i])
  }) : null
  await w.waitForTimeout(260)
  assert.equal(await drawCount(), pausedDraws, 'paused Sonnet preview must stop drawing')
  if (still) assert.ok(await still.evaluate(unchanged => unchanged()),
    'paused Sonnet canvas must remain stable')
  await click('Play preview')
  assert.equal(await w.locator('.fx-sample small').innerText(), 'Live preview')
  if (still) {
    await previewFrame.waitForFunction(([el, unchanged]) =>
      el.isConnected && el.clientWidth && el.clientHeight && !unchanged(), [canvas, still], { polling: 80 })
    await still.dispose()
    console.log('PASS Sonnet 2D pause and resume')
  } else {
    await previewFrame.waitForFunction((count) => {
      const draws = window.__foliaDraws
      return !!draws && draws.gl1 + draws.gl2 > count
    }, pausedDraws)
  }
  await w.keyboard.press('Escape')
  await w.waitForFunction(() => document.activeElement?.getAttribute('data-edit') === 'sonnet')
  await w.locator('[data-edit=sonnet]').click()
  await sheet.getByText('Presentation', { exact: true }).waitFor()
  await click('Save and use')
  // 检查器打开时列表已经隐藏。两次 IPC 写入后再等编辑器本身关闭，随后读取样式。
  await w.locator('.fx-workspace').waitFor({ state: 'detached' })
  await w.locator('.styles').waitFor({ state: 'hidden' })
  assert.equal((await state()).prefs.style, 'sonnet')
  console.log('PASS effect settings', ids.length)
} catch (e) {
  await snap('failure').catch(() => {})
  throw e
} finally {
  await app.close()
}

const reopened = await electron.launch({ args, env, timeout: 45000 })
try {
  const page = await reopened.firstWindow()
  await page.waitForSelector('main')
  const saved = await page.evaluate(() => window.light.initial())
  assert.equal(saved.prefs.style, 'sonnet')
  assert.equal(saved.prefs.tuneKeywords, '夜空，海，光')
  assert.equal(saved.prefs.tuneCharacter, 'folia')
  assert.equal(saved.prefs.tuneScene, 'snow')
  assert.equal(saved.prefs.foliaProfiles.sonnet.opacity, 0.73)
  assert.ok(Object.keys(saved.prefs.foliaProfiles.sonnet.tuning).length > 0)
  assert.ok(Object.keys(saved.prefs.foliaProfiles['mod:lizi-001-particles:stage'].params).length > 0)
  console.log('PASS independent Folia and Folium settings after restart')
} finally {
  await reopened.close()
}
