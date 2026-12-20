import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const profile = mkdtempSync(join(tmpdir(), '轻音 工具 '))
const packaged = process.argv.includes('--packaged')
const live = process.argv.includes('--live')
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
const launch = () =>
  electron.launch({
    env,
    args: packaged ? ['--mute-audio'] : [resolve('.'), '--mute-audio'],
    executablePath: packaged ? resolve('dist/win-unpacked/LightMusic.exe') : undefined
  })
let app = await launch()
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(10000)
  await w.waitForSelector('main')
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const read = () => w.evaluate(() => window.light.initial())
  await app.evaluate(
    (_, [live, png]) => {
      const network = globalThis.fetch
      globalThis.fetch = async (input, init) => {
        const u = new URL(input)
        if (u.pathname === '/eapi/cloudsearch/pc') {
          const decipher = process
            .getBuiltinModule('node:crypto')
            .createDecipheriv('aes-128-ecb', 'e82ckenh8dichen8', null)
          const { s, type, offset } = JSON.parse(
            Buffer.concat([
              decipher.update(Buffer.from(String(init?.body).slice(7), 'hex')),
              decipher.final()
            ])
              .toString()
              .split('-36cd479b6b5-')[1]
          )
          if (type === 1014) return Response.json({ code: 200, result: { videos: [] } })
          if (type === 1004) {
            if (!s.includes('示例曲目')) throw Error('Missing search term')
            const mvs = Array.from({ length: offset === 0 ? 30 : offset === 30 ? 1 : 0 }, (_, i) => ({
              id: 34 + offset + i,
              name: '示例视频 ' + (offset + i),
              artistName: '测试',
              duration: 90000
            }))
            return Response.json({ code: 200, result: { mvs } })
          }
          return Response.json({
            result: {
              songs: [{ id: 186016, name: '示例曲目', artists: [{ name: '测试' }], duration: 220000 }]
            }
          })
        }
        if (live) return network(input, init)
        if (u.pathname === '/api/music/sheet/list/v1')
          return Response.json({
            code: 200,
            data: {
              musicSheetSimpleInfoVOS: [
                {
                  id: 555,
                  name: '钢琴谱',
                  musicKey: 'A♭',
                  playVersion: '独奏版',
                  totalPageSize: 12,
                  coverImageUrl: 'https://p1.music.126.net/page.png',
                  bpm: 112
                },
                { id: 556, name: '吉他谱', playVersion: '弹唱版', totalPageSize: 3 }
              ]
            }
          })
        if (u.pathname === '/api/music/sheet/preview/info')
          return Response.json({
            code: 200,
            data:
              u.searchParams.get('id') === '555'
                ? [{ url: 'https://p1.music.126.net/page.png' }, { url: 'https://p1.music.126.net/b.png' }]
                : []
          })
        if (u.hostname === 'p1.music.126.net')
          return new Response(Buffer.from(png, 'base64'), { headers: { 'Content-Type': 'image/png' } })
        throw Error('Unexpected service')
      }
    },
    [live, readFileSync('resources/theme/images/default.png', 'base64')]
  )
  const id = await w.evaluate(async () => (await window.light.search('示例曲目', 'NC', 1))[0].id)
  await send({ type: 'addTo', ids: [id], list: 'local' })
  const row = w.locator('.track.item').first()
  await row.click({ button: 'right' })
  await w.getByRole('menuitem', { name: '查看曲谱' }).click()
  const list = w.locator('.tool-row')
  await list.first().waitFor()
  if (live) {
    console.log('Live sheets', await list.count())
    await list.first().click()
    await w.waitForFunction(
      () =>
        document.querySelector('.score-view img') ||
        document.querySelector('.song-tools .body p')?.innerText.includes('未提供')
    )
    console.log('Live preview available', (await w.locator('.score-view img').count()) > 0)
  } else {
    assert.equal(await list.count(), 2)
    await w.getByLabel('筛选曲谱').fill('独奏')
    assert.equal(await list.count(), 1)
    await list.first().press('Shift+F10')
    await w.getByRole('menuitem', { name: '打开曲谱', exact: true }).click()
    await w.waitForFunction(() => document.querySelector('.score-view img')?.naturalWidth > 0)
    await w.getByRole('button', { name: '放大', exact: true }).last().click()
    assert.equal(
      await w
        .locator('.score-view img')
        .first()
        .evaluate((el) => el.style.width),
      '125%'
    )
    await w.keyboard.press('ArrowRight')
    await w.getByAltText('钢琴谱 · 2').waitFor()
    await w.keyboard.press('Escape')
    await w.getByLabel('筛选曲谱').fill('')
    await list.nth(1).click()
    await w.getByText(/来源未提供可公开预览/).waitFor()
    console.log('PASS sheet metadata, filter, navigation, image proxy, zoom, empty preview')
  }
  await w.getByRole('dialog', { name: '曲谱' }).getByRole('button', { name: '关闭', exact: true }).click()
  if (!live) {
    await row.click({ button: 'right' })
    await w.getByRole('menuitem', { name: '查找 MV' }).click()
    const videos = w.getByRole('dialog', { name: 'MV', exact: true })
    await videos.getByText('示例视频 0', { exact: true }).waitFor()
    await videos.locator('.tool-row').first().click({ button: 'right' })
    await w.getByRole('menuitem', { name: '播放', exact: true }).waitFor()
    await w.keyboard.press('Escape')
    await videos.getByLabel('视频来源').selectOption('NC')
    await videos.getByText('示例视频 29', { exact: true }).waitFor()
    await videos.locator('.body').evaluate((el) => (el.scrollTop = el.scrollHeight))
    await videos.getByText('示例视频 30', { exact: true }).waitFor()
    assert.equal(await videos.getByText('示例视频 0', { exact: true }).count(), 1)
    await videos.getByRole('button', { name: '关闭', exact: true }).click()
    console.log('PASS MV search from track, filter by source and paginate')
  }
  await send({
    type: 'settings',
    patch: { miniHide: false, miniEdge: 'right', miniPosition: 300, miniWidth: 520, showSeekButtons: true }
  })
  const win = app.waitForEvent('window')
  await send({ type: 'mini' })
  const mini = await win
  await mini.waitForSelector('.mini')
  const inspect = () =>
    app.evaluate(({ BrowserWindow, screen }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith('#mini'))
      const box = w.getBounds()
      return { box, area: screen.getDisplayMatching(box).workArea }
    })
  const initial = await inspect()
  assert(Math.abs(initial.box.width - 520) <= 2)
  assert(Math.abs(initial.box.x + initial.box.width - initial.area.x - initial.area.width) <= 2)
  await mini.getByRole('button', { name: '更多操作' }).click()
  await mini.getByRole('tab', { name: '窗口' }).click()
  // Switching edges keeps the chosen offset. Docking from free mode starts centered.
  await mini.getByRole('button', { name: '顶部', exact: true }).click()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.miniEdge === 'top')
  assert.equal((await read()).prefs.miniPosition, 300)
  await mini.getByRole('button', { name: '自由', exact: true }).click()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.miniEdge === 'free')
  await mini.getByRole('button', { name: '底部', exact: true }).click()
  await mini.keyboard.press('Escape')
  await mini.waitForFunction(() => Math.abs(innerHeight - 88) <= 2)
  // Wait for the final frames, which round to the same CSS height at 125% DPI.
  await mini.waitForTimeout(240)
  await w.waitForFunction(async () => (await window.light.initial()).prefs.miniEdge === 'bottom')
  const next = await inspect()
  assert(Math.abs(next.box.y + next.box.height - next.area.y - next.area.height) <= 2)
  assert.equal((await read()).prefs.miniPosition, 500)
  await w.waitForTimeout(500)
  assert.equal((await read()).prefs.miniWidth, 520)
  assert.deepEqual((await inspect()).box, next.box)
  await send({ type: 'mini' })
  await app.close()
  app = await launch()
  const again = await app.firstWindow()
  await again.waitForSelector('main')
  const restored = await again.evaluate(() => window.light.initial())
  assert.equal(restored.prefs.miniWidth, 520)
  assert.equal(restored.prefs.miniEdge, 'bottom')
  assert.equal(restored.prefs.showSeekButtons, true)
  assert.deepEqual(errors, [])
  console.log('PASS mini controls, edge placement, width and restart')
} finally {
  await app?.close()
}
