import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

import { projectArtwork, verifySheet, verifyLabels } from '../helpers/icon-inventory.mjs'

const out = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/icons')
mkdirSync(out, { recursive: true })
const { icons, labels } = projectArtwork()
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio'],
  env: {
    ...process.env,
    LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'lm-icons-')),
    LIGHTMUSIC_TEST_WINDOWS: 'hidden'
  }
})
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  w.setDefaultTimeout(5000)
  const verifyIcon = async (role, name, icon) => {
    const control = w.getByRole(role, { name, exact: true }).first()
    const glyph = control.locator('[data-icon="' + icon + '"]')
    await glyph.waitFor()
    assert.notEqual(await glyph.evaluate((el) => getComputedStyle(el).maskImage), 'none', name)
  }
  await w.getByRole('button', { name: '主菜单', exact: true }).click()
  for (const [label, glyph] of [
    ['命令面板', 'commandPalette'],
    ['家庭媒体库', 'homeLibrary'],
    ['播客订阅', 'podcast'],
    ['添加文件夹', 'addFolder'],
    ['频谱设置', 'spectrum'],
    ['检查更新', 'updateApp']
  ]) {
    await verifyIcon('menuitem', label, glyph)
  }
  await w.keyboard.press('Escape')
  for (const showTabText of [true, false]) {
    await w.evaluate((showTabText) => window.light.send({ type: 'settings', patch: { showTabText } }), showTabText)
    await w.locator(showTabText ? 'aside:not(.icons-only)' : 'aside.icons-only').waitFor()
    const create = w.getByRole('button', { name: '新建歌单', exact: true })
    await verifyIcon('button', '新建歌单', 'newPlaylist')
    await create.hover()
    const margin = await create.evaluate(async (button) => {
      const icon = button.querySelector('[data-icon]')
      await Promise.all(icon.getAnimations().map((animation) => animation.finished))
      const box = button.getBoundingClientRect()
      const glyph = icon.getBoundingClientRect()
      return Math.min(glyph.left - box.left, glyph.top - box.top, box.bottom - glyph.bottom, box.right - glyph.right)
    })
    assert.ok(margin >= 5, 'Insufficient new playlist hover inset: ' + margin)
    await create.screenshot({ path: join(out, showTabText ? 'playlist-hover.png' : 'playlist-icons-only.png') })
    await create.click()
    await w.getByRole('textbox', { name: '歌单名称', exact: true }).waitFor()
    await w.keyboard.press('Escape')
    await w.locator('input.name').waitFor({ state: 'hidden' })
  }
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { showTabText: true } }))
  await verifyIcon('button', '音效', 'effects')
  await w.locator('footer .queue-trigger').click()
  await w.getByRole('button', { name: '整理队列', exact: true }).click()
  await verifyIcon('menuitem', '反选队列', 'invertSelection')
  await verifyIcon('menuitem', '队列另存为歌单', 'saveQueue')
  await w.keyboard.press('Escape')
  await w.getByRole('button', { name: '关闭队列', exact: true }).click()
  await w.getByRole('button', { name: '音效', exact: true }).click()
  await w.locator('.studio-tabs').waitFor()
  const tabs = w.locator('.studio-tabs button')
  const actual = await tabs.evaluateAll((buttons) =>
    buttons.map((button) => [button.dataset.page, button.querySelector('[data-icon]')?.dataset.icon])
  )
  assert.deepEqual(Object.fromEntries(actual), {
    scenes: 'soundScenes', acoustics: 'acousticFit', equalizer: 'eqGraphic', space: 'spatial',
    dynamics: 'dynamics', viper: 'viperFx', saved: 'fxPreset'
  })
  await w.locator('.studio-tabs button[data-page="scenes"]').click()
  for (const [key, icon] of [['deep', 'bassScene'], ['silk', 'chinaScene'], ['cinema', 'cinemaScene']])
    await w.locator('[data-scene="' + key + '"] [data-icon="' + icon + '"]').waitFor()
  await w.locator('.studio-close').click()
  const windowEvent = (event) =>
    app.evaluate(({ BrowserWindow }, name) => {
      BrowserWindow.getAllWindows()
        .find((win) => win.webContents.getURL().endsWith('#main'))
        .emit(name)
    }, event)
  await windowEvent('maximize')
  await verifyIcon('button', '还原窗口', 'restoreWindow')
  await windowEvent('unmaximize')
  await verifyIcon('button', '最大化', 'maximize')
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .setContentSize(1200, 800)
  })
  await verifyLabels(w, labels)
  // The alpha mask is independent of the theme. Compare all pages in one browser-side map.
  const signatures = await w.evaluateHandle(() => new Map())
  for (const [prefix, group] of [
    ['action-icons', icons]
  ]) {
    for (const [suffix, bg, fg] of [
      ['', '#f8fafc', '#182134'],
      ['-dark', '#151b24', '#eaf2fc'],
      ['-custom', 'linear-gradient(110deg, #253950, #453753)', '#f3e7ca']
    ]) {
      const count = await verifySheet(w, out, prefix + suffix, group, bg, fg, suffix ? null : signatures)
      assert.equal(count, group.length)
    }
  }
  await signatures.dispose()
  console.log(
    'PASS',
    icons.length,
    'project icons,',
    'at 16/24/32 px on 3 surfaces,',
    labels.length,
    'identity assets decoded'
  )
} finally {
  await app.close()
}
