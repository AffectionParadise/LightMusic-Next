// 桌面构建后检查真实内嵌页，含仅凭最终截图或计算时长无法验证的退场帧。
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import stageCatalog from '../../src/shared/catalog.json' with { type: 'json' }

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-studio-motion-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, lists: [], data: {}, prefs: { autoCheckUpdates: false, followSystemMotion: false }
}))
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const w = await app.firstWindow()
w.setDefaultTimeout(8000)
const errors = []
w.on('pageerror', (e) => errors.push(e.message))
const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
const frame = w.frameLocator('.fx-parameters iframe')
const viewport = frame.locator('.lm-inspector[data-disclosure-viewport=ready]')
const open = async (id) => {
  const bounds = () => w.locator('.backdrop .dialog').evaluate((el) =>
    [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight])
  const origin = await bounds()
  await w.locator('[data-edit="' + id + '"]').click()
  await w.locator('.fx-parameters iframe[data-ready]').waitFor()
  await viewport.waitFor()
  assert.deepEqual(await bounds(), origin, id + ' dialog geometry')
  assert.ok(await viewport.evaluate((el) =>
    [...el.querySelectorAll('.reveal-block')].every((block) => !block.getAnimations().length)
  ), id + ' must open with its initial rows at full height')
}

function motion(root) {
  const style = getComputedStyle(root)
  // 两个构建可能将同一时长分别压缩为 .22s 和 220ms。
  const millis = (key) => {
    const raw = style.getPropertyValue(key).trim()
    return parseFloat(raw) * (raw.endsWith('ms') ? 1 : 1000)
  }
  const transition = (selector, pseudo) => {
    const el = root.querySelector(selector)
    return el && getComputedStyle(el, pseudo).transition
  }
  return {
    expand: millis('--disclosure-time'),
    fade: millis('--disclosure-fade'),
    ease: style.getPropertyValue('--ease-out').match(/[\d.]+/g).map(Number).join(),
    toggle: transition('input[type=checkbox]', '::after'),
    segments: transition('.segments', '::before'),
    value: transition('.exact-readout')
  }
}

async function checkFold(trigger, label, still = false) {
  const result = await trigger.evaluate(async (control) => {
    const view = control.closest('main')
    const tick = () => new Promise((resolve) => requestAnimationFrame(resolve))
    view.scrollTop = view.scrollHeight
    const bounds = control.getBoundingClientRect()
    if (bounds.top < 0 || bounds.bottom > view.clientHeight) control.scrollIntoView({ block: 'center' })
    control.focus({ preventScroll: true })
    await tick()
    const position = () => [control.getBoundingClientRect().y, control.getBoundingClientRect().x, view.scrollTop]
    const start = position()
    let drift = 0, stale = false, active = false
    const heights = new Set()
    const sample = () => {
      position().forEach((n, i) => { drift = Math.max(drift, Math.abs(n - start[i])) })
      const groups = [...view.querySelectorAll('.reveal-block,.reveal-face')]
      stale = groups.some((box) => box.inert)
      active ||= groups.some((box) => box.getAnimations().some((a) => a instanceof CSSTransition))
      heights.add(groups.reduce((sum, box) => sum + box.offsetHeight, 0))
    }
    sample()
    const other = control.closest('.segments')?.querySelector('[aria-pressed=true]')
    for (const target of [control, other || control, control]) {
      target.click()
      const t = performance.now()
      do {
        await tick()
        sample()
      } while (performance.now() - t < 55)
    }
    // 连续反向时前两段可能只赶上一帧。最后一次点击后继续逐帧检查，不能漏掉展开中途的跳位。
    let settled = false
    void Promise.allSettled(view.getAnimations({ subtree: true }).filter((a) =>
      a instanceof CSSTransition).map((a) => a.finished)).then(() => { settled = true })
    while (!settled) {
      await tick()
      sample()
    }
    await tick()
    sample()
    await tick()
    sample()
    return { drift, stale, active, heights: heights.size, focused: control === document.activeElement }
  })
  const summary = label + ' ' + JSON.stringify(result)
  assert.ok(result.focused && !result.stale && result.drift <= 1, summary)
  assert.equal(result.active, !still, summary)
  if (!still && label !== 'pendolo') assert.ok(result.heights > 2, summary)
  console.log('PASS', summary)
}

async function checkPictures() {
  const tiles = viewport.locator('[role=radio]')
  await tiles.first().press('End')
  await tiles.last().press('Home')
  await tiles.first().press('ArrowDown')
  assert.equal(await tiles.nth(4).getAttribute('aria-checked'), 'true')
  const stable = await tiles.evaluateAll(async (buttons) => {
    const rings = buttons.map((b) => b.querySelector('.lm-picture-ring'))
    if (rings.some((r) => !r)) return false
    const aligned = () => rings.every((ring) => {
      const r = ring.getBoundingClientRect()
      const tile = ring.parentElement.getBoundingClientRect()
      return Math.abs(r.left + r.width / 2 - tile.left - tile.width / 2) < 1 &&
        Math.abs(r.top + r.height / 2 - tile.top - tile.height / 2) < 1
    })
    if (!aligned()) return false
    await Promise.allSettled(rings.flatMap((r) => r.getAnimations().map((a) => a.finished)))
    return aligned() && rings.every((r, i) => Number(getComputedStyle(r).opacity) === Number(i === 4))
  })
  assert.ok(stable, 'Selection ring must stay on a tile during cross-row changes')
}

