import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import { readFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const out = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/icons')
mkdirSync(out, { recursive: true })
const controls = resolve('src/renderer/src/ui/Controls.tsx')
const source = readFileSync(controls, 'utf8')
const icons = [...source.matchAll(/import (\w+) from '([^']+\.svg)\?inline'/g)].map(([, name, path]) => {
  const bytes = readFileSync(resolve(dirname(controls), path))
  return { name, src: 'data:image/svg+xml;base64,' + bytes.toString('base64') }
})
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
  const results = await w.evaluate(async (icons) => {
    const sheet = document.createElement('div')
    sheet.style.cssText =
      'position:absolute;z-index:100000;inset:0;background:white;display:grid;grid-template-columns:repeat(10,1fr);grid-auto-rows:68px;align-content:start;color:#182134'
    document.body.append(sheet)
    return Promise.all(
      icons.map(async ({ name, src }) => {
        const item = document.createElement('div')
        item.style.cssText =
          'display:flex;align-items:center;justify-content:center;flex-direction:column;gap:5px;font:12px sans-serif'
        const i = document.createElement('i')
        i.style.cssText =
          'background:currentColor;mask:url(' + src + ') center /contain no-repeat;width:26px;height:26px'
        item.append(i, name)
        sheet.append(item)
        const img = new Image()
        img.src = src
        await img.decode()
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, 16, 16)
        const small = ctx.getImageData(0, 0, 16, 16).data.filter((_, j) => j % 4 === 3)
        ctx.clearRect(0, 0, 24, 24)
        ctx.drawImage(img, 0, 0, 24, 24)
        const pixels = ctx.getImageData(0, 0, 24, 24).data.filter((_, j) => j % 4 === 3)
        const area = pixels.reduce((a, v) => a + v / 255, 0)
        return { name, area, small: small.reduce((a, v) => a + v / 255, 0), signature: pixels.join(',') }
      })
    )
  }, icons)
  const height = Math.ceil(icons.length / 10) * 68
  await app.evaluate(
    ({ BrowserWindow }, height) =>
      BrowserWindow.getAllWindows()
        .find((win) => win.webContents.getURL().endsWith('#main'))
        .setContentSize(1120, height),
    height
  )
  await w.waitForTimeout(350)
  await w.screenshot({ path: join(out, 'action-icons.png'), scale: 'css' })
  const drawn = new Map()
  for (const { name, area, small, signature } of results) {
    assert(small > 4 && small < 235, name + ' unreadable at 16 px')
    assert(area > 8 && area < 525, name + ' empty or completely filled')
    assert(!drawn.has(signature), name + ' duplicates ' + drawn.get(signature))
    drawn.set(signature, name)
  }
  console.log('PASS', results.length, 'SVG masks rendered at 16 and 24 px')
} finally {
  await app.close()
}
