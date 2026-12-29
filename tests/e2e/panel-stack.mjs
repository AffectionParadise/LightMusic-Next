import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { guideWave } from '../helpers/guide-wave.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-panels-'))
const prefs = {
  autoCheckUpdates: false,
  autoResume: false,
  onlineLyrics: false,
  hotSearch: false,
  suggest: false,
  followOS: false,
  language: 'zh',
  appearanceMode: 'dark'
}
const track = {
  id: 'KG-stack',
  title: '窗口测试',
  artist: '测试',
  album: '',
  source: 'KG',
  format: 'KG',
  duration: 240,
  remote: { id: 'stack' }
}
const local = {
  id: 'a'.repeat(64),
  title: '本地窗口测试',
  artist: '测试',
  path: join(profile.path, 'Fixture.wav'),
  filename: 'Fixture.wav',
  format: 'WAV',
  duration: 2
}
writeFileSync(local.path, guideWave(local.duration))
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    prefs,
    lists: [{ id: 'local', title: '本地音乐', kind: 'local', ids: [local.id] }],
    data: { [track.id]: track, [local.id]: local },
    queue: [{ key: 'test', id: track.id }],
    current: 'test'
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
try {
  const w = await app.firstWindow()
  const win = await app.browserWindow(w)
  w.setDefaultTimeout(7000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
  // 仅验证打开工具，不连接外部音源。
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', () => ({ items: [], songs: [], more: false }))
    ipcMain.removeHandler('find-sources')
    ipcMain.handle('find-sources', () => [])
  })
  const open = (name) => win.evaluate((b, n) => b.webContents.send('track-tool', n), name)
  const esc = () => w.keyboard.press('Escape')
  const settings = w.locator('.backdrop.settings')
  const show = async (tab) => {
    await open('settings:' + tab)
    await settings.locator('.pref-page[data-page="' + tab + '"]').waitFor()
  }

  const active = w.locator('.popup-layer:not([inert]) > .backdrop:not([inert])')
  const closeAll = async () => {
    await esc()
    await w.locator('.backdrop').first().waitFor({ state: 'detached' })
  }
  async function nested(tab, selector, child, close) {
    await show(tab)
    const button = settings.locator('.pref-page').locator(selector).first()
    const parent = await settings.locator('.pref-page').elementHandle()
    await button.scrollIntoViewIfNeeded()
    await button.focus()
    const scroll = await parent.evaluate((p) => p.scrollTop)
    await button.click()
    const layer = w.locator(child)
    await layer.waitFor()
    assert.ok(
      await parent.evaluate((p) => p.isConnected && !!p.closest('[inert]')),
      tab + ' 打开子窗口应保留并隔离原设置页'
    )
    assert.equal(await active.count(), 1)
    assert.ok(
      await layer.evaluate((el) => {
        const dialog = el.querySelector('[role=dialog]')
        const box = dialog.getBoundingClientRect()
        return (
          dialog.contains(document.activeElement) &&
          dialog.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
        )
      }),
      tab + ' 焦点或鼠标没有落在子窗口'
    )
    await w.keyboard.press('Shift+Tab')
    assert.ok(await layer.evaluate((el) => el.contains(document.activeElement)), tab + ' 反向 Tab 穿透')
    if (close === 'outside') await layer.click({ position: { x: 3, y: 3 } })
    else if (close === 'button')
      await layer.getByRole('button', { name: '关闭', exact: true }).first().click()
    else if (close === 'done') await layer.getByRole('button', { name: '完成', exact: true }).click()
    else {
      await w.keyboard.down('Escape')
      await w.keyboard.down('Escape')
      await w.keyboard.up('Escape')
    }
    await layer.waitFor({ state: 'detached' })
    assert.ok(
      await parent.evaluate((p) => p.isConnected && !p.closest('[inert]')),
      tab + ' 返回时原设置页已丢失或不可交互'
    )
    assert.ok(await button.evaluate((el) => el === document.activeElement), tab + ' 未归还触发焦点')
    const after = await parent.evaluate((p) => p.scrollTop)
    assert.ok(Math.abs(after - scroll) < 2, tab + ' 设置滚动位置变化 ' + scroll + ' -> ' + after)
    await closeAll()
    console.log('PASS', tab, child, close)
  }
  await nested('output', '.link:has-text("音效与均衡器")', '.backdrop.effects', 'escape')
  await nested('appearance', '.link:has-text("频谱设置")', '.backdrop.spectrum', 'done')
  await nested('themes', '.link:has-text("选择与编辑主题")', '.backdrop.theme', 'button')
  await nested('lyrics', '.style-tune-current', '.backdrop.style', 'outside')
  await nested('sources', '.source-config-entry', '.backdrop:has(> .source-config-dialog)', 'escape')
  await nested(
    'developer',
    '[data-recording=runtime] .dev-toolbar button',
    '.backdrop.dev-overlay',
    'escape'
  )
  await nested('connections', 'button:has([data-icon="homeLibrary"])', '.backdrop.media-layer', 'outside')
  await nested(
    'playback',
    'button:has([data-icon="videoSearch"])',
    '.backdrop:has(> .song-tools)',
    'escape'
  )

  await open('info')
  const info = w.locator('.backdrop.info')
  const trigger = info.getByRole('button', { name: '手动换源' })
  await trigger.click()
  const choose = w.locator('.backdrop.sourceChoice')
  await choose.waitFor()
  assert.ok(await info.evaluate((el) => el.inert))
  await choose.getByRole('button', { name: '取消', exact: true }).click()
  await choose.waitFor({ state: 'detached' })
  assert.ok(await trigger.evaluate((el) => document.activeElement === el))
  await closeAll()
  console.log('PASS 音频信息 → 手动换源 → 原音频信息')

  // 本地曲库对话框通过独立入口挂载，检查上层窗口的可见顺序和原资料页的表单状态。
  await w.locator('aside .nav[aria-label="本地音乐"]').click()
  const care = w.locator('.backdrop.music-dialog')
  const visit = async (name, selector, parent = care) => {
    const link = parent.getByRole('button', { name, exact: true })
    const original = await link.elementHandle()
    await link.click()
    const child = w.locator(selector)
    await child.waitFor()
    assert.ok(await original.evaluate((el) => el.isConnected && !!el.closest('[inert]')), name)
    assert.equal(await active.count(), 1)
    assert.ok(
      await child.evaluate((el) => {
        const box = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
      }),
      name + ' 上层窗口被遮挡'
    )
    await w.keyboard.down('Escape')
    await w.keyboard.down('Escape')
    await w.keyboard.up('Escape')
    await child.waitFor({ state: 'detached' })
    assert.ok(await original.evaluate((el) => document.activeElement === el), name + ' 焦点未恢复')
  }
  await w.getByRole('button', { name: '曲库维护', exact: true }).click()
  await visit('目录与扫描', '.backdrop.settings')
  await closeAll()
  await w.locator('.local-music [data-track]').first().click({ button: 'right' })
  await w.getByRole('menuitem', { name: '音乐资料与维护' }).click()
  const checkbox = care.locator('.music-checks input').first()
  const original = await checkbox.isChecked()
  await care.locator('.music-checks label').first().click()
  await visit('衔接与响度', '.backdrop.settings')
  await visit('音频信号链路', '.backdrop.settings')
  await visit('编辑文件标签', '.tag-editor')
  assert.equal(await checkbox.isChecked(), !original)
  await closeAll()
  console.log('PASS 曲库维护 → 设置、音乐资料 → 播放与信号链路、编辑文件标签')

  await open('guide')
  const guide = w.locator('.backdrop.guide')
  await guide.locator('summary').filter({ hasText: '常用快捷键' }).click()
  await visit('快捷键设置', '.backdrop.settings', guide)
  assert.ok(await guide.locator('details[open]').count())
  await closeAll()
  console.log('PASS 使用引导 → 快捷键设置 → 展开的快捷键列表')

  await win.evaluate((b) => b.setContentSize(690, 490))
  await w.evaluate(() =>
    window.light.send({
      type: 'settings',
      patch: { language: 'en', reduce: true, appearanceMode: 'light' }
    })
  )
  await w.locator('main.light').waitFor()
  await nested('output', '.link:has-text("Effects & equalizer")', '.backdrop.effects', 'outside')
  assert.deepEqual(errors, [])
} finally {
  await app.close()
  profile.remove()
}
