// 逐项检查当前版本可见和已挂载的说明，以及收起时仍保留在文档中的进阶行。
// Electron 的真实指针、焦点和保存操作另由 folia-controls、folia-creative 和 studio-motion 覆盖。
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import catalog from '../../src/shared/catalog.json' with { type: 'json' }

using profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-help-'))
const en = process.argv.includes('--english')
const t = (zh, english) => en ? english : zh
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data: {}, lists: [], prefs: {
    language: t('zh', 'en'), autoCheckUpdates: false, onlineLyrics: false, hotSearch: false
  }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })

async function inspect(root, { en, reference }) {
  const problems = []
  const rows = [...root.querySelectorAll('.st-row,.lm-tune-words')]
  const ids = new Set()
  const values = () => JSON.stringify([...root.querySelectorAll('input,select,textarea')].map(el => [el.value, el.checked]))
  const before = values()
  const entries = []
  for (const row of rows) {
    const buttons = row.querySelectorAll('button.setting-info')
    const title = row.querySelector('span[id$="_label"],.lm-field > .truncate,.lm-words-label > label')?.textContent
    // 显存警告是纯通知，没有设置项。
    if (!title && !row.querySelector('button,input,select,textarea')) continue
    if (!title || buttons.length !== 1) {
      problems.push(['标题或按钮', title, buttons.length])
      continue
    }
    const button = buttons[0]
    const id = button.getAttribute('aria-controls')
    const details = document.getElementById(id)
    if (!details || ids.has(id) || !row.contains(details) || button.closest('label') ||
        !button.getAttribute('aria-label')?.includes(title) || button.getAttribute('aria-expanded') !== 'false') {
      problems.push(['说明关联', title])
      continue
    }
    ids.add(id)
    if (row.clientWidth > 0 && row.scrollWidth > row.clientWidth + 1) problems.push(['参数越界', title])
    if (button.clientWidth > 0) {
      const icon = button.querySelector('svg')
      const size = [button.offsetWidth, button.offsetHeight, getComputedStyle(icon).width, getComputedStyle(button).cursor]
      if (size.join() !== reference.join()) problems.push(['按钮规格', title, size])
    }
    entries.push({ title, button, details })
  }
  for (const caption of root.querySelectorAll('[role=radio] > .truncate,.lm-field > .truncate')) {
    if (caption.clientWidth && caption.scrollWidth > caption.clientWidth + 1)
      problems.push(['标题截断', caption.innerText])
    if (caption.innerText === 'Rectangular' && caption.clientHeight > parseFloat(getComputedStyle(caption).lineHeight) + 1)
      problems.push(['窄窗单词断行', caption.innerText])
  }
  // 在同一个渲染批次调用各行独立的展开事件，核对每个按钮对应自己的说明且不会触发表单。
  const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  for (const { button } of entries) button.click()
  await paint()
  for (const { title, button, details } of entries) {
    const note = details.textContent.trim()
    if (!note || note === title || button.getAttribute('aria-expanded') !== 'true' ||
        details.getAttribute('aria-hidden') !== 'false' ||
        /^(可在这里预览「|Preview changes to |Choices for )/.test(note) ||
        en && /[\u4e00-\u9fff]/.test(note)) problems.push(['说明缺失或未本地化', title, note])
    if (details.clientWidth && details.scrollWidth > details.clientWidth + 1) problems.push(['说明越界', title])
    button.click()
  }
  await paint()
  for (const { title, button, details } of entries) {
    if (button.getAttribute('aria-expanded') !== 'false' || details.getAttribute('aria-hidden') !== 'true')
      problems.push(['说明未收起', title])
  }
  if (before !== values()) problems.push(['说明改动了参数'])
  return { count: entries.length, mod: root.querySelectorAll('.lm-field').length, problems }
}

try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(12000)
  if (en) await (await app.browserWindow(w)).evaluate(win => win.setContentSize(734, 564))
  await w.locator('main').waitFor()
  await w.keyboard.press('Escape')
  const click = name => w.getByRole('button', { name, exact: true }).first().click()
  await click(t('设置', 'Settings'))
  const info = w.locator('.pref-page button.setting-info:visible').first()
  await info.waitFor()
  const reference = await info.evaluate(el => [
    el.offsetWidth, el.offsetHeight, getComputedStyle(el.querySelector('svg')).width, getComputedStyle(el).cursor
  ])
  await info.press('Space')
  assert.equal(await info.getAttribute('aria-expanded'), 'true')
  await info.press('Enter')
  assert.equal(await info.getAttribute('aria-expanded'), 'false')
  await w.keyboard.press('Escape')
  await info.waitFor({ state: 'hidden' })
  await click(t('歌词选项', 'Lyric options'))
  await w.getByRole('menuitem', { name: t('歌词样式', 'Lyric style') }).click()
  const requested = process.argv.slice(2).filter(s => !s.startsWith('--'))
  const modes = requested.length ? requested : catalog.styles.map(s => s.id)
  const results = {}
  const failures = []
  for (const mode of modes) {
    const edit = w.locator('[data-edit="' + mode + '"]')
    await edit.click()
    const editor = w.locator('.fx-parameters iframe[data-ready]')
    await editor.waitFor()
    const host = await (await editor.elementHandle()).contentFrame()
    const inspector = host.locator('.lm-inspector')
    await inspector.waitFor()
    if (mode === 'mod:visualizer-kinetic:kinetic') {
      await host.locator('.lm-creative-toggle').waitFor()
      const search = w.locator('.fx-finder input')
      await search.fill(t('本行运镜', 'Camera move'))
      await host.locator('.lm-creative [data-found] select').waitFor()
      await search.fill('')
      await host.locator('.lm-creative [role=switch]').first().click()
      await host.locator('.lm-creative .color-trigger').last().waitFor()
    }
    if (mode === 'diorama') {
      for (const item of await host.locator('span[id] button[aria-expanded]').all()) await item.click()
      await host.locator('.st-row[data-sub]').first().waitFor()
    }
    const result = await inspector.evaluate(inspect, { en, reference })
    results[mode] = result
    if (!result.count || result.problems.length) failures.push({ mode, ...result })
    console.log(mode, result.count, result.problems.length)
    if (shots && ['monet', 'mod:lizi-702-pixel-odyssey:stage', 'mod:visualizer-prompt:prompt', 'mod:visualizer-kinetic:kinetic'].includes(mode)) {
      const target = mode === 'monet' ? host.locator('[role=radio]').first() : host.locator('.setting-info').nth(2)
      await target.evaluate(el => el.scrollIntoView({ block: 'center' }))
      if (mode !== 'monet') await target.click()
      await w.waitForTimeout(320)
      await editor.screenshot({ path: join(shots, 'help-' + (mode.split(':')[1] ?? mode) + '-' + t('zh', 'en') + '.png') })
    }
    await w.locator('.fx-back').click()
    await edit.waitFor()
  }
  if (shots) writeFileSync(join(shots, 'help-' + t('zh', 'en') + '.json'), JSON.stringify(results, null, 2))
  assert.deepEqual(failures, [])
  const counts = Object.values(results)
  console.log(t('中文', 'English'), counts.length, counts.reduce((n, r) => n + r.count, 0), counts.reduce((n, r) => n + r.mod, 0))
} finally {
  await app.close()
}
