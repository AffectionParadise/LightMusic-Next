// 固定目录响应，只验证真实窗口中的分类切换、提交、恢复与请求先后顺序。
import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempDisposableSync, mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-search-id-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', e => errors.push(e.message))
  w.setDefaultTimeout(6500)
  await w.locator('main').waitFor()
  const settings = patch => w.evaluate(patch => window.light.send({ type: 'settings', patch }), patch)
  await settings({ hotSearch: false, suggest: false, rememberSources: false, reduce: false,
    language: 'zh', languageSystem: false, followOS: false, theme: 'default' })
  await app.evaluate(({ ipcMain, BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setContentSize(1210, 770)
    globalThis.idCalls = []
    globalThis.idInfo = []
    for (const kind of ['artist', 'rank', 'playlist', 'user', 'radio']) {
      ipcMain.removeHandler(kind + '-info')
      ipcMain.handle(kind + '-info', (_, source, id) => {
        globalThis.idInfo.push({ source, kind, id })
        return { item: { source, kind, id, name: kind + ' ' + id }, tags: [] }
      })
    }
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', async (_, kind, term, page, source, retry) => {
      globalThis.idCalls.push({ kind, term, page, source, retry })
      const empty = { items: [], songs: [], more: false }
      if (term === '111') await new Promise(resolve => { globalThis.resolveId = resolve })
      if (term === '18905' && !retry) throw Error('catalog-timeout')
      if (term === '222') return empty
      if (term === '4559') return { ...empty, artistMid: 'emptyArtist' }
      if (term === '333') return { ...empty, failed: [source] }
      if (term === '444') throw Error('catalog-missing')
      if (term === '555' || (source === 'GG' && kind === 'userId')) throw Error('catalog-restricted')
      if (source === 'HF' && kind === 'userId') throw Error('catalog-hfMaintenance')
      const song = { id: source + term, source, name: '示例 ' + term, artist: '艺人', duration: 230, format: source }
      return {
        ...empty, songs: [song],
        album: kind === 'albumId' ? { item: { kind: 'album', source, id: term, name: term }, tags: [] } : undefined,
        artistMid: kind === 'artistId' && term === '4558' ? '0025NhlN2yWrP4' : undefined
      }
    })
  })
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  const p = w.locator('.search-page')
  const input = p.locator('.lookup-field input')
  const source = p.locator('.source-picker select')
  const ring = p.locator('.source-change-ring')
  const switched = p.locator('.lookup-heading .source-picker[data-switched]')
  const back = p.locator('.result-back')
  const card = p.locator('.lookup-id-card')
  const reason = card.locator('.lookup-id-reason')
  const done = p.locator('.catalogue-scroll[aria-busy=false]')
  const capture = async name => {
    if (shots) await p.screenshot({ path: join(shots, name + '.png') })
  }
  const choose = async kind => {
    const button = p.locator('.lookup-tabs button[data-kind="' + kind + '"]')
    if (await button.isVisible()) await button.click()
    else await p.locator('.lookup-more select').selectOption(kind)
    await p.locator('.lookup-tabs [data-kind="' + kind + '"][aria-pressed=true]').waitFor()
  }
  const calls = () => app.evaluate(() => globalThis.idCalls)
  const submit = async value => {
    await input.fill(value)
    await input.press('Enter')
  }
  const restored = async value => {
    await input.waitFor()
    assert.equal(await input.inputValue(), value)
    assert.ok(await input.evaluate(el => el === document.activeElement))
  }
  const leave = async value => {
    await back.click()
    await restored(value)
  }
  await source.selectOption('KW')
  await choose('artist')
  assert.equal(await source.inputValue(), 'KW')
  assert.equal(await switched.count(), 0)
  await choose('programSearch')
  await switched.waitFor()
  assert.equal(await source.inputValue(), 'ALL')
  assert.match(await p.locator('.lookup-announcement').textContent(), /酷我.*节目.*全部音源/)
  assert.ok(await input.evaluate(el => document.activeElement === el))
  const motion = await ring.evaluate(el => {
    const anim = el.getAnimations().find(a => a.animationName === 'lookup-source-arrive')
    if (!anim) return []
    const frames = [0, 0.2, 0.54, 1].map(fraction => {
      anim.currentTime = fraction * anim.effect.getTiming().duration
      const style = getComputedStyle(el)
      return [Number(style.opacity), Number(style.scale), el.closest('label').offsetWidth]
    })
    anim.currentTime = 320
    return frames
  })
  assert.equal(motion.length, 4)
  assert.ok(motion[0][0] < motion[1][0] && motion[1][1] > 1 && motion[2][1] === 1 && motion[3][1] === 1)
  assert.ok(motion.every(frame => frame[2] === motion[0][2]))
  await capture('source-auto')
  await source.selectOption('NC')
  assert.equal(await switched.count(), 0)
  await choose('playlistId')
  assert.equal(await switched.count(), 0)
  await source.selectOption('BI')
  await choose('albumId')
  await switched.waitFor()
  assert.equal(await source.inputValue(), 'NC')
  await capture('source-id')
  await switched.waitFor({ state: 'detached' })
  await w.waitForFunction(() => getComputedStyle(document.querySelector('.source-change-ring')).opacity === '0')
  assert.equal(await p.locator('.lookup-announcement').textContent(), '')
  await w.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' })
  await choose('playlistId')
  await source.selectOption('BI')
  await choose('albumId')
  await switched.waitFor()
  const simple = await ring.evaluate(el => {
    const style = getComputedStyle(el)
    return [style.animationName, style.opacity, style.borderTopStyle]
  })
  assert.deepEqual(simple, ['none', '1', 'solid'])
  await source.focus()
  await w.waitForFunction(() => getComputedStyle(document.querySelector('.source-change-ring')).opacity === '0')
  await w.emulateMedia({ reducedMotion: 'no-preference', forcedColors: 'none' })
  console.log('PASS automatic source change, manual selection, motion frames, contrast and cleanup')

  await submit('https://music.163.com/#/discover/toplist?id=3778678')
  await p.locator('#lookup-problem').waitFor()
  assert.match(await p.locator('#lookup-problem').innerText(), /榜单/)
  assert.equal((await calls()).length, 0)
  await submit('18905')
  await done.waitFor()
  await reason.waitFor()
  assert.match(await reason.innerText(), /超时/)
  assert.equal(await back.count(), 1)
  assert.equal(await p.locator('.playlist-summary, .discoveryTitle .pill').count(), 0)
  assert.equal(await card.locator('.primary').count(), 1)
  await capture('id-timeout')
  await card.locator('.primary').click()
  await done.locator('.resource-song').first().waitFor()
  await card.waitFor({ state: 'detached' })
  assert.equal((await calls()).length, 2)
  assert.deepEqual((await calls())[1], { kind: 'albumId', term: '18905', source: 'NC', page: 1, retry: true })
  assert.ok(await back.evaluate(el => el === document.activeElement))
  await leave('18905')
  await submit('111')
  await p.locator('.catalogue-scroll[aria-busy=true] .busy-indicator').waitFor()
  await w.keyboard.press('Alt+ArrowLeft')
  await restored('111')
  await submit('333')
  await done.waitFor()
  await app.evaluate(() => globalThis.resolveId())
  await reason.waitFor()
  assert.match(await reason.innerText(), /未能返回数据/)
  assert.equal(await p.locator('.resource-song').count(), 0)
  await card.locator('button').first().click()
  await restored('333')
  console.log('PASS invalid input, single retry, keyboard return and late reply')

  const link = 'https://music.163.com/#/discover/toplist?id=3778678'
  await choose('rankId')
  await source.selectOption('QQ')
  await submit(link)
  await done.locator('.resource-song').first().waitFor()
  assert.equal((await calls()).at(-1).term, '3778678')
  assert.equal((await calls()).at(-1).source, 'NC')
  await leave(link)
  await choose('artistId')
  await source.selectOption('QQ')
  await submit('4558')
  await done.locator('.playlist-summary').getByText(/0025NhlN2yWrP4/).first().waitFor()
  assert.deepEqual(await app.evaluate(() => globalThis.idInfo.filter(c => c.kind === 'artist').map(c => c.id)), ['0025NhlN2yWrP4'])
  await leave('4558')
  await submit('4559')
  await reason.waitFor()
  await card.locator('.primary').click()
  await done.waitFor()
  assert.equal((await calls()).at(-1).term, '4559')
  await leave('4559')
  await choose('userId')
  await source.selectOption('NC')
  await submit('222')
  await reason.waitFor()
  assert.match(await reason.innerText(), /公开内容/)
  await card.getByText('其他分类').click()
  await p.locator('.profile-tabs').waitFor()
  await leave('222')
  console.log('PASS chart link, QQ singer identity, empty public list with other sections')

  await settings({ language: 'en', reduce: true, theme: 'day' })
  await p.locator('.lookup-heading h1').filter({ hasText: 'Search' }).waitFor()
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.setMinimumSize(420, 400)
    win.setContentSize(720, 560)
    win.webContents.setZoomFactor(1.25)
  })
  await source.selectOption('BI')
  await choose('albumId')
  await switched.waitFor()
  assert.equal(await ring.evaluate(el => getComputedStyle(el).animationName), 'none')
  for (const [value, expected] of [['444', /not found/i], ['555', /restricted/i]]) {
    await submit(value)
    await done.waitFor()
    await reason.waitFor()
    assert.match(await reason.innerText(), expected)
    assert.ok(await card.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    assert.ok(await card.locator('.primary').evaluate(el => {
      const b = el.getBoundingClientRect()
      return b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight &&
        el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
    }))
    if (shots && value === '444') {
      // Electron 的页面已应用缩放，按 CSS 尺寸二次截取会裁掉重试按钮。
      const image = await app.evaluate(async ({ BrowserWindow }) =>
        (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64')
      )
      writeFileSync(join(shots, 'id-missing-en.png'), Buffer.from(image, 'base64'))
    }
    await leave(value)
  }
  console.log('PASS English, narrow viewport, reduced motion, missing and restricted IDs')

  await choose('userId')
  for (const [site, id, en, zh] of [
    ['GG', '1', /profile and its posts is restricted/, /限制查看此用户的资料和作品/],
    ['HF', 'singer_19', /under maintenance/, /正在维护/]
  ]) {
    await source.selectOption(site)
    await submit(id)
    await done.waitFor()
    assert.match(await reason.innerText(), en)
    assert.equal(await card.locator('bdi').textContent(), id)
    const before = (await calls()).length
    await card.locator('.primary').click()
    await done.waitFor()
    assert.match(await reason.innerText(), en)
    const requests = (await calls()).slice(before)
    assert.deepEqual(requests, [{ kind: 'userId', term: id, source: site, page: 1, retry: true }])
    await leave(id)
    await settings({ language: 'zh' })
    await p.getByRole('group', { name: '音源搜索方式' }).waitFor()
    await submit(id)
    await done.waitFor()
    assert.match(await reason.innerText(), zh)
    await leave(id)
    await settings({ language: 'en' })
    await p.getByRole('group', { name: 'Source search modes' }).waitFor()
  }
  assert.deepEqual(errors, [])
  console.log('PASS forum access and maintenance feedback, single retry and input restore')
} finally {
  await app.close()
  profile.remove()
}