try {
  await w.locator('main').waitFor()
  await click('设置')
  const page = w.locator('.pref-page[data-ready]')
  await page.locator('.segments').first().waitFor()
  const reference = await page.evaluate(motion)
  assert.ok(reference.toggle && reference.segments && reference.value, JSON.stringify(reference))
  await w.keyboard.press('Escape')
  await click('歌词选项')
  await w.getByRole('menuitem', { name: '歌词样式' }).click()
  await w.locator('[data-edit]').first().waitFor()
  const ids = await w.locator('[data-edit]').evaluateAll((all) => all.map((e) => e.dataset.edit))
  assert.deepEqual([...ids].sort(), stageCatalog.styles.map(s => s.id).sort())
  assert.ok(ids.includes('normal'))
  const actions = {
    tune: '.st-row:has-text("关键字着色") [role=switch]',
    sonnet: '[role=switch]',
    tempera: '[role=switch]',
    classic: '[data-value=legacy]',
    machi: '[data-value=custom]',
    pendolo: '.st-row:has-text("轮心视角") [role=switch]',
    monet: '.st-row:has-text("音频图案") [role=switch]',
    cappella: '[role=switch]',
    claddagh: '.st-row:has-text("显示翻译") [role=switch]',
    diorama: 'button[aria-expanded]:has(.st-t-unfold)'
  }
  for (const id of ids) {
    await open(id)
    const actual = await viewport.evaluate(motion)
    assert.ok(actual.value, id)
    for (const [key, value] of Object.entries(actual)) {
      if (value !== null) assert.equal(value, reference[key], id + ' ' + key)
    }
    const surface = await viewport.elementHandle()
    if (actions[id]) await checkFold(viewport.locator(actions[id]).first(), id)
    if (id === 'machi') await checkFold(viewport.locator('[data-value=manual]'), 'manual focus')
    if (id === 'tune') {
      await checkFold(viewport.locator('.st-row button[aria-expanded]').last(), 'row help')
      await checkPictures()
    }
    const slider = viewport.locator('input[type=range]').first()
    await slider.press('ArrowLeft')
    assert.equal(await slider.inputValue(), id === 'normal' ? '27' : '99', id)
    // 同一帧读出首次触底位置，避免下一帧迟到的停靠区补位掩盖滚动跳变。
    const top = await viewport.evaluate((el) => {
      el.scrollTop = el.scrollHeight
      return el.scrollTop
    })
    await click('恢复默认')
    const defaults = viewport.locator('.lm-common .exact-readout')
    if (id === 'normal') await defaults.filter({ hasText: /^28$/ }).waitFor()
    else await defaults.filter({ hasText: /^100%$/ }).nth(1).waitFor()
    assert.ok(await surface.evaluate((el, y) => el.isConnected && Math.abs(el.scrollTop - y) <= 1, top), id)
    assert.equal(await slider.inputValue(), id === 'normal' ? '28' : '100', id)
    if (id === 'tune') assert.equal(await viewport.locator('[role=radio]').first().getAttribute('aria-checked'), 'true')
    await w.locator('.fx-back').click()
  }
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .find((win) => win.webContents.getURL().endsWith('#main')).setContentSize(760, 560))
  const set = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  await set({ language: 'en', theme: 'day', uiZoomEnabled: true, uiZoomStep: 125 })
  await open('monet')
  await checkFold(viewport.locator('[role=switch]').last(), 'monet en 125%')
  await w.locator('.fx-back').click()
  for (const patch of [{ reduceOverlays: true }, { reduceOverlays: false, reduceFeedback: true },
    { reduceFeedback: false, reduce: true }]) {
    await set(patch)
    await open('tune')
    await checkFold(viewport.getByRole('switch', { name: 'Keyword Colors' }), JSON.stringify(patch), true)
    await checkFold(viewport.locator('[role=switch]').last(), 'beat ' + JSON.stringify(patch), true)
    const actual = await viewport.evaluate(motion)
    if (!patch.reduceOverlays) {
      assert.doesNotMatch(actual.toggle + actual.segments + actual.value, /[1-9]\d*ms|0\.\d+s/)
    }
    await w.locator('.fx-back').click()
  }
  assert.deepEqual(errors, [])
  console.log('PASS', ids.length, 'effect panels, reset in place and reduced motion')
} finally {
  await app.close()
  profile.remove()
}
