// Exercise the real worker and filesystem watcher in a private profile.
// Only OS folder selection is stubbed, and no metadata request is approved.
import { _electron as electron } from 'playwright'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { answerPrompt } from '../helpers/decision.mjs'

const temp = mkdtempSync(join(tmpdir(), 'lightmusic-local-'))
const profile = join(temp, 'profile'),
  dir = join(temp, 'Studio Library')
const sub = join(dir, 'Extras')
const shots = resolve('.scratch/runs/local-library')
for (const path of [profile, dir, sub, join(dir, 'Drafts'), shots]) mkdirSync(path, { recursive: true })
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {},
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: [] },
      { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }
    ],
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      hotSearch: false,
      suggest: false,
      reduce: true,
      followOS: false,
      theme: 'default'
    }
  })
)
const data = Buffer.alloc(16044)
data.write('RIFF')
data.writeUInt32LE(data.length - 8, 4)
data.write('WAVEfmt ', 8)
data.writeUInt32LE(16, 16)
data.writeUInt16LE(1, 20)
data.writeUInt16LE(1, 22)
data.writeUInt32LE(8000, 24)
data.writeUInt32LE(16000, 28)
data.writeUInt16LE(2, 32)
data.writeUInt16LE(16, 34)
data.write('data', 36)
data.writeUInt32LE(data.length - 44, 40)
const wav = (name) => writeFileSync(join(dir, name + '.wav'), data)
wav('Aurora - Home')
wav('Extras/Bonus')
wav('Drafts/Sketch')
wav('Hidden')
writeFileSync(join(dir, '.foliaignore'), 'Hidden.wav')
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const launch = () =>
  electron.launch({ env, args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1'] })
let app
try {
  app = await launch()
  const errors = []
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  w.on('pageerror', (e) => errors.push(e.message))
  const send = (cmd) => w.evaluate((cmd) => window.light.send(cmd), cmd)
  const report = async () => JSON.parse(await send({ type: 'librarySettings', action: 'status' }))
  const read = () => w.evaluate(() => window.light.initial())
  const button = (name) => w.getByRole('button', { name, exact: true })
  const setting = (key) => w.locator('[data-pref="' + key + '"]')
  const toggle = async (key, on) => {
    await setting(key).locator('input').click()
    await w.waitForFunction(
      async ([key, on]) => (await window.light.initial()).prefs[key] === on,
      [key, on]
    )
  }
  const pick = async (path) =>
    app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
    }, path)
  const page = w.locator('.pref-page[data-page="local"]')
  const shot = async (name) => {
    await w.mouse.move(4, 4)
    await w
      .locator('.settings .dialog')
      .screenshot({ path: join(shots, name + '.png'), animations: 'disabled' })
  }
  await button('设置').first().click()
  await w.locator('.pref-grid nav [data-page="local"]').click()
  await page.getByText('0 首本地音频').waitFor()
  assert(await setting('catalogWatch').locator('input').isDisabled())
  await toggle('recursive', true)
  await pick(dir)
  await button('登记目录').click()
  const card = w.locator('.library-folder')
  await card.waitFor()
  const id = (await read()).catalogRoots[0].id
  await card.locator('.library-folder-head').click({ button: 'right' })
  await w.getByRole('menuitem', { name: '复扫' }).waitFor()
  await w.getByRole('menuitem', { name: '忽略规则' }).click()
  const editor = card.locator('textarea')
  await editor.fill('Drafts/')
  await button('保存规则').click()
  await card.getByText(/忽略规则已保存/).waitFor()
  assert.equal((await report()).folders[id].rules, 'Drafts/')
  assert.equal(readFileSync(join(dir, '.foliaignore'), 'utf8'), 'Hidden.wav')
  await pick(temp)
  await button('忽略子目录').click()
  await card.getByText(/请选择此音乐目录内/).waitFor()
  assert.deepEqual((await report()).folders[id].ignored, [])
  await pick(sub)
  await button('忽略子目录').click()
  await card.locator('.library-excluded').waitFor()
  assert.deepEqual((await report()).folders[id].ignored, ['Extras'])
  await button('复扫').click()
  await answerPrompt(w, 'settings')
  const preview = await answerPrompt(w, 'playlist')
  assert.match(preview.detail, /新增 1 首/)
  await card.getByText(/发现 1 个媒体文件/).waitFor()
  assert.equal((await read()).lists[0].ids.length, 1)
  assert.deepEqual((await report()).folders[id].last.files, ['.foliaignore'])
  await card.locator('.library-excluded button').click()
  await card.locator('.library-excluded').waitFor({ state: 'hidden' })
  await button('忽略规则').click()
  const watch = setting('catalogWatch').locator('input')
  await watch.click()
  await answerPrompt(w, 'settings', 'cancel')
  assert.equal((await report()).folders[id].watch, false)
  await watch.click()
  await answerPrompt(w, 'settings')
  const waitCount = async (win, n) =>
    win.waitForFunction(
      async (count) =>
        (await window.light.initial()).lists.find((l) => l.id === 'local').ids.length === count,
      n
    )
  await waitCount(w, 2)
  wav('New Arrival')
  await waitCount(w, 3)
  await card.getByText(/发现 3 个媒体文件/).waitFor()
  assert.deepEqual(
    (await read()).lists[0].ids.map((id) => id.length),
    [64, 64, 64]
  )
  await page.evaluate((el) => (el.scrollTop = 0))
  await shot('folders')
  await w.locator('.pref-anchors button').filter({ hasText: '在线补全' }).click()
  await toggle('fillAlbum', true)
  await toggle('fillCover', true)
  await button('开始补全').click()
  const fill = await answerPrompt(w, 'settings', 'cancel')
  assert.match(fill.detail, /1 首歌曲/)
  assert.equal((await report()).matching.state, 'idle')
  await shot('matching')
  await toggle('onlineLyrics', true)
  await setting('localLyricsPriority').getByRole('button', { name: '在线优先' }).click()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.localLyricsPriority === 'online')
  await toggle('onlineLyrics', false)
  await setting('localLyricsPriority').waitFor({ state: 'hidden' })
  await send({ type: 'settings', patch: { language: 'en', theme: 'day' } })
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .setContentSize(690, 490)
  )
  await button('Ignore rules').click()
  await editor.waitFor()
  await editor.scrollIntoViewIfNeeded()
  await shot('rules-en')
  assert.deepEqual(
    await page
      .locator('.pref-card,.library-folder,.library-editor,.library-fields,.library-overview,.setting-line')
      .evaluateAll((nodes) =>
        nodes.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className)
      ),
    []
  )
  await w.locator('.pref-grid nav [data-page="lyrics"]').click()
  await button('Local library · Lyrics priority').click()
  await w.waitForFunction(() => document.activeElement?.matches('[data-pref="onlineLyrics"] input'))
  assert.deepEqual(errors, [])
  await app.close()
  wav('After restart')
  app = await launch()
  const next = await app.firstWindow()
  next.setDefaultTimeout(8000)
  await waitCount(next, 4)
  await next.locator('main').waitFor()
  assert.deepEqual(await next.pageErrors(), [])
  const current = await next.evaluate(() => window.light.initial())
  assert.equal(current.prefs.fillCover, true)
  assert.equal(current.prefs.localLyricsPriority, 'online')
  const saved = JSON.parse(
    await next.evaluate(() => window.light.send({ type: 'librarySettings', action: 'status' }))
  )
  assert.equal(saved.folders[id].watch, true)
  assert.equal(saved.folders[id].rules, 'Drafts/')
  await next.evaluate(() => window.light.send({ type: 'catalogWatch', enabled: false }))
  const remove = next.evaluate(
    (id) => window.light.send({ type: 'catalogRoots', action: 'remove', id }),
    id
  )
  await answerPrompt(next, 'settings')
  await remove
  assert.equal((await next.evaluate(() => window.light.initial())).catalogRoots.length, 0)
  const offline = join(temp, 'offline')
  await pick(offline)
  const command = (cmd) => next.evaluate((c) => window.light.send(c), cmd)
  await command({ type: 'catalogRoots', action: 'add' })
  const root = (await next.evaluate(() => window.light.initial())).catalogRoots[0]
  const enable = command({ type: 'catalogWatch', enabled: true, id: root.id })
  await answerPrompt(next, 'settings')
  await enable
  await next.waitForFunction(
    async (id) =>
      JSON.parse(await window.light.send({ type: 'librarySettings', action: 'status' })).folders[id]
        .state === 'offline',
    root.id
  )
  mkdirSync(offline)
  writeFileSync(join(offline, 'Returned.wav'), data)
  await command({ type: 'librarySettings', action: 'retry' })
  await waitCount(next, 5)
  await command({ type: 'catalogWatch', enabled: false })
  assert.deepEqual(readFileSync(join(dir, 'Aurora - Home.wav')), data)
  assert(existsSync(join(dir, 'Hidden.wav')))
  console.log(
    'PASS local settings, nested ignore rules, folder boundaries, watch opt-in and updates, metadata preview, lyric priority, narrow English, persistence and original file protection'
  )
} finally {
  await app?.close()
  rmSync(temp, { recursive: true, force: true })
}
