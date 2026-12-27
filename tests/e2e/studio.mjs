import '../helpers/test-output.mjs'
import stageCatalog from '../../src/shared/catalog.json' with { type: 'json' }
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempDisposableSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { needsWebGL2 } from '../../src/folia/graphics.ts'
import { checkControls } from '../helpers/browser-ui.mjs'
import { monitor } from '../helpers/folia-gpu.mjs'
import { checkHoverContrast } from './hover-contrast.mjs'
import { scenePicture } from '../../src/shared/appearance.ts'
// These stages lay out lyric glyphs directly. A background, metadata panel
// or hidden screen-reader copy alone must not satisfy the preview check.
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
// Hosted macOS desktops may have no Metal adapter. Request software GL
// only for the isolated inspector run, never for the distributed player.
if (env.LIGHTMUSIC_UI_DESKTOP === 'mac') args.push('--use-gl=angle', '--use-angle=swiftshader')
const app = await electron.launch({ args, env, timeout: 45000 })
const w = await app.firstWindow()
w.setDefaultTimeout(process.env.LIGHTMUSIC_UI_DESKTOP ? 30000 : 12000)
const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
const state = () => w.evaluate(() => window.light.initial())
const snap = (name) => w.screenshot({ path: join(shots, name + '.png') })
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
  await checkHoverContrast(w.locator('.style-tune-current'))
  const surface = '.settings .dialog > .ambient[data-art]'
  const before = await w.locator(surface).getAttribute('data-art')
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { theme: 'day' } }))
  await w.locator('main:not(.dark)').waitFor()
  // The palette switches before the settings canvas starts blending its new image.
  await w.waitForFunction(({ surface, before }) => {
    const art = document.querySelector(surface)?.dataset.art
    return art && art !== before
  }, { surface, before })
  await w.waitForTimeout(scenePicture(await state(), 'dialog').fade)
  await checkHoverContrast(w.locator('.style-tune-current'))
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
  if (env.LIGHTMUSIC_UI_DESKTOP) console.log('BACKEND WebGL2', webGL)
  const ids = process.argv.includes('--all')
    ? await w.locator('[data-edit]:not([data-edit="normal"])').evaluateAll((elements) => elements.map((e) => e.dataset.edit))
    : ['monet', 'sonnet', 'tune', 'mod:lizi-001-particles:stage', 'mod:huajian:stage']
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
    // Exercise an editor during cold stage startup, independently of the
    // subsequent pointer and persistence checks on the rendered surface.
    let earlyEditor
    if (particles) {
      await readouts.nth(2).press('Enter')
      earlyEditor = await frame.locator('.exact-editor input').elementHandle()
    }
    const particlePreview = async () => {
      const host = await (await w.locator('.fx-screen iframe').elementHandle()).contentFrame()
      assert.ok(host, id + ' preview host')
      const currentStage = (f) => f.parentFrame() === host && f.url() === 'about:srcdoc'
      const child = host.childFrames().find(currentStage) ?? await w.waitForEvent('framenavigated', currentStage)
      await child.waitForLoadState('load')
      const glyph = domLyrics.get(id)
      if (glyph) {
        await child.locator(glyph + ':visible').filter({ hasText: /\S/ }).first().waitFor()
      } else if (webGL || !env.LIGHTMUSIC_UI_DESKTOP) {
        await child.waitForFunction(() => {
          const canvas = document.querySelector('canvas')
          return canvas && canvas.width > 0 && canvas.height > 0
        })
      }
      return child
    }
    let preview
    if (!webGL && needsWebGL2.has(id)) {
      await w.frameLocator('.fx-screen iframe').locator('#stage[data-mode=partita]').waitFor()
      await w.locator('.fx-sample').getByText('WebGL2 不可用，暂用「云阶」').waitFor()
    } else if (id === 'mod:lizi-imessage-504:delivered') {
      // Delivered mounts its artwork directly in the stage's shadow root.
      await w
        .frameLocator('.fx-screen iframe')
        .locator('.lizi504-root canvas.grain')
        .waitFor({ state: 'attached' })
    } else if (id.startsWith('mod:lizi-')) {
      // Chromium can detach the preceding effect's srcdoc after the next
      // inspector is ready. Only the current preview can satisfy this check.
      preview = await particlePreview()
      if (earlyEditor) {
        assert.ok(await earlyEditor.evaluate(el => el.isConnected && el === document.activeElement),
          'particle preview must preserve the original keyboard editor')
        await earlyEditor.press('Escape')
        await frame.locator('.exact-editor input').waitFor({ state: 'detached' })
      }
    } else {
      const ready = w.locator('.fx-screen iframe[data-stage-state=ready]')
      const host = await (await ready.elementHandle()).contentFrame()
      await host.locator('#stage[data-mode="' + id + '"]').waitFor({ state: 'attached' })
      // A placeholder can appear while the driver is still compiling. Check
      // the actual preview before leaving it for the next inspector.
      if (webGL && (id === 'nebbia' || id === 'mod:cocteau-dreams:lyric'))
        await host.waitForFunction(() => window.__foliaDraws?.gl2 > 0)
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
        // Escape first closes the parent dialog. Its client receives the
        // cancellation over a port, and the modal's inert exit is independent.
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
      // Rebuilding the nested preview used to blur the next input halfway through typing.
      const stage = await preview.frameElement()
      const host = await stage.ownerFrame()
      for (const level of ['0.45', '0.8', '0.6']) {
        await readouts.nth(2).click()
        await value.fill(level)
        await value.press('Enter')
        await readouts.nth(2).click()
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
    await readouts.first().click()
    if (id === 'mod:lizi-559-highway:stage' || id === 'mod:lizi-563-arcade:stage') {
      // The input must survive the preview's first frames even when the user
      // pauses before typing. A transient blur used to close it on first click.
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
      // Direct save must include the draft without waiting for a re-render.
      await click('仅保存')
    } else if (id === 'mod:lizi-563-arcade:stage') {
      // Trigger a real save without moving focus out of the iframe. This
      // makes the missing-blur ordering deterministic on every desktop.
      await value.fill('73')
      assert.ok(await value.evaluate(el => el === document.activeElement))
      await w.getByRole('button', { name: '仅保存', exact: true }).evaluate(button => button.click())
    } else {
      await value.fill('73')
      await value.press('Enter')
      await readouts.first().filter({ hasText: '73%' }).waitFor()
      await w.waitForFunction(() => document.querySelector('.fx-screen iframe')?.style.opacity === '0.73')
      if (id === 'sonnet') {
        // Simulate one failed profile request in this isolated window.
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
      // The inspector and enclosing pane have separate opening animations.
      // Wait for their first completed layout before verifying saved values.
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
  // The sample has timed lyrics even when the player is idle. Opacity must
  // composite the same canvas without restarting the stage or its timeline.
  const stage = w.frameLocator('.fx-screen iframe')
  const canvas = await stage.locator('canvas').first().elementHandle()
  const slider = sheet.getByRole('slider', { name: 'Opacity' })
  await slider.press('ArrowUp')
  await w.waitForFunction(() => document.querySelector('.fx-screen iframe')?.style.opacity === '0.74')
  await slider.press('ArrowDown')
  await w.waitForFunction(() => document.querySelector('.fx-screen iframe')?.style.opacity === '0.73')
  assert.ok(await canvas.evaluate((el) => el.isConnected))
  const subtitles = stage.locator('#stage')
  const paused = await subtitles.innerText()
  assert.ok(paused.trim())
  await click('Play preview')
  assert.equal(await w.locator('.fx-sample small').innerText(), 'Live preview')
  const previewFrame = await canvas.ownerFrame()
  await previewFrame.waitForFunction((text) => document.querySelector('#stage')?.innerText !== text, paused)
  await w.keyboard.press('Escape')
  await w.waitForFunction(() => document.activeElement?.getAttribute('data-edit') === 'sonnet')
  await w.locator('[data-edit=sonnet]').click()
  await sheet.getByText('Presentation', { exact: true }).waitFor()
  await click('Save and use')
  // The list is already hidden while its inspector is open. Wait for the
  // editor itself to close after both IPC writes, before reading the style.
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
