import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { iconInventory, verifySheet, verifyLabels } from '../helpers/icon-inventory.mjs'

const out = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/icons')
mkdirSync(out, { recursive: true })
const { icons, library, labels } = iconInventory()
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
  const primary = w.locator('.playback-bar .play')
  await primary.locator('[data-icon="playSolid"]').waitFor()
  assert.equal(await primary.getAttribute('aria-label'), '播放')
  await primary.screenshot({ path: join(out, 'primary-play.png'), animations: 'disabled' })
  const transport = w.locator('.playback-bar [data-group="transport"]')
  await verifyIcon('button', '上一首', 'previousSolid')
  await verifyIcon('button', '下一首', 'nextSolid')
  await transport.screenshot({ path: join(out, 'transport.png'), animations: 'disabled' })
  await w.getByRole('button', { name: '主菜单', exact: true }).click()
  for (const [label, glyph] of [
    ['命令面板', 'commandPalette'],
    ['家庭媒体库', 'homeLibrary'],
    ['播客订阅', 'podcast'],
    ['添加文件夹', 'addFolder'],
    ['频谱设置', 'spectrum'],
    ['捐赠', 'donate'],
    ['检查更新', 'updateApp']
  ]) {
    await verifyIcon('menuitem', label, glyph)
  }
  await w.keyboard.press('Escape')
  for (const showTabText of [true, false]) {
    await w.evaluate((showTabText) => window.light.send({ type: 'settings', patch: { showTabText } }), showTabText)
    await w.locator(showTabText ? 'aside:not(.icons-only)' : 'aside.icons-only').waitFor()
    await verifyIcon('button', '登录音源', 'sourceLogin')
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
  await verifyIcon('menuitem', '定位当前曲目', 'locatePlaying')
  await verifyIcon('menuitem', '反选队列', 'invertSelection')
  await verifyIcon('menuitem', '队列倒序', 'reverse')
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
    scenes: 'soundScenes',
    acoustics: 'acousticFit',
    equalizer: 'eqGraphic',
    space: 'spatial',
    dynamics: 'dynamics',
    viper: 'viperFx',
    saved: 'fxPreset'
  })
  await w.locator('.studio-tabs button[data-page="scenes"]').click()
  for (const [key, icon] of [
    ['deep', 'bassScene'],
    ['silk', 'chinaScene'],
    ['cinema', 'cinemaScene']
  ])
    await w.locator('[data-scene="' + key + '"] [data-icon="' + icon + '"]').waitFor()
  await w.locator('.studio-close').click()
  await w.getByRole('button', { name: '主菜单', exact: true }).click()
  await w.getByRole('menuitem', { name: '命令面板', exact: true }).click()
  const commands = w.locator('dialog.command-palette [data-command]')
  await commands.first().waitFor()
  const rows = await commands.evaluateAll((items) =>
    items.map((el) => {
      const icon = el.querySelector('[data-icon]')
      return {
        command: el.dataset.command,
        label: el.querySelector('.command-label').textContent,
        icon: icon && getComputedStyle(icon).maskImage !== 'none' ? icon.dataset.icon : null
      }
    })
  )
  for (const row of rows) assert.ok(row.icon, 'Missing command glyph: ' + row.command)
  const byId = Object.fromEntries(rows.map((row) => [row.command, row.icon]))
  assert.deepEqual([byId.previous, byId.toggle, byId.next], ['previous', 'play', 'next'])
  for (const group of [
    ['playPlaylist', 'playLater', 'playSelected', 'playVisible'],
    ['onlineLyrics', 'onlineLyricsFirst', 'localLyricsFirst'],
    ['miniTop', 'deskTop'],
    ['lyricLarger', 'deskLarger', 'zoomIn'],
    ['sortAscending', 'sortDescending', 'sortDirection', 'sort-name'],
    ['like', 'likeSelected', 'liked'],
    ['jot', 'jotSelected', 'scratchpad', 'unjot'],
    ['style', 'visualizer', 'theme', 'colorTheme'],
    ['appendSelected', 'enqueueVisible', 'enqueuePlaylist', 'queueEnd'],
    ['insertSelected', 'insertVisible', 'insertPlaylist', 'queueNext'],
    ['clearQueue', 'clearUpcoming', 'queueRemove', 'removeSelected'],
    ['settings', 'reduce', 'compact', 'powerSave', 'settingsFind'],
    ['quality', 'preferLossless', 'autoUpgrade', 'autoSwitch', 'sourceChoice'],
    ['linkedMv', 'downloadMv', 'videoFit', 'videoFocus', 'videoOnly'],
    ['loopStart', 'loopEnd', 'clearLoop', 'repeatLine'],
    ['gapless', 'crossfade', 'autoMix', 'normalTransition'],
    ['loadCaption', 'loadSecondary', 'embeddedCaptions', 'captionsOff'],
    ['captionEarlier', 'captionLater', 'captionReset'],
    ['queueNext', 'queueEnd', 'undo', 'redoQueue'],
    ['importTheme', 'exportTheme', 'theme', 'appearance'],
    ['charts', 'playlists', 'albums', 'artists', 'radios', 'mvTop', 'annual']
  ]) {
    const keys = group.map((id) => byId[id])
    assert.ok(keys.every(Boolean), 'Missing command: ' + group.filter((id) => !byId[id]))
    assert.equal(new Set(keys).size, group.length, 'Ambiguous icons: ' + group)
  }
  // Different values for a single setting share one visual operation. Keep the
  // complete ID list in the report so a new ambiguous reuse can be reviewed.
  const owners = new Map()
  for (const { command, icon } of rows) {
    const operation =
      command === 'toggle'
        ? icon
        : /^(visualizer|theme|eq|sort|quality)-/.test(command) && command !== 'sort-default'
          ? command.split('-')[0] + '-value'
          : /^export(Lrc|Srt|Vtt|Ass)$/.test(command)
            ? 'exportTranscript'
            : command.startsWith('replaygain')
              ? 'replaygain'
              : command
    if (owners.has(icon)) assert.equal(owners.get(icon), operation, 'Shared command icon: ' + icon)
    owners.set(icon, operation)
  }
  writeFileSync(join(out, 'command-icons.json'), JSON.stringify(rows, null, 2))
  const mark = commands.locator('[data-icon="pinned"]')
  await verifyIcon('button', '置顶命令', 'pin')
  await w.getByRole('button', { name: '置顶命令', exact: true }).click()
  await mark.waitFor()
  assert.equal(await mark.getAttribute('aria-label'), '已置顶')
  await verifyIcon('button', '取消置顶', 'unpin')
  await w.getByRole('button', { name: '取消置顶', exact: true }).click()
  await mark.waitFor({ state: 'detached' })
  console.log('PASS transport, outline commands and pinned status')
  await w.keyboard.press('Escape')
  await w.locator('dialog.command-palette').waitFor({ state: 'hidden' })
  await w.locator('header [data-icon="settings"]').first().click()
  const pages = w.locator('.pref-side nav button[data-page]')
  await pages.first().waitFor()
  const nav = await pages.evaluateAll((items) =>
    items.map((el) => [el.dataset.page, el.querySelector('[data-icon]')?.dataset.icon])
  )
  assert.ok(nav.length && nav.every(([, key]) => key))
  assert.equal(new Set(nav.map(([, key]) => key)).size, nav.length)
  for (const [page, key] of nav) assert.equal(byId['settings-' + page], key, page)
  console.log('PASS', rows.length, 'command entries and', nav.length, 'settings pages')
  await w.locator('.pref-side nav button[data-page="about"]').click()
  const aboutLogo = await w.locator('.about-heading img').evaluate(async (img) => {
    await img.decode()
    return img.currentSrc
  })
  assert.equal(aboutLogo, await w.locator('.launch-logo').evaluate((img) => img.src))
  await w.keyboard.press('Escape')
  await pages.first().waitFor({ state: 'hidden' })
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
  // Top-layer control hints otherwise cover the sample grid even after it replaces the page.
  await w.mouse.move(1, 1)
  await w.locator('[role="tooltip"]:visible').first().waitFor({state:'hidden'})
  // The alpha mask is independent of the theme. Compare both libraries in one browser-side map.
  const signatures = await w.evaluateHandle(() => new Map())
  for (const [prefix, group] of [
    ['action-icons', icons],
    ['lucide', library]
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
    library.length,
    'Lucide icons at 16/24/32 px on 3 surfaces,',
    labels.length,
    'identity assets decoded'
  )
} finally {
  await app.close()
}
