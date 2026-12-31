import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'
import { watchHover } from '../helpers/hover-return.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-popup-handoff-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const scale = Number(process.env.LIGHTMUSIC_TEST_SCALE || 1)
const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const id = 'alpha'
const art = readFileSync(resolve('resources/theme/images/autumn.jpg'))
const file = createHash('sha256').update(art).digest('hex') + '.jpeg'
mkdirSync(join(profile.path, 'media-cache'))
writeFileSync(join(profile.path, 'media-cache', file), art)
const path = join(profile.path, id + '.wav')
writeFileSync(path, guideWave(10))
const song = {
  id,
  title: '晨光',
  artist: '合奏',
  album: '室内乐',
  format: 'WAV',
  path,
  duration: 10,
  qualityChecked: true,
  cover: 'light://cover/' + file,
  coverChecked: true
}
const next = { ...song, id: 'beta', title: '日落', path: join(profile.path, 'beta.wav') }
writeFileSync(next.path, guideWave(10))
const lists = [
  { id: 'local', title: '本地音乐', kind: 'local', ids: [id] },
  { id: 'liked', title: '我的收藏', kind: 'collection', ids: [] },
  ...Array.from({ length: 20 }, (_, i) => ({
    id: 'group' + i,
    title: '歌单 ' + i,
    kind: 'local',
    ids: []
  }))
]
const prefs = {
  reduce: false,
  followOS: false,
  autoCheckUpdates: false,
  autoResume: false,
  showTabText: true,
  onlineLyrics: false,
  suggest: false,
  hotSearch: false,
  appearanceMode: scale > 1 ? 'light' : 'dark'
}
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    prefs,
    lists,
    history: [id, next.id],
    queue: [{ id, key: 'q1' }],
    current: 'q1',
    data: { [id]: song, [next.id]: next }
  })
)
let app
try {
  app = await electron.launch({
    env,
    args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=' + scale]
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(5500)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  const win = await app.browserWindow(w)
  const root = w.locator('.popup-menu:not(.child-menu)')
  const child = w.locator('.popup-menu.child-menu')
  const key = (name) => w.keyboard.press(name)
  const button = (name) => w.getByRole('button', { name, exact: true }).first()
  const row = w.locator('.hist-row').first()
  const main = button('主菜单')
  const detach = (target) => target.waitFor({ state: 'detached' })
  const exit = () => w.mouse.move(6, 5)
  const show = async (target) => {
    await target.waitFor()
    await target.evaluate((el) => Promise.allSettled(el.getAnimations().map((a) => a.finished)))
  }
  const mark = (menu) => menu.locator('.menu-highlight').evaluate((el) => getComputedStyle(el).opacity)
  const snapshot = async (name) => {
    if (!shots) return
    const bytes = await win.evaluate(async (win) =>
      (await win.webContents.capturePage()).toPNG().toString('base64')
    )
    writeFileSync(join(shots, 'overlay-' + scale + '-' + name + '.png'), Buffer.from(bytes, 'base64'))
  }
  await w.locator('main').waitFor()
  const cdp = await w.context().newCDPSession(w)
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false })
  await w.evaluate(() => {
    window.testFocus = []
    for (const name of ['blur', 'focus']) {
      window.addEventListener(name, (e) => {
        if (e.isTrusted) window.testFocus.push(name)
      })
    }
  })
  const loseFocus = async () => {
    await w.evaluate(() => {
      window.testFocus = []
    })
    await win.evaluate((b) => b.blurWebView())
    await w.waitForFunction(() => !document.hasFocus())
    await win.evaluate((b) => b.focusOnWebView())
    await w.waitForFunction(() => document.hasFocus())
    assert.deepEqual(await w.evaluate(() => window.testFocus), ['blur', 'focus'])
  }
  const focused = async (target) => {
    assert.ok(
      await target.evaluate((el) => el === document.activeElement),
      String(target) + ' should regain focus'
    )
  }
  const clear = async () => {
    await detach(w.locator('.menu-exit').first())
    assert.equal(await w.locator('.popup-menu').count(), 0)
    assert.equal(await w.locator('button[aria-haspopup="menu"][aria-expanded=true]').count(), 0)
  }
  const entries = root.locator('button:enabled')
  const add = root.getByRole('menuitem', { name: '添加到歌单' })
  const save = w.locator('.hist-create')
  const more = w.locator('.dock-card .track-more')
  const info = w.locator('.track-info')
  const artButton = info.locator('[aria-label^="查看封面"]')
  const photo = w.locator('.photo-view')
  const openAdd = async () => {
    await row.click({ button: 'right' })
    await add.hover()
    await show(child)
  }
  for (const [width, height] of [
    [1120, 760],
    [720, 530]
  ]) {
    await win.evaluate((b, size) => b.setContentSize(...size), [width, height])
    const viewport = await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])
    console.log('Viewport', viewport)
    assert.equal(viewport[2], scale)
    const mainExit = await watchHover(main)
    await main.click()
    await show(root)
    await entries.nth(1).hover()
    await key('ArrowDown')
    assert.equal(await mark(root), '1')
    await exit()
    assert.equal(await mark(root), '0', 'A keyboard highlight remained after the pointer left')
    await key('Home')
    assert.equal(await mark(root), '1')
    // 即使指针已在别处，键盘也能开启高亮。
    await w.mouse.move(12, 8)
    assert.equal(await mark(root), '0')
    await key('End')
    assert.equal(await mark(root), '1')
    await w.mouse.move(-8, -8)
    assert.equal(await mark(root), '0')
    await key('Escape')
    await detach(root)
    await focused(main)
    await mainExit()
    for (let i = 0; i < 5; i++) {
      await main.click()
      await root.waitFor()
      if (i % 2) await main.click()
      else await key('Escape')
      await detach(root)
      assert.equal(await w.locator('.menu-exit .menu-highlight, .menu-exit:not([inert])').count(), 0)
    }
    await clear()
    console.log('PASS main menu, mixed input, direct exit, five rapid reversals')
    await button('播放历史').click()
    await openAdd()
    const option = child.locator('button:enabled').nth(1)
    await option.hover()
    await key('ArrowDown')
    assert.equal(await mark(child), '1')
    await exit()
    assert.equal(await mark(child), '0', 'The child highlight should retire before its exit delay')
    await detach(child)
    await focused(add)
    assert.equal(await mark(root), '0', 'Returning focus from a delayed child exit must not repaint hover')
    await detach(w.locator('.menu-exit').first())
    await snapshot('nested-' + width)
    await key('ArrowRight')
    await show(child)
    await key('ArrowLeft')
    await detach(child)
    await focused(add)
    assert.equal(await mark(root), '1', 'ArrowLeft must retain the keyboard highlight')
    await exit()
    await w.mouse.move(8, 6)
    assert.equal(await mark(root), '0')
    await key('Escape')
    await detach(root)
    await focused(row)
    await clear()
    console.log('PASS nested playlist hover, delayed dismissal and keyboard re-entry')
    for (let i = 0; i < 3; i++) {
      await openAdd()
      if (i === 0) {
        await option.hover()
        await key('ArrowDown')
        await loseFocus()
        await detach(root)
        await clear()
        await exit()
        await focused(row)
      } else {
        await child.getByRole('menuitem', { name: '新建歌单' }).click()
        await save.waitFor()
        await detach(root)
        if (i === 1) {
          const name = save.locator('input.name')
          await focused(name)
          assert.equal(await name.inputValue(), '我的听歌足迹')
          await name.dispatchEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true })
          await focused(name)
          assert.equal(await name.inputValue(), '我的听歌足迹')
          await key('Escape')
        } else await save.getByRole('button', { name: '取消', exact: true }).click()
        await detach(save)
        await exit()
        await clear()
        await focused(row)
      }
    }
    console.log('PASS trusted WebView blur and focus, child action to dialog, keyboard and pointer cancel')
    const neighbor = w.locator('.hist-row').nth(1)
    for (let i = 0; i < 3; i++) {
      await row.click({ button: 'right' })
      await add.waitFor()
      // 首个菜单仍打开时右击另一入口。
      await neighbor.click({ button: 'right', position: { x: 96, y: 16 } })
      await add.waitFor()
      assert.equal(await root.count(), 1)
      await key('Escape')
      await detach(root)
      await focused(neighbor)
      await exit()
      assert.equal(await row.evaluate((el) => el.matches(':hover, :focus-within')), false)
    }
    for (let i = 0; i < 4; i++) {
      await row.click({ button: 'right' })
      await add.waitFor()
      if (i % 2) await add.hover()
      await key('Escape')
      await detach(root)
      await focused(row)
    }
    await row.click({ button: 'right' })
    await add.hover()
    await button('搜索').click()
    await w.locator('.lookup-field').waitFor()
    await button('播放历史').click()
    await row.waitFor()
    await exit()
    await clear()
    console.log('PASS rapid right clicks, interrupted dwell and return from search')
    const infoExit = await watchHover(more)
    for (let i = 0; i < 2; i++) {
      await more.click()
      await w.getByRole('menuitem', { name: '歌曲信息' }).click()
      await info.waitFor()
      await detach(root)
      await artButton.click()
      await photo.waitFor()
      if (i === 0) {
        await w.waitForFunction(() => document.querySelector('.photo-view img')?.naturalWidth > 1)
        const rotate = photo.getByRole('button', { name: '向右旋转' })
        const rotateExit = await watchHover(rotate)
        await rotate.click()
        await key('Tab')
        await rotateExit()
        await loseFocus()
        await snapshot('photo-' + width)
        await key('Escape')
      } else {
        await photo.getByRole('button', { name: '关闭图片' }).click()
      }
      await detach(photo)
      await focused(artButton)
      await key('Escape')
      await detach(info)
      await focused(more)
      await infoExit()
    }
    await clear()
    console.log('PASS track information, album art, rotate, blur, Esc and pointer return')
  }
  assert.deepEqual(errors, [])
} finally {
  await app?.close()
  profile.remove()
}
