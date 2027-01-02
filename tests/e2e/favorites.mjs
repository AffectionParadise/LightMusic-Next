import { watchHover } from '../helpers/hover-return.mjs'
// 隔离桌面验收，下列条目和音频样本均为合成数据。
import { _electron as electron } from 'playwright'
import { checkDirectoryPlay } from '../helpers/directory-play.mjs'
import assert from 'node:assert/strict'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  realpathSync,
  mkdtempSync,
  rmSync,
  rmdirSync
} from 'node:fs'
const base = realpathSync(tmpdir()),
  root = mkdtempSync(join(base, 'lm-favorites-')),
  profile = join(root, 'profile')
const listen = process.argv.includes('--listen')
const orderOnly = process.argv.includes('--order')
const desktop = process.env.LIGHTMUSIC_UI_DESKTOP
const menus = process.argv.includes('--menus')
const bulk = menus || process.argv.includes('--bulk')
const baseline = process.argv.includes('--baseline')
const scale = baseline || process.argv.includes('--scale')
const appRoot = baseline
  ? resolve(process.env.LIGHTMUSIC_FAVORITES_BASELINE || '.scratch/runs/favorites-1220/baseline')
  : resolve('.')
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: profile,
  LIGHTMUSIC_TEST_WINDOWS: listen || desktop ? 'visible' : 'hidden'
}
delete env.ELECTRON_RUN_AS_NODE
mkdirSync(profile)
const library = join(profile, 'library.json')
const sound = join(root, '清晨.wav')
function wav() {
  const bytes = 44100 * 2 * 75,
    b = Buffer.alloc(44 + bytes)
  b.write('RIFF')
  b.writeUInt32LE(36 + bytes, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(44100, 24)
  b.writeUInt32LE(88200, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(bytes, 40)
  for (let i = 0; i < bytes / 2; i++) b.writeInt16LE(Math.round(800 * Math.sin(i * 0.05)), 44 + i * 2)
  writeFileSync(sound, b)
}
wav()
const track = (id, title) => ({
  id,
  title,
  album: '四季',
  artist: '山屿',
  duration: 75,
  format: 'WAV',
  filename: title + '.wav',
  path: sound
})
const data = { v: { ...track('v', '光影'), video: true }, a: track('a', '落日列车'), b: track('b', '晨光') }
const favorites = [
  { kind: 'playlist', id: '101', name: '落日时分', by: '木木', source: 'NC' },
  { kind: 'album', id: '201', name: '清风', by: '山屿', source: 'QQ' }
]
const groups = [
  { id: 'local', kind: 'local', title: '本地音乐', ids: ['a', 'b'] },
  { id: 'liked', kind: 'collection', title: '我的收藏', ids: ['v', 'a', 'b'] }
]
if (orderOnly) {
  data.c = track('c', '雨后')
  data.d = track('d', '夜色')
  groups[0].ids = ['a', 'c', 'd']
  groups[1].ids = ['a', 'v']
}
if (menus) {
  groups.push({ id: 'check', kind: 'local', title: '菜单校验', ids: ['a', 'b'] })
  data.v2 = { ...track('v2', '星海'), video: true }
  groups[1].ids.push('v2')
}
if (bulk) {
  for (let i = 1; i <= 98; i++) {
    const id = 'p' + i
    data[id] = track(id, (i <= 6 ? '早班车' : '夜航') + i)
    groups[1].ids.push(id)
  }
  favorites[0].image = 'https://invalid.invalid/not-available.png'
  for (const kind of ['artist', 'rank', 'radio', 'user'])
    favorites.push({ kind, id: '301', name: '测试 ' + kind, by: '山屿', source: 'NC' })
}
if (scale) {
  groups[1].ids = ['a']
  for (let i = 1; i < 10000; i++) {
    const id = 't' + i
    data[id] = {
      ...track(id, '四季 ' + String(i).padStart(5, '0')),
      path: undefined,
      source: 'NC',
      remote: { id: String(i) }
    }
    groups[1].ids.push(id)
  }
  favorites.length = 0
  for (let i = 0; i < 1000; i++)
    favorites.push({
      kind: 'playlist',
      id: String(i + 100),
      name: '收藏歌单 ' + i,
      by: '北方',
      source: 'NC'
    })
}
writeFileSync(
  library,
  JSON.stringify({
    version: 1,
    data,
    lists: groups,
    favorites,
    multiSourceFavorites: true,
    prefs: {
      language: 'zh',
      followOS: false,
      autoCheckUpdates: false,
      reduce: !menus,
      rememberLibraryPage: true
    }
  })
)
let app, w
const errors = []
const launch = async () => {
  app = await electron.launch({
    args: [
      appRoot,
      '--mute-audio',
      '--disable-audio-output',
      ...(desktop === 'wayland' || desktop === 'x11' ? ['--ozone-platform=' + desktop] : []),
      ...(listen ? ['--force-renderer-accessibility'] : []),
      ...process.argv.filter((x) => x.startsWith('--force-device-scale-factor='))
    ],
    env
  })
  w = await app.firstWindow()
  w.setDefaultTimeout(8500)
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
}
const read = () => w.evaluate(() => window.light.initial())
const send = (c) => w.evaluate((c) => window.light.send(c), c)
const button = (name, where = w) => where.getByRole('button', { name, exact: true })
const page = async (title) => w.locator('aside .nav').filter({ hasText: title }).first().click()
const ids = async () => (await read()).lists.find((l) => l.id === 'liked').ids
const waitIds = async (list) =>
  w.waitForFunction(
    async (ids) =>
      JSON.stringify((await window.light.initial()).lists.find((l) => l.id === 'liked').ids) ===
      JSON.stringify(ids),
    list
  )
const manage = async (name) => {
  await button('管理收藏').click()
  await w.getByRole('menuitem', { name, exact: true }).click()
}
const category = async (name) => {
  const nav = w.locator('.favorite-tabs')
  const b = button(name, nav)
  if (await b.isVisible()) await b.click()
  else {
    await button('更多分类', nav).click()
    await w.getByRole('menuitem', { name: new RegExp('^' + name + ' · ') }).click()
  }
}
async function togglePin(row, pinned, via = 'more') {
  await row.waitFor()
  assert.equal(await row.locator('button [data-icon="pin"], button [data-icon="unpin"]').count(), 0)
  const mark = row.locator('[data-icon="pinned"][aria-label="已置顶"]')
  assert.equal(await mark.count(), Number(pinned))
  const more = row.locator('button.resource-more')
  if (via === 'context') await row.click({ button: 'right' })
  else if (via === 'shortcut') await row.locator('button').first().press('Shift+F10')
  else if (via === 'keyboard') await more.press('ArrowDown')
  else {
    await row.hover()
    await more.click()
  }
  const action = w.getByRole('menuitem', { name: pinned ? '取消置顶' : '置顶', exact: true })
  await action.locator(pinned ? '[data-icon="unpin"]' : '[data-icon="pin"]').waitFor()
  if (via === 'keyboard') {
    assert.ok(await action.evaluate((el) => el === document.activeElement))
    await w.keyboard.press('Enter')
  } else await action.click()
  await mark.waitFor({ state: pinned ? 'detached' : 'visible' })
}
const snap = async (name) => {
  if (!process.env.LIGHTMUSIC_SHOTS) return
  mkdirSync(process.env.LIGHTMUSIC_SHOTS, { recursive: true })
  await w.screenshot({ path: join(process.env.LIGHTMUSIC_SHOTS, name + '.png') })
}
async function verifyMenuIcons(menu, expected) {
  await menu.waitFor()
  const rows = await menu.getByRole('menuitem').evaluateAll((buttons) =>
    buttons.map((button) => {
      const icon = button.firstElementChild
      const label = button.querySelector(':scope > span')
      const bounds = icon?.getBoundingClientRect()
      return {
        name: button.textContent,
        icon: icon?.dataset.icon || icon?.tagName,
        visible:
          icon?.getAttribute('aria-hidden') === 'true' &&
          (icon.tagName === 'svg' || getComputedStyle(icon).maskImage !== 'none'),
        size: [bounds?.width, bounds?.height],
        start: label?.getBoundingClientRect().left,
        clipped: !label || label.scrollWidth > label.clientWidth + 1
      }
    })
  )
  if (expected)
    assert.deepEqual(
      rows.map((row) => row.icon),
      expected
    )
  assert.ok(rows.length)
  for (const row of rows) {
    assert.ok(row.visible, row.name)
    assert.deepEqual(row.size, [17, 17], row.name)
    assert.equal(row.start, rows[0].start, row.name)
    assert.equal(row.clipped, false, row.name)
  }
  assert.ok(await menu.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
}
async function inspectActions(expected, shot, en = false) {
  const name = en ? 'Manage favorites' : '管理收藏'
  const trigger = button(name)
  await trigger.click()
  const menu = w.getByRole('menu', { name, exact: true })
  await verifyMenuIcons(menu, expected)
  if (shot === 'favorites-actions')
    assert.ok(await menu.evaluate((el) => innerHeight < 720 || el.scrollHeight <= el.clientHeight + 1))
  if (shot && process.env.LIGHTMUSIC_SHOTS)
    await menu.screenshot({
      path: join(process.env.LIGHTMUSIC_SHOTS, shot + '.png'),
      animations: 'disabled'
    })
  if (en) {
    await w.keyboard.press('End')
    assert.ok(
      await menu.getByRole('menuitem', { name: 'Clear favorite songs' }).evaluate((el) => {
        const row = el.getBoundingClientRect()
        const panel = el.closest('[role="menu"]').getBoundingClientRect()
        return document.activeElement === el && row.top >= panel.top && row.bottom <= panel.bottom + 1
      })
    )
  }
  await w.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
}
async function verifyTabs(current, shot) {
  const nav = w.locator('.favorite-tabs')
  const active = nav.locator('button[aria-current="page"]')
  await active.waitFor()
  assert.equal(await active.getAttribute('aria-label'), current)
  const overflow = await nav.evaluate((row) => {
    const bounds = row.getBoundingClientRect()
    return Array.from(row.querySelectorAll('button')).flatMap((button) => {
      if (!button.checkVisibility({ visibilityProperty: true })) return []
      const box = button.getBoundingClientRect()
      const content = button.firstElementChild.getBoundingClientRect()
      const icon = button.querySelector('svg').getBoundingClientRect()
      return box.left < bounds.left || box.right > bounds.right || content.width > box.width + 1 ||
        icon.width < 15 || icon.height !== icon.width || box.height < 32
        ? [button.getAttribute('aria-label')]
        : []
    })
  })
  assert.deepEqual(overflow, [])
  if (process.env.LIGHTMUSIC_SHOTS)
    await nav.screenshot({ path: join(process.env.LIGHTMUSIC_SHOTS, shot + '.png'), animations: 'disabled' })
}
async function layout() {
  const issues = await w.evaluate(() =>
    [
      ...document.querySelectorAll(
        '.favorites-page,.fav-tools,.favorite-tabs,.favorites-page .heading,.fav-result,.favorites-page .track.item'
      )
    ].flatMap((el) => {
      const box = el.getBoundingClientRect()
      return box.width &&
        (el.scrollWidth > el.clientWidth + 2 || box.right > innerWidth + 1 || box.left < 0)
        ? [[el.className, el.clientWidth, el.scrollWidth]]
        : []
    })
  )
  assert.deepEqual(issues, [])
}
try {
  await launch()
  const navStart = Date.now()
  await page('我的收藏')
  let search = w.getByPlaceholder('搜索全部收藏')
  let song = w.locator('[data-track="落日列车"]')
  await song.waitFor()
  if (orderOnly) {
    await checkBatchOrder()
  } else if (menus) {
    const win = await app.browserWindow(w)
    const rootMenu = w.locator('.popup-menu:not(.child-menu)')
    async function inspect() {
      await rootMenu.waitFor()
      assert.equal(await rootMenu.count(), 1)
      return rootMenu.evaluate(async (el) => {
        await Promise.all(el.getAnimations().map((anim) => anim.finished))
        const r = el.getBoundingClientRect()
        if (r.left < 7 || r.top < 7 || r.right > innerWidth - 7 || r.bottom > innerHeight - 7)
          throw Error(JSON.stringify({ rect: r, innerWidth, innerHeight }))
        return Array.from(el.querySelectorAll('button'), (b) => [
          b.textContent, b.querySelector('[data-icon]')?.dataset.icon, b.disabled, b.getAttribute('aria-haspopup')
        ])
      })
    }
    async function close() {
      await w.keyboard.press('Escape')
      await rootMenu.waitFor({ state: 'detached' })
    }
    async function compare(row) {
      // 封面恢复后应启用图片操作。对同一已加载卡片核对各入口，含回退情形。
      await row.waitFor()
      if (await row.evaluate(el => el.matches('.tile'))) {
        const art = row.locator('.tile-art img')
        await art.scrollIntoViewIfNeeded()
        await w.waitForFunction(img => img.complete && img.naturalWidth > 0, await art.elementHandle())
      }
      await row.click({ button: 'right' })
      const expected = await inspect()
      assert.ok(expected.length > 0)
      await close()
      await row.hover()
      const more = row.locator('button.resource-more,button.search-row-more')
      await more.click()
      assert.deepEqual(await inspect(), expected)
      await close()
      assert.ok(await more.evaluate((b) => b === document.activeElement))
      await more.press('Shift+F10')
      assert.deepEqual(await inspect(), expected)
      await close()
    }
    const second = w.locator('[data-track="晨光"]')
    const third = w.locator('[data-track="早班车1"]')
    const append = async (ids) => {
      const first = (await read()).queue.length
      await rootMenu.getByRole('menuitem', { name: '追加到队尾', exact: true }).click()
      await w.waitForFunction(async (n) => (await window.light.initial()).queue.length > n, first)
      assert.deepEqual((await read()).queue.slice(first).map((item) => item.id), ids)
    }
    for (const width of [1200, 860, 720]) {
      await win.evaluate((window, width) => window.setSize(width, width > 900 ? 780 : 560), width)
      await w.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))))
      await compare(song)
      await second.click({ modifiers: ['Control'] })
      await w.locator('[data-track].selected').nth(1).waitFor()
      await compare(second)
      await song.locator('.search-row-more').press('ArrowDown')
      await w.keyboard.press('Control+a')
      await append(['a', 'b'])
      await song.click({ button: 'right' })
      await second.click({ modifiers: ['Control'] })
      await song.click({ button: 'right' })
      await third.evaluate((el) => el.dispatchEvent(new MouseEvent('contextmenu',
        { bubbles: true, cancelable: true, clientX: innerWidth - 2, clientY: innerHeight - 2 })))
      await inspect()
      await append(['p1'])
      await song.click({ button: 'right' })
      await rootMenu.waitFor()
      await song.evaluate((el) => {
        let parent = el.parentElement
        while (parent && parent.scrollHeight <= parent.clientHeight + 10) parent = parent.parentElement
        if (!parent) throw Error('missing scroll container')
        parent.scrollTop += 120
      })
      await rootMenu.waitFor({ state: 'detached' })
      await w.locator('.menu-exit').first().waitFor({ state: 'detached' })
      console.log('PASS menu equivalence, selection, rapid retarget, scroll and boundaries',
        await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]))
    }
    await song.click({ button: 'right' })
    await rootMenu.waitFor()
    await win.evaluate((window) => window.setSize(960, 640))
    await rootMenu.waitFor({ state: 'detached' })
    await song.locator('.search-row-more').press('ArrowDown')
    await rootMenu.waitFor()
    await win.evaluate((window) => window.setSize(720, 560))
    await w.waitForFunction(() => innerWidth < 780)
    await inspect()
    await close()
    await win.dispose()
    for (const kind of ['歌单', '专辑', '歌手', '榜单', '电台', '用户', 'MV']) {
      await category(kind)
      await compare(w.locator(kind === 'MV' ? '.video-card' : '.tile').first())
      console.log('PASS menu equivalence', kind)
    }
    const posters = w.locator('.video-card')
    const preserved = await posters.first().getAttribute('data-result-id')
    const moved = await posters.last().getAttribute('data-result-id')
    assert.notEqual(preserved, moved)
    await posters.first().click({ button: 'right' })
    await rootMenu.waitFor()
    await send({ type: 'favoritePin', key: 't:' + moved, value: true })
    await rootMenu.waitFor({ state: 'detached' })
    assert.equal(await posters.first().getAttribute('data-result-id'), moved)
    assert.deepEqual(await w.locator('.video-card.selected').evaluateAll((rows) =>
      rows.map((row) => row.dataset.resultId)), [preserved])
    console.log('PASS resizing open menus and pinning an MV without changing the selection')
    await search.fill('落日')
    await compare(w.locator('.fav-result').first())
    const playlist = button('菜单校验', w.locator('aside'))
    await playlist.click()
    await button('歌单操作').click()
    const listCommands = await inspect()
    await close()
    await w.locator('.heading h1').filter({ hasText: '菜单校验' }).click({ button: 'right' })
    assert.deepEqual(await inspect(), listCommands)
    await close()
    await playlist.click({ button: 'right' })
    // 侧栏把下载和文件操作放在根菜单，子菜单不重复提供。合并两层后核对完整命令。
    const rootCommands = (await inspect()).filter(([, icon]) =>
      ['download', 'playlistFileImport', 'playlistFileExport'].includes(icon))
    assert.deepEqual(rootCommands, [
      ['下载全部', 'download', true, null],
      ['导入歌单文件', 'playlistFileImport', false, null],
      ['导出完整歌单', 'playlistFileExport', false, null]
    ])
    await rootMenu.getByRole('menuitem', { name: '歌单操作', exact: true }).click()
    const nested = w.locator('.popup-menu.child-menu')
    await nested.waitFor()
    const nestedCommands = await nested.locator('button').evaluateAll((rows) =>
      rows.map((b) => [b.textContent, b.querySelector('[data-icon]')?.dataset.icon, b.disabled, b.getAttribute('aria-haspopup')]))
    assert.deepEqual([...rootCommands, ...nestedCommands], listCommands)
    await w.keyboard.press('ArrowLeft')
    await close()
    await compare(song)
    await song.locator('.search-row-more').click()
    await append(['a'])
    console.log('PASS mixed favorites and custom playlist commands')
  } else if (listen) {
    // 仅在有人值守时显式启用，读屏器由测试者自行控制。
    console.log('F11 ready')
    await w.waitForTimeout(4500)
    const win = await app.browserWindow(w)
    await win.evaluate((win) => {
      win.show()
      win.focus()
    })
    await win.dispose()
    await w.bringToFront()
    await w.waitForFunction(() => document.hasFocus())
    await search.focus()
    await w.waitForTimeout(3100)
    await button('歌曲', w.locator('.favorite-tabs')).focus()
    await w.waitForTimeout(4200)
    const heart = button('取消收藏', song)
    await heart.focus()
    await w.waitForTimeout(3400)
    await heart.press('Enter')
    await waitIds(['v', 'b'])
    console.log('Removed', await w.locator('.favorite-toast').ariaSnapshot())
    await w.waitForTimeout(4600)
    const undo = button('撤销', w.locator('.favorite-toast'))
    await undo.focus()
    await w.waitForTimeout(2300)
    await undo.press('Enter')
    await waitIds(['v', 'a', 'b'])
    console.log('Restored', await w.locator('.favorite-toast').ariaSnapshot())
    await w.waitForTimeout(4400)
    console.log('F11 complete')
  } else if (bulk) {
    const before = await ids()
    assert.equal(before.length, 101)
    const scroll = w.locator('.favorites-page .scroll').last()
    await scroll.evaluate((el) => (el.scrollTop = 1300))
    await w.locator('[data-track="夜航20"]').waitFor()
    const top = await scroll.evaluate((el) => el.scrollTop)
    const ime = await app.context().newCDPSession(w)
    await search.fill('早班')
    await search.evaluate((el) => {
      el.addEventListener(
        'keydown',
        (e) => {
          el.dataset.ime = String(e.isComposing)
        },
        { once: true }
      )
    })
    await ime.send('Input.imeSetComposition', { text: 'che', selectionStart: 3, selectionEnd: 3 })
    await w.keyboard.press('Escape')
    assert.equal(await search.getAttribute('data-ime'), 'true')
    assert.ok((await search.inputValue()).startsWith('早班'))
    await ime.send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 })
    await ime.send('Input.insertText', { text: '车' })
    assert.equal(await search.inputValue(), '早班车')
    await ime.detach()
    console.log('PASS F11 Chromium composition and confirmed Chinese text')
    await search.fill('早班车')
    await category('歌曲')
    await search.evaluate((el) =>
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }))
    )
    assert.equal(await search.inputValue(), '早班车')
    assert.equal(await w.locator('[data-track]').count(), 6)
    const select = async () => {
      for (const i of [1, 3, 5])
        await w.locator('[data-track="早班车' + i + '"]').click({ modifiers: ['Control'] })
    }
    await select()
    await button('取消收藏 3 首').waitFor()
    await category('MV')
    await category('歌曲')
    assert.equal(await w.locator('.fav-tools').getByText(/已选/).count(), 0)
    await select()
    await button('取消收藏 3 首').click()
    const dialog = w.locator('dialog.decision[open]')
    await button('取消收藏 3 项', dialog).click()
    await waitIds(before.filter((id) => !['p1', 'p3', 'p5'].includes(id)))
    await button('撤销', w.locator('.favorite-toast')).click()
    await waitIds(before)
    await button('清除输入').click()
    await w.waitForFunction(
      (top) => Math.abs(document.querySelector('.favorites-page .scroll').scrollTop - top) < 2,
      top
    )
    console.log('PASS F05 F06 F11 restore scroll, 100 to 6 to 3, no leaked selection, IME guard')
    await app.context().setOffline(true)
    await app.evaluate(({ ipcMain }) => {
      let count = 0
      ipcMain.removeHandler('discover')
      ipcMain.handle('discover', () => {
        if (!count++) throw Error('catalog-timeout')
        return { items: [], songs: [], more: false }
      })
    })
    await search.fill('落日')
    await w.locator('.fav-result').first().waitFor()
    assert.equal(await w.locator('.fav-result').count(), 2)
    await w.waitForFunction(() =>
      [...document.querySelectorAll('.fav-result img')].every((img) => img.complete && img.naturalWidth > 0)
    )
    await category('歌单')
    await w.locator('.tile>button').first().click()
    await w.getByText('请求超时', { exact: true }).first().waitFor()
    await button('重试').first().click()
    await w.getByText('请求超时', { exact: true }).first().waitFor({ state: 'hidden' })
    await button('返回').first().click()
    await w.locator('.tile>button').first().waitFor()
    await w.waitForFunction(
      () => document.activeElement.closest('[data-favorite-key]')?.dataset.favoriteKey === 'e:playlist-101'
    )
    assert.equal(await search.inputValue(), '落日')
    await search.fill('')
    const displaced = join(root, '另一位置.wav')
    renameSync(sound, displaced)
    await manage('检查本地文件')
    await dialog.waitFor()
    assert.match(await dialog.innerText(), /文件无法访问/)
    await w.keyboard.press('Escape')
    assert.equal((await read()).tracks.a.missing, true)
    await manage('查看暂不可用')
    await w.getByText('文件缺失').first().waitFor()
    assert.deepEqual(await ids(), before)
    renameSync(displaced, sound)
    await manage('检查本地文件')
    await w.waitForFunction(async () => !(await window.light.initial()).tracks.a.missing)
    await w.getByText('此范围内暂无收藏').waitFor()
    await button('清除筛选').click()
    await song.waitFor()
    console.log('PASS F10 offline renderer, broken cover, missing files and rescan')
    for (const kind of ['歌单', '专辑', '歌手', '榜单', '电台', '用户', 'MV']) {
      await category(kind)
      const row = w.locator(kind === 'MV' ? '.video-card' : '.tile')
      await togglePin(row, false, 'context')
      await togglePin(row, true, kind === 'MV' ? 'more' : 'shortcut')
    }
    console.log('PASS F04 pin and unpin from every resource menu, keyboard and video context menu')
  } else if (scale) {
    await w.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const firstPageMs = Date.now() - navStart
    const start = Date.now()
    await button('播放全部', w.locator(baseline ? '.track-toolbar' : '.fav-tools')).click()
    await w.waitForFunction(async () => {
      const s = await window.light.initial()
      return s.playing && s.time > 0
    })
    const elapsed = Date.now() - start
    const session = (await read()).session
    const result = await w.evaluate(async (old) => {
      const times = []
      const field = document.querySelector('.filter input')
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      for (let i = 0; i < 40; i++) {
        const text = i % 2 ? '四季 0' : '落日'
        const now = performance.now()
        set.call(field, text)
        field.dispatchEvent(new Event('input', { bubbles: true }))
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        const rows = document.querySelectorAll(old ? '[data-track]' : '.fav-result')
        if (!rows.length || rows.length > 60 || !rows[0].textContent.includes(text))
          throw Error('incorrect search results')
        times.push(performance.now() - now)
      }
      return times.sort((a, b) => a - b)
    }, baseline)
    const finish = await read()
    assert.equal(finish.session, session)
    assert.ok(finish.playing)
    console.log(
      'F13',
      JSON.stringify({
        baseline,
        firstPageMs,
        firstPlaybackMs: elapsed,
        msP95: result[Math.ceil(result.length * 0.95) - 1],
        samples: result.length,
        playing: finish.playing
      })
    )
    if (!baseline) {
      await search.fill('')
      await song.waitFor()
      await verifyTabs('歌曲', 'tabs-large')
      assert.equal(await w.locator('.favorite-tabs [aria-current] small').innerText(), '10000')
      await search.fill('收藏歌单')
      await w.locator('.fav-result').first().filter({ hasText: '收藏歌单' }).waitFor()
      await search.fill('')
      await category('歌单')
      await w.locator('.tile').first().waitFor()
      assert.equal(await w.locator('.tile').count(), 60)
      await button('加载更多收藏').click()
      assert.equal(await w.locator('.tile').count(), 120)
      assert.ok(result[Math.ceil(result.length * 0.95) - 1] <= 150)
    }
  } else {
    assert.equal(await w.locator('[data-track]').count(), 2)
    assert.equal(await w.locator('.favorite-tabs button:not(.fav-other)').count(), 8)
    await snap('songs')
    const tabs = w.locator('.favorite-tabs')
    await verifyTabs('歌曲', 'tabs')
    const initialQueue = (await read()).queue
    const popup = w.locator('.popup-menu')
    for (const entry of await w.locator('aside .nav').all()) {
      await entry.click({ button: 'right' })
      await popup.getByRole('menuitem', { name: '打开', exact: true }).waitFor()
      assert.equal(await popup.count(), 1)
      await w.keyboard.press('Escape')
      await popup.waitFor({ state: 'detached' })
      assert.ok(await entry.evaluate((b) => b === document.activeElement))
      await song.waitFor()
    }
    for (const tab of await tabs.locator('button[aria-label]:not(.page-tab-more)').all()) {
      if (!(await tab.isVisible())) continue
      await tab.press('Shift+F10')
      await popup.getByRole('menuitem', { name: /^打开 · / }).waitFor()
      assert.equal(await popup.getAttribute('aria-label'), await tab.getAttribute('aria-label'))
      await w.keyboard.press('Escape')
      assert.ok(await tab.evaluate((b) => b === document.activeElement))
    }
    assert.deepEqual((await read()).queue, initialQueue)
    console.log('PASS sidebar and category context menus, focus and no navigation')
    assert.equal(await button('歌曲', tabs).locator('small').innerText(), '2')
    assert.equal(await tabs.locator('small').count(), 4)
    await button('歌曲', tabs).press('ArrowRight')
    assert(await button('MV', tabs).evaluate((b) => document.activeElement === b))
    assert.equal(await button('歌曲', tabs).getAttribute('aria-current'), 'page')
    await w.keyboard.press('Enter')
    await tabs.locator('[aria-current][aria-label="MV"]').waitFor()
    await w.keyboard.press('Home')
    assert(await button('歌曲', tabs).evaluate((b) => document.activeElement === b))
    await w.keyboard.press('Enter')
    await song.waitFor()
    await button('播放全部', w.locator('.fav-tools')).click()
    await w.waitForFunction(async () => {
      const s = await window.light.initial()
      return s.playing && s.time > 0
    })
    const originalQueue = (await read()).queue
    assert.equal(originalQueue.length, 2)
    const fullMenu = [
      'shufflePlay',
      'append',
      'selectAll',
      'locatePlaying',
      'savePlaylist',
      'recentLikes',
      'pinnedItems',
      'rediscover',
      'unavailableTrack',
      'compareTracks',
      'checkFiles',
      'file',
      'addFolder',
      'clearLikes'
    ]
    await inspectActions(fullMenu, 'favorites-actions')
    const d = w.locator('dialog.decision[open]')
    await manage('清空歌曲收藏')
    await d.waitFor()
    assert.match(await d.innerText(), /全部 2 首歌曲/)
    assert.match(await d.evaluate((el) => el.ownerDocument.activeElement.textContent.trim()), /^取消$/)
    assert.match(await d.innerText(), /1 个 MV 和 2 项其他收藏/)
    await snap('confirm')
    await w.keyboard.press('Escape')
    await d.waitFor({ state: 'hidden' })
    assert.deepEqual(await ids(), ['v', 'a', 'b'])
    await manage('清空歌曲收藏')
    await button('取消收藏 2 首', d).click()
    await waitIds(['v'])
    assert.equal((await read()).favorites.length, 2)
    assert.ok(existsSync(sound))
    assert.deepEqual((await read()).queue, originalQueue)
    assert.ok((await read()).playing)
    assert.equal(await w.locator('.favorite-toast [role="status"]').count(), 1)
    assert.match(await w.locator('.favorite-toast').ariaSnapshot(), /已取消收藏 2 项/)
    await w.getByText('暂未收藏歌曲', { exact: true }).waitFor()
    await button('管理收藏').click()
    assert.equal(await w.getByRole('menuitem', { name: '清空歌曲收藏' }).isDisabled(), true)
    await w.keyboard.press('Escape')
    await button('撤销', w.locator('.favorite-toast')).click()
    await waitIds(['v', 'a', 'b'])
    console.log('PASS F01 F02 confirmed scope, cancel, clear, undo and empty songs')
    const openingMini = app.waitForEvent('window')
    await send({ type: 'mini' })
    const mini = await openingMini
    mini.setDefaultTimeout(8500)
    await button('更多操作', mini).click()
    const miniActions = mini.locator('.mini-actions')
    assert.equal(await button('取消收藏', miniActions).getAttribute('aria-pressed'), 'true')
    await button('取消收藏', miniActions).click()
    await button('收藏', miniActions).waitFor()
    assert.equal(await button('收藏', miniActions).getAttribute('aria-pressed'), 'false')
    await mini.evaluate(() => window.light.send({ type: 'main' }))
    await w.locator('footer .heart-button[aria-pressed="false"]').waitFor()
    await button('撤销', w.locator('.favorite-toast')).click()
    await waitIds(['v', 'a', 'b'])
    assert.deepEqual((await read()).queue, originalQueue)
    console.log('PASS F03 mini menu, main player state and undo')
    const bottom = w.locator('footer .heart-button')
    assert.equal(await bottom.getAttribute('aria-pressed'), 'true')
    await bottom.locator('[data-icon="favorited"]').waitFor()
    await bottom.click()
    await waitIds(['v', 'b'])
    await w.locator('footer .heart-button[aria-pressed="false"]').waitFor()
    await bottom.locator('[data-icon="favorite"]').waitFor()
    await button('撤销', w.locator('.favorite-toast')).click()
    await waitIds(['v', 'a', 'b'])
    await bottom.locator('[data-icon="favorited"]').waitFor()
    const heart = button('取消收藏', song)
    assert.equal(await heart.getAttribute('aria-pressed'), 'true')
    await heart.click()
    await waitIds(['v', 'b'])
    await button('撤销', w.locator('.favorite-toast')).click()
    await song.waitFor()
    await category('歌单')
    const tile = w.locator('.tile').first()
    const unlike = button('取消收藏', tile)
    assert.equal(await unlike.getAttribute('aria-pressed'), 'true')
    await unlike.click()
    await w.getByText('暂未收藏歌单').waitFor()
    await button('撤销', w.locator('.favorite-toast')).click()
    await tile.waitFor()
    await togglePin(tile, false)
    const tileActions = tile.locator('.resource-more')
    await tileActions.click()
    await tileActions.click({ button: 'right' })
    await popup.getByRole('menuitem', { name: '查看详情' }).waitFor()
    assert.equal(await popup.count(), 1)
    await w.keyboard.press('Escape')
    console.log('PASS F03 F04 song and resource pressed state, undo and pin')
    await search.fill('落日')
    await w.locator('.fav-result').first().waitFor()
    assert.equal(await w.locator('.fav-result').count(), 2)
    await verifyTabs('全部', 'tabs-search')
    assert.equal(await button('全部', tabs).locator('small').innerText(), '2')
    assert.equal(await button('歌曲', tabs).locator('small').innerText(), '1')
    const mixedList = w.locator('.fav-result[data-favorite-key="e:playlist-101"]')
    await checkDirectoryPlay(mixedList, 2)
    const directoryExit = await watchHover(mixedList, { part: '.tile-play', properties: ['opacity', 'pointerEvents'] })
    await mixedList.click({ button: 'right' })
    await popup.getByRole('menuitem', { name: '播放全部歌曲', exact: true }).waitFor()
    await w.keyboard.press('Escape')
    await directoryExit()
    const pinExit = await watchHover(mixedList)
    await togglePin(mixedList, true, 'context')
    await togglePin(mixedList, false, 'keyboard')
    await pinExit()
    await snap('search')
    await category('歌曲')
    assert.equal(await search.inputValue(), '落日')
    assert.equal(await w.locator('[data-track]').count(), 1)
    await w.keyboard.press('Control+f')
    assert.ok(await search.evaluate((el) => document.activeElement === el))
    await w.keyboard.press('Escape')
    await tile.waitFor()
    await category('专辑')
    await page('本地音乐')
    await page('我的收藏')
    await w.locator('.tile').filter({ hasText: '清风' }).waitFor()
    console.log('PASS F05 F08 cross-category search, Escape and session navigation')
    await category('歌曲')
    await song.click({ button: 'right' })
    const trackMenu = w.locator('.popup-menu.track-menu')
    await trackMenu.locator('[data-icon="pin"]').waitFor()
    await trackMenu.locator('[data-icon="findTrack"]').waitFor()
    await w.keyboard.press('Escape')
    const selectionIcons = ['shufflePlay', 'append', 'selectAll', 'invertSelection', 'locatePlaying']
    await inspectActions([...selectionIcons, 'pin'], 'favorites-selection')
    await manage('置顶')
    await w.waitForFunction(async () => (await window.light.initial()).favoriteMeta['t:a']?.pinned)
    await song.locator('[data-icon="pinned"][aria-label="已置顶"]').waitFor()
    await inspectActions([...selectionIcons, 'unpin'])
    await manage('取消置顶')
    await w.waitForFunction(async () => !(await window.light.initial()).favoriteMeta['t:a']?.pinned)
    await song.locator('[data-icon="pinned"]').waitFor({ state: 'detached' })
    await button('加入歌单', w.locator('.fav-tools')).click()
    await w.getByLabel('歌单名称', { exact: true }).fill('清晨歌单')
    await button('加入歌单', w.locator('.fav-copy')).click()
    await w.waitForFunction(async () =>
      (await window.light.initial()).lists.some((l) => l.title === '清晨歌单')
    )
    assert.deepEqual((await read()).lists.at(-1).ids, ['a'])
    await button('清晨歌单', w.locator('aside')).click({ button: 'right' })
    await w.getByRole('menuitem', { name: '管理歌单', exact: true }).waitFor()
    await w.keyboard.press('Escape')
    await song.waitFor()
    await button('取消选择').click()
    await w.getByLabel('歌曲排序', { exact: true }).selectOption('title')
    await w.waitForFunction(async () => (await window.light.initial()).favoriteViews?.song === 'title')
    assert.deepEqual(await ids(), ['v', 'a', 'b'])
    for (const trigger of [button('歌曲', tabs), w.locator('aside .nav[aria-label="我的收藏"]')]) {
      const before = (await read()).queue.length
      await trigger.click({ button: 'right' })
      await w.getByRole('menuitem', { name: '追加到队尾', exact: true }).click()
      await w.waitForFunction(async (n) => (await window.light.initial()).queue.length === n + 2, before)
      assert.deepEqual((await read()).queue.slice(before).map((e) => e.id), ['b', 'a'])
    }
    console.log('PASS favorite category and sidebar append sorted songs without mixing in videos')
    await inspectActions([...fullMenu.slice(0, -1), 'saveOrder', 'clearLikes'])
    await manage('保存为手动顺序')
    await waitIds(['v', 'b', 'a'])
    await manage('清空歌曲收藏')
    await d.waitFor()
    await send({ type: 'like', ids: ['a'], value: false })
    await button('取消收藏 2 首', d).click()
    await w.getByText('收藏已变化，请重新核对', { exact: true }).waitFor()
    assert.deepEqual(await ids(), ['v', 'b'])
    await send({ type: 'like', ids: ['a'], value: true })
    await waitIds(['a', 'v', 'b'])
    const first = (await read()).favoriteMeta['t:a'].at
    await send({ type: 'like', ids: ['a'], value: true })
    assert.equal((await read()).favoriteMeta['t:a'].at, first)
    await button('查看', w.locator('.favorite-toast')).click()
    await w.waitForFunction(
      () => document.activeElement.closest('[data-track]')?.dataset.track === '落日列车'
    )
    const likedNav = w.locator('aside .nav[aria-label="我的收藏"]')
    await likedNav.press('Shift+F10')
    await w.getByRole('menuitem', { name: '最近收藏', exact: true }).click()
    await w.locator('.fav-result').first().waitFor()
    assert.match(await w.locator('.fav-result').first().innerText(), /落日列车/)
    assert.match(await w.locator('.fav-result').last().innerText(), /时间未知/)
    await manage('查看置顶')
    await w.waitForFunction(() => document.querySelectorAll('.fav-result').length === 1)
    assert.match(await w.locator('.fav-result').innerText(), /落日时分/)
    await category('歌曲')
    console.log('PASS F06 F09 selection, playlist copy, independent order, stale confirmation')
    await app.close()
    app = undefined
    const payload = JSON.parse(readFileSync(library, 'utf8'))
    payload.favorites.push({ ...payload.favorites[0], source: 'QQ' })
    payload.favoriteMeta['e:playlist-101'].at = 123456
    payload.data.v.title = '落日列车'
    payload.data.v.version = 'Live'
    payload.data.b.restricted = true
    payload.data.b.source = 'NC'
    payload.data.b.remote = { id: 'test-b', needLogin: true }
    delete payload.data.b.path
    writeFileSync(library, JSON.stringify(payload))
    await launch()
    search = w.getByPlaceholder('搜索全部收藏')
    song = w.locator('[data-track="落日列车"]')
    await w.locator('.favorite-tabs').waitFor()
    assert.equal((await read()).favoriteMeta['t:a'].at, first)
    assert.ok((await read()).favoriteMeta['e:playlist-101'].pinned)
    await category('歌单')
    const savedLists = w.locator('.tile')
    await savedLists.nth(1).waitFor()
    const otherList = w.locator('.tile[data-favorite-key="e:QQ-playlist-101"]')
    await togglePin(otherList, false, 'shortcut')
    assert.equal(await savedLists.locator('[data-icon="pinned"]').count(), 2)
    await togglePin(otherList, true)
    await button('取消收藏', savedLists.first()).click()
    await w.waitForFunction(async () => (await window.light.initial()).favorites.length === 2)
    assert.equal((await read()).favorites.find((e) => e.kind === 'playlist').source, 'QQ')
    await button('撤销', w.locator('.favorite-toast')).click()
    await savedLists.nth(1).waitFor()
    assert.deepEqual(
      (await read()).favorites.map((e) => e.source),
      ['NC', 'QQ', 'QQ']
    )
    assert.deepEqual((await read()).favoriteMeta['e:playlist-101'], { pinned: true, at: 123456 })
    await category('歌曲')
    await w.getByText('需登录', { exact: true }).first().waitFor()
    await button('播放全部', w.locator('.fav-tools')).click()
    await w.waitForFunction(async () => {
      const s = await window.light.initial()
      return s.playing && s.time > 0
    })
    const st = await read()
    assert.deepEqual(
      st.queue.map((e) => e.id),
      ['a']
    )
    await send({ type: 'toggle' })
    await w.waitForFunction(async () => !(await window.light.initial()).playing)
    await send({ type: 'like', ids: ['a'], value: false })
    assert.ok(await button('播放全部', w.locator('.fav-tools')).isDisabled())
    assert.deepEqual(
      (await read()).queue.map((e) => e.id),
      ['a']
    )
    await send({ type: 'like', ids: ['a'], value: true })
    await search.fill('不存在的音乐')
    await w.getByText('收藏中没有匹配的内容').waitFor()
    await button('清除搜索').click()
    await song.waitFor()
    console.log('PASS F07 F10 F12 unavailable first, all unavailable, queue preservation, restart')
    const win = await app.browserWindow(w)
    const compact = w.locator('.favorite-tabs')
    const more = button('更多分类', compact)
    const resize = async (narrow) => {
      await win.evaluate((win, small) => win.setContentSize(small ? 690 : 1150, small ? 490 : 680), narrow)
      await more.waitFor({ state: narrow ? 'visible' : 'hidden' })
    }
    const focused = (target) => target.evaluate((el) => el === document.activeElement)
    await resize(false)
    await button('用户', compact).focus()
    await resize(true)
    assert(await focused(button('歌曲', compact)), 'Focus lost on collapse')
    await search.focus()
    await resize(false)
    assert(await focused(search), 'Search focus moved on expansion')
    await song.focus()
    await resize(true)
    assert(await focused(song), 'Song focus moved on collapse')
    await more.press('ArrowDown')
    await w.getByRole('menu', { name: '更多分类' }).waitFor()
    await resize(false)
    await w.getByRole('menu', { name: '更多分类' }).waitFor({ state: 'hidden' })
    assert(await focused(button('歌曲', compact)), 'Focus lost when the menu no longer fits its trigger')
    await resize(true)
    await win.dispose()
    await button('歌曲', compact).press('End')
    assert(await more.evaluate((b) => b === document.activeElement))
    await w.keyboard.press('Enter')
    const allKinds = w.getByRole('menuitem')
    await allKinds.first().waitFor()
    const menu = w.getByRole('menu', { name: '更多分类' })
    await verifyMenuIcons(menu, Array(await allKinds.count()).fill('svg'))
    const visibleKinds = await compact
      .locator('button[aria-label]:not(.page-tab-more):visible')
      .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')))
    const hiddenKinds = await allKinds.evaluateAll((buttons) =>
      buttons.map((button) => button.querySelector('span')?.textContent || '')
    )
    assert.equal(await menu.locator('button small').count(), hiddenKinds.length)
    assert.equal(await menu.locator('[aria-current]').count(), 0)
    assert.equal(new Set([...visibleKinds, ...hiddenKinds]).size, visibleKinds.length + hiddenKinds.length)
    assert.ok(hiddenKinds.length > 0)
    if (process.env.LIGHTMUSIC_SHOTS)
      await menu.screenshot({ path: join(process.env.LIGHTMUSIC_SHOTS, 'tabs-menu.png'), animations: 'disabled' })
    await w.keyboard.press('Escape')
    await w.waitForFunction(() => document.activeElement.getAttribute('aria-label') === '更多分类')
    await category('用户')
    await verifyTabs('用户', 'tabs-pinned')
    assert.equal(await button('用户', compact).getAttribute('aria-description'), '0 位')
    await category('专辑')
    await w.getByText('清风', { exact: true }).first().waitFor()
    await layout()
    const photo = join(root, 'wallpaper.png')
    await w.screenshot({ path: photo })
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    }, photo)
    await send({ type: 'wallpaper', id: 'home' })
    assert.equal((await read()).scenes.home.source, 'custom')
    await category('歌曲')
    await layout()
    await send({
      type: 'settings',
      patch: { language: 'en', appearanceMode: 'light', followOS: false, theme: 'day' }
    })
    await w.getByPlaceholder('Search all favorites').fill('山屿')
    await w.locator('.fav-result').first().waitFor()
    await layout()
    await verifyTabs('All', 'tabs-en')
    const narrowItem = w.locator('.fav-result').first()
    await narrowItem.click({ button: 'right' })
    await w.getByRole('menuitem', { name: 'Pin', exact: true }).waitFor()
    assert.ok(await w.locator('.popup-menu').evaluate((m) => {
      const r = m.getBoundingClientRect()
      return r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
    }))
    await w.keyboard.press('Escape')
    await snap('narrow')
    const last = w.locator('.fav-result .fav-heart').last()
    await last.focus()
    await w.waitForFunction(
      () =>
        document.activeElement.getBoundingClientRect().bottom <=
        document.querySelector('footer').getBoundingClientRect().top
    )

    console.log(
      'PASS F11 narrow and English, scale',
      await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])
    )
    await w.getByPlaceholder('Search all favorites').fill('')
    await song.waitFor()
    // 样本现含一首远端歌曲，此前全本地菜单应保持原样。
    await inspectActions([...fullMenu.slice(0, 2), 'download', ...fullMenu.slice(2)], 'favorites-actions-narrow', true)
    // 唯一远端样本要求登录。先验证默认拒绝，再显式允许替代匹配以测试审核界面。
    assert.equal((await read()).prefs.downloadSwitch, false)
    assert.equal(
      await send({ type: 'downloadDirectory', destination: 'root', ids: ['b', 'a'], name: 'Favorite songs' }),
      'No downloadable tracks in this directory'
    )
    assert.equal((await read()).jobs.length, 0)
    await send({ type: 'settings', patch: { downloadSwitch: true } })
    for (const name of ['Separate folder', 'Directly in Downloads']) {
      await button('Manage favorites').click()
      await w.getByRole('menuitem', { name: 'Download all', exact: true }).click()
      await w.getByRole('menuitem', { name, exact: true }).click()
      const prompt = w.locator('dialog.decision[open][data-kind="audio"]')
      await prompt.waitFor()
      assert.match(await prompt.innerText(), /Review downloads · 1/)
      const description = await prompt.locator('#decision-description').innerText()
      assert.match(description, /Needs an alternative, availability uncertain · 1/)
      assert.equal(description.includes('Favorite songs'), name === 'Separate folder')
      await prompt.locator('[data-answer="cancel"]').click()
      await prompt.waitFor({ state: 'hidden' })
      assert.equal((await read()).jobs.length, 0)
    }
    await send({ type: 'settings', patch: { downloadSwitch: false } })
    console.log('PASS menu icon mapping, pin states, category glyphs, alignment and narrow English')
    const blocked = library + '.new'
    if (!existsSync(blocked)) mkdirSync(blocked)
    try {
      await send({ type: 'like', ids: ['a'], value: false })
      await w.getByText('Favorites not saved. Try again.', { exact: true }).waitFor()
      assert.deepEqual(await ids(), ['a', 'v', 'b'])
    } finally {
      rmdirSync(blocked)
    }
    const disk = JSON.parse(readFileSync(library, 'utf8'))
    assert.deepEqual(disk.lists.find((l) => l.id === 'liked').ids, ['a', 'v', 'b'])
    await app.close()
    app = undefined
    await launch()
    assert.deepEqual(
      (await read()).favorites.map((e) => e.source),
      ['NC', 'QQ', 'QQ']
    )
    assert.deepEqual((await read()).favoriteMeta['e:playlist-101'], { pinned: true, at: 123456 })
    assert.equal((await read()).tracks.v.version, 'Live')
    assert.deepEqual(await ids(), ['a', 'v', 'b'])
    console.log(
      'PASS F04 F09 same-name providers and version retained on restart, real write failure and rollback'
    )
    await app.close()
    app = undefined
    const onlyVideo = JSON.parse(readFileSync(library, 'utf8'))
    onlyVideo.lists.find((l) => l.id === 'liked').ids = ['v']
    onlyVideo.data.c = track('c', '雨后')
    onlyVideo.data.d = track('d', '夜色')
    onlyVideo.lists.find((l) => l.id === 'local').ids = ['a', 'c', 'd']
    onlyVideo.favorites = []
    onlyVideo.prefs.language = 'zh'
    writeFileSync(library, JSON.stringify(onlyVideo))
    await launch()
    await w.locator('.favorite-tabs').waitFor()
    await category('歌曲')
    await w.getByText('暂未收藏歌曲', { exact: true }).waitFor()
    await button('管理收藏').click()
    assert.ok(await w.getByRole('menuitem', { name: '清空歌曲收藏' }).isDisabled())
    await w.keyboard.press('Escape')
    await send({ type: 'like', ids: ['v'], value: false })
    await w.getByText('把想再听的音乐留在这里', { exact: true }).waitFor()
    await button('撤销', w.locator('.favorite-toast')).click()
    await waitIds(['v'])
    console.log('PASS F02 only MV, all empty and undo')
    await category('MV')
    const video = w.locator('.video-card[data-result-id="v"]')
    await video.press('Space')
    await w.locator('.video-card.selected').waitFor()
    await video.press('Shift+Delete')
    assert.deepEqual(await ids(), ['v'])
    await video.press('Delete')
    await w.getByText('把想再听的音乐留在这里', { exact: true }).waitFor()
    await button('撤销', w.locator('.favorite-toast')).click()
    await waitIds(['v'])
    console.log('PASS MV keyboard selection, remove favorite and undo')

    await send({ type: 'like', ids: ['a'], value: true })
    await waitIds(['a', 'v'])
    await checkBatchOrder()
  }

  async function checkBatchOrder() {
    await page('本地音乐')
    const localRows = w.locator('.local-music .item[data-row]')
    await localRows.nth(2).waitFor()
    const titles = await localRows.evaluateAll((rows) => rows.map((row) => row.dataset.track))
    const expected = titles.filter((title) => title !== '落日列车')
    assert.equal(expected.length, 2)
    for (const i of [2, 1, 0]) {
      const row = localRows.nth(i)
      const target = i === 1 ? row.locator('button.credit').first() : row
      await target.click({ modifiers: ['ControlOrMeta'] })
    }
    await localRows.and(w.locator('.selected')).nth(2).waitFor()
    await localRows.nth(0).click({ button: 'right' })
    await w.getByRole('menuitem', { name: '收藏', exact: true }).click()
    const ordered = [...expected.map((title) => title === '雨后' ? 'c' : 'd'), 'a', 'v']
    await waitIds(ordered)
    await page('我的收藏')
    await category('歌曲')
    const checkOrder = async () => {
      const rows = w.locator('.favorites-page .item[data-row]')
      await rows.nth(2).waitFor()
      assert.deepEqual(await rows.evaluateAll((items) => items.map((row) => row.dataset.track)),
        [...expected, '落日列车'])
    }
    await checkOrder()
    await app.close()
    app = undefined
    await launch()
    await waitIds(ordered)
    await checkOrder()
    console.log('PASS reverse selection keeps visible batch order ahead of existing favorites across restart')
  }
  assert.deepEqual(errors, [])
} catch (err) {
  console.log('Page errors', errors)
  if (w && !w.isClosed()) {
    await snap('failed')
    console.log(
      'Visible',
      await w
        .locator('.favorites-page,.popup-menu,dialog.decision[open],.toast')
        .allInnerTexts()
        .then((a) => a.join(' ').slice(0, 420))
    )
  }
  throw err
} finally {
  await app?.close()
  if (dirname(root) === base && realpathSync(root) === root)
    rmSync(root, { recursive: true, force: true, maxRetries: 5 })
}
