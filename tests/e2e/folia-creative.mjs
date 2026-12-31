import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { wav } from '../helpers/library-wave.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-creative-'))
const ids = ['a'.repeat(64), 'b'.repeat(64)]
const en = process.argv.includes('--english')
const t = (zh, english) => en ? english : zh
const data = {}
for (const [index, id] of ids.entries()) {
  const path = wav(profile.path, id, 0)
  data[id] = { id, filename: id + '.wav', path, format: 'WAV', title: 'Test ' + index, duration: 18, qualityChecked: true }
}
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data, lists: [{ id: 'local', kind: 'local', title: 'Local', ids }],
  prefs: { language: t('zh', 'en'), output: 'browser', autoResume: false, autoCheckUpdates: false, onlineLyrics: false, hotSearch: false }
}))
const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(10000)
  const errors = []
  w.on('pageerror', e => errors.push(e.message))
  if (en) await (await app.browserWindow(w)).evaluate(win => win.setContentSize(734, 564))
  const send = cmd => w.evaluate(msg => window.light.send(msg), cmd)
  const play = async index => {
    await send({ type: 'play', ids, index })
    await w.waitForFunction(async () => {
      const s = await window.light.initial()
      return s.duration > 0 && s.lines.length === 7 && s.playing
    })
    await send({ type: 'toggle' })
  }
  const edit = mode => w.locator('[data-edit="mod:visualizer-' + mode + ':' + mode + '"]')
  const editor = w.locator('.fx-parameters iframe[data-ready]')
  const controls = w.frameLocator('.fx-parameters iframe[data-ready]')
  const group = controls.locator('.lm-creative')
  const row = title => controls.locator('.st-row').filter({ has: controls.getByText(title, { exact: true }) }).first()
  const back = async mode => {
    await w.locator('.fx-back').click()
    await edit(mode).waitFor()
  }
  const snap = async name => {
    if (shots) await editor.screenshot({ path: join(shots, name + '-' + t('zh', 'en') + '.png') })
  }
  // 两种原来自绘的面板都用同一帧的「画面」作参照，避免分数缩放时比较取整后的坐标。
  async function checkCards(expected) {
    const result = await controls.locator('.lm-inspector').evaluate((root, expected) => {
      const bounds = section => {
        const heading = section.querySelector(':scope > h3')
        const card = section.querySelector(':scope > .st-card')
        if (!heading || heading.nextElementSibling !== card || section.getAttribute('aria-labelledby') !== heading.id ||
          card.querySelector('h3,.st-card') || !card.querySelector('.st-row')) throw Error('分组卡片结构不一致')
        const rect = card.getBoundingClientRect()
        const label = heading.getBoundingClientRect()
        const text = getComputedStyle(heading)
        const surface = getComputedStyle(card)
        return {
          style: [text.fontWeight, text.fontSize, text.lineHeight, surface.border, surface.borderRadius, surface.backgroundColor].join('/'),
          edges: [rect.x, rect.width, label.x, rect.y - label.bottom]
        }
      }
      const common = bounds(root.querySelector('.lm-common'))
      const groups = [...root.querySelectorAll('section.lm-creative,.lm-creative section')]
      if (groups.length !== expected || root.scrollWidth > root.clientWidth + 1) return ['卡片数量或宽度', groups.length]
      return groups.flatMap(section => {
        const box = bounds(section)
        if (box.style !== common.style || box.edges.some((v, i) => Math.abs(v - common.edges[i]) > 0.01))
          return [section.querySelector('h3').textContent]
        return []
      })
    }, expected)
    assert.deepEqual(result, [])
  }
  async function stage() {
    const frame = await (await w.locator('.fx-screen iframe').elementHandle()).contentFrame()
    const live = child => child.parentFrame() === frame && child.url() === 'about:srcdoc'
    const child = frame.childFrames().find(live) ?? await w.waitForEvent('framenavigated', live)
    await child.locator('canvas').first().waitFor()
    return child
  }
  async function help(title) {
    const item = row(title)
    const button = item.locator('.setting-info')
    await button.hover()
    assert.equal(await button.evaluate(el => getComputedStyle(el).cursor), 'pointer')
    await button.click()
    const note = item.locator('.lm-row-help p')
    await note.waitFor()
    assert.ok((await note.innerText()).length > 8)
    assert.ok(await button.evaluate(el => document.getElementById(el.getAttribute('aria-controls'))?.contains(el.closest('.st-row').querySelector('.lm-row-help p'))))
    await w.keyboard.press('Space')
    await note.waitFor({ state: 'hidden' })
    assert.equal(await button.getAttribute('aria-expanded'), 'false')
  }
  await w.locator('main').waitFor()
  await w.keyboard.press('Escape')
  await play(0)
  await w.getByRole('button', { name: t('歌词选项', 'Lyric options'), exact: true }).first().click()
  await w.getByRole('menuitem', { name: t('歌词样式', 'Lyric style') }).click()
  await edit('prompt').click()
  const fontStage = await stage()
  const fontRow = row(t('歌词字体', 'Lyric font'))
  const font = 'JetBrainsMono-Regular.woff2'
  const fonts = resolve('third-party/folia/mods/community/go-code-lyrics/assets/fonts')
  const uploaded = () => [...document.fonts].some(face => face.family.includes('PromptFont_') && face.status === 'loaded')
  await help(t('歌词字体', 'Lyric font'))
  const picker = w.waitForEvent('filechooser')
  await fontRow.getByText(t('选择字体文件', 'Choose font'), { exact: true }).click()
  await (await picker).setFiles(join(fonts, font))
  await fontRow.getByText(font).waitFor()
  await fontStage.waitForFunction(uploaded)
  await checkCards(1)
  await fontRow.locator('input[type=file]').setInputFiles({ name: 'bad.otf', mimeType: 'font/otf', buffer: Buffer.from('invalid') })
  await controls.getByRole('alert').waitFor()
  assert.equal(await fontRow.getByRole('status').innerText(), font)
  await back('prompt')
  await edit('prompt').click()
  await fontRow.getByText(font).waitFor()
  const restored = await stage()
  await restored.waitForFunction(uploaded)
  await restored.evaluate(() => {
    window.addEventListener('message', ({ data }) => {
      if (data?.type === 'song') window.themeRestored = !data.theme?.fontFamily?.includes('PromptFont_')
    })
  })
  await snap('font')
  await fontRow.getByText(t('清除', 'Clear'), { exact: true }).click()
  await restored.waitForFunction(() => window.themeRestored)
  await fontRow.getByText(t('跟随主题', 'Use theme font')).waitFor()
  await back('prompt')
  console.log('字体选择、舞台加载、无效文件保护、重开与清除通过')
  await edit('kinetic').click()
  const engine = await stage()
  // 在隔离的真实渲染页观察工程消息和排版调用，不替换返回值。
  await engine.evaluate(() => {
    window.plans = 0
    const plan = window.J.plan
    window.J.plan = function (...args) {
      const result = plan.apply(this, args)
      window.plans++
      window.drawn = args[0]
      return result
    }
    window.addEventListener('message', ({ data }) => {
      if (data?.type === 'project') window.lastShot = data
    })
  })
  const toggle = controls.locator('.lm-creative-toggle')
  await help(t('编排工具', 'Editing tools'))
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await toggle.click()
  await group.locator('select').first().waitFor()
  const choices = group.locator('select')
  const style = choices.nth(0)
  const line = choices.nth(1)
  const layout = choices.nth(2)
  const camera = choices.nth(3)
  const generate = row(t('重新编排', 'New variation')).getByText(t('一键生成', 'Generate'))
  await generate.click()
  await engine.waitForFunction(() => window.plans > 0 && window.drawn.seed === 20260923)
  assert.equal(await line.locator('option').count(), 7)
  await style.selectOption('mint')
  await line.selectOption('1')
  await layout.selectOption('center')
  await camera.selectOption('orbitDrift')
  const palette = group.getByRole('switch').first()
  await help(t('自定义配色', 'Custom palette'))
  assert.equal(await palette.isChecked(), false)
  await palette.click()
  const colors = group.locator('.color-trigger')
  assert.equal(await colors.count(), 4)
  await colors.first().click()
  const hex = w.getByLabel('HEX', { exact: true })
  await hex.fill('#529abc')
  await hex.press('Enter')
  await hex.waitFor({ state: 'hidden' })
  await engine.waitForFunction(() => window.drawn?.colors.bg.toLowerCase() === '#529abc')
  await checkCards(7)
  await palette.scrollIntoViewIfNeeded()
  await snap('arrangement')
  const switches = group.getByRole('switch')
  assert.equal(await switches.count(), 10)
  for (const item of (await switches.all()).slice(1)) {
    const original = await item.isChecked()
    await item.click()
    assert.equal(await item.isChecked(), !original)
  }
  const ranges = group.locator('input[type=range]')
  assert.equal(await ranges.count(), 6)
  for (const item of await ranges.all()) {
    const original = Number(await item.inputValue())
    await item.press('ArrowLeft')
    assert.equal(Number(await item.inputValue()), original - 1)
  }
  await choices.nth(4).selectOption('1080')
  await choices.nth(5).selectOption('30')
  await generate.click()
  await engine.waitForFunction(() => window.drawn?.seed === 20260924 && window.lastShot?.frameCap === 30)
  const actual = await engine.evaluate(() => {
    const p = window.drawn
    return [p.style, p.overrides[1], p.colors.enabled, p.unify, p.typo, p.fx.motion, p.fx.texture, p.fx.flash,
      window.lastShot.viewport.renderShort, window.lastShot.frameCap]
  })
  assert.deepEqual(actual, ['mint', { layout: 'center', cam: 'orbitDrift' }, true, true, false, 0.69, 0.59, false, 1080, 30])
  await toggle.click()
  await style.waitFor({ state: 'hidden' })
  await back('kinetic')
  await edit('kinetic').click()
  await toggle.click()
  assert.equal(await style.inputValue(), 'mint')
  await line.selectOption('1')
  assert.equal(await camera.inputValue(), 'orbitDrift')
  console.log('操作台、编排、逐句镜头、配色、特效、质量、原引擎计算与重开通过')
  await play(1)
  await controls.locator('.lm-creative-toggle[aria-expanded=false]').waitFor()
  await toggle.click()
  assert.equal(await style.inputValue(), 'noir')
  await style.selectOption('paper')
  await play(0)
  await controls.locator('.lm-creative-toggle[aria-expanded=false]').waitFor()
  await toggle.click()
  assert.equal(await style.inputValue(), 'mint')
  const reset = row(t('重置本曲编排', 'Reset arrangement')).locator('button:not(.setting-info)')
  const opened = controls.locator('.lm-creative > .reveal-block')
  async function readyForAction(button) {
    await opened.evaluate(async panel => {
      await Promise.allSettled(panel.getAnimations().map(a => a.finished))
    })
    await button.scrollIntoViewIfNeeded()
    await button.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  }
  await readyForAction(reset)
  await reset.click()
  await reset.filter({ hasText: t('确认重置', 'Confirm reset') }).waitFor()
  // 模拟预览子帧启动时没有下一个目标的失焦。重置须保持在确认状态，随后按 Esc 只能取消确认。
  await reset.evaluate(button => button.blur())
  await reset.filter({ hasText: t('确认重置', 'Confirm reset') }).and(controls.locator(':focus')).waitFor()
  await w.keyboard.press('Escape')
  assert.equal(await style.inputValue(), 'mint')
  await reset.filter({ hasText: t('重置', 'Reset') }).filter({ hasNotText: t('确认', 'Confirm') }).waitFor()
  await reset.click()
  await reset.filter({ hasText: t('确认重置', 'Confirm reset') }).waitFor()
  await reset.click()
  assert.equal(await style.inputValue(), 'noir')
  await play(1)
  await controls.locator('.lm-creative-toggle[aria-expanded=false]').waitFor()
  await toggle.click()
  assert.equal(await style.inputValue(), 'paper')
  const clear = row(t('模组数据', 'Mod data')).locator('button:not(.setting-info)')
  // 展开中的操作台会推动下方卡片。先等展开动画完成，再分别命中清除和确认按钮。
  await readyForAction(clear)
  await clear.click()
  await clear.filter({ hasText: t('确认清除', 'Confirm') }).press('Shift+Tab')
  await clear.filter({ hasNotText: t('确认清除', 'Confirm') }).waitFor()
  await clear.click()
  await clear.filter({ hasText: t('确认清除', 'Confirm') }).click()
  await controls.locator('[data-storage=data]').filter({ hasText: /^0 B/ }).waitFor()
  await controls.locator('.lm-creative-toggle[aria-expanded=false]').waitFor()
  // 不先滚回上方或重新打开面板，直接检查用户停留的视口，避免自动滚动掩盖空白。
  const inspector = controls.locator('.lm-inspector')
  const measure = () => inspector.evaluate(root => ({
    viewport: root.getBoundingClientRect().bottom,
    last: root.lastElementChild.getBoundingClientRect().bottom,
    button: root.querySelector('[data-storage=data]').getBoundingClientRect().bottom,
    scroll: root.scrollTop
  }))
  const immediate = await measure()
  // 退场结束后再量一次。不能只在旧操作台仍占高度时检查，也不能用截图的自动滚动纠正位置。
  await inspector.evaluate(async root => {
    const animations = root.getAnimations({ subtree: true }).filter(a => Number.isFinite(a.effect?.getComputedTiming().endTime))
    await Promise.allSettled(animations.map(a => a.finished))
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  })
  const settled = await measure()
  for (const geometry of [immediate, settled]) {
    assert.ok(geometry.button > 0 && geometry.button <= geometry.viewport &&
      (!geometry.scroll || geometry.last >= geometry.viewport - 36), JSON.stringify(geometry))
  }
  console.log('清除后未再滚动的视口', { immediate, settled })
  await snap('cleared')
  await toggle.click()
  assert.equal(await style.inputValue(), 'noir')
  assert.deepEqual(errors, [])
  console.log('切歌隔离、切回恢复、取消、单曲重置和整库清除通过')
} finally {
  await app.close()
}
