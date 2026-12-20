import { _electron as electron } from 'playwright'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const profile = mkdtempSync(join(tmpdir(), 'lm-player-links-'))
const id = 'c'.repeat(64)
const playlist = '夏日歌单' + 'UnbrokenPlaylistName'.repeat(3)
const t = {
  id,
  title: '陌上花开（音乐节开幕式特别演出现场版）'.repeat(3),
  artist: '夏至',
  album: '星空来信（夏日音乐节闭幕演出现场录音纪念专辑 · 完整收录版）',
  format: 'NC',
  source: 'NC',
  duration: 235,
  remote: { id: '88', releaseId: '91', mvId: '8765', credits: [{ id: '90', name: '夏至' }] }
}
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    data: { [id]: t },
    current: 'item',
    queue: [{ key: 'item', id }],
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: [id] },
      { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] },
      { id: 'summer', kind: 'local', title: playlist, ids: [id] }
    ],
    prefs: {
      reduce: true,
      onlineLyrics: false,
      hotSearch: false,
      suggest: false,
      autoResume: false,
      style: 'normal'
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
const w = await app.firstWindow()
w.setDefaultTimeout(6000)
const $ = (selector) => w.locator(selector)
const errors = []
w.on('pageerror', (e) => errors.push(e.message))
try {
  await $('main').waitFor()
  await app.evaluate(({ BrowserWindow }, album) => {
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .setContentSize(1140, 720)
    globalThis.fetch = async (input) => {
      const url = new URL(input.url || input)
      const songs = [{ id: 89, name: '新歌', ar: [{ name: '夏至' }], dt: 235000 }]
      if (url.pathname.endsWith('/artist/songs')) return Response.json({ code: 200, songs })
      if (url.pathname.endsWith('/album/91'))
        return Response.json({ code: 200, songs, album: { id: 91, name: album } })
      return new Response('', { status: 404 })
    }
  }, t.album)
  const menu = $('.popup-menu')
  const opacity = () => menu.locator('.menu-highlight').evaluate((el) => getComputedStyle(el).opacity)
  const leave = async () => {
    await w.mouse.move(8, 8)
    await w.waitForTimeout(150)
    assert.equal(await opacity(), '0')
  }
  await $('.track.item').first().click({ button: 'right' })
  await menu.waitFor()
  assert.equal(await opacity(), '0')
  await menu.getByRole('menuitem').first().hover()
  assert.equal(await opacity(), '1')
  await leave()
  await w.keyboard.press('ArrowDown')
  assert.equal(await opacity(), '1')
  await w.keyboard.press('Escape')
  const list = w.getByRole('button', { name: playlist, exact: true })
  await list.click()
  const heading = $('.heading > h1')
  assert.equal(await heading.getAttribute('data-tip'), playlist)
  for (const label of [list.locator('span'), heading, $('.track.item .track-name strong').first()]) {
    assert.ok(await label.evaluate((el) => {
      const style = getComputedStyle(el)
      return el.clientWidth >= 3 * parseFloat(style.fontSize) &&
        el.scrollWidth > el.clientWidth && style.textOverflow === 'ellipsis'
    }))
  }
  assert.ok(await $('.heading').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await $('aside .nav[aria-label="搜索"]').click()
  const kind = w.getByLabel('搜索类型', { exact: true })
  await kind.selectOption('lyricSearch')
  const source = w.getByLabel('搜索音源', { exact: true })
  await source.selectOption('QQ')
  const input = $('.search-field input')
  await input.fill('未提交的歌词搜索')
  const snapshot = () =>
    w.evaluate(async () => {
      const s = await window.light.initial()
      return [s.catalogSearches, s.sourceMemory]
    })
  const before = await snapshot()
  const albumTitle = '查看专辑 · ' + t.album
  const checkAlbum = async (row) => {
    const album = row.getByRole('button', { name: albumTitle, exact: true })
    assert.equal(await album.getAttribute('data-tip'), albumTitle)
    assert.equal(await album.textContent(), t.album)
    // An overflowing inline button can be replaced in its entirety by the row's ellipsis.
    const layout = await album.evaluate((el) => {
      const artist = el.parentElement.querySelector('.credit')
      const box = el.getBoundingClientRect()
      const prefix = document.createRange()
      prefix.setStart(el.firstChild, 0)
      prefix.setEnd(el.firstChild, 4)
      const visible = prefix.getBoundingClientRect()
      return {
        artistFits: artist.scrollWidth <= artist.clientWidth,
        inside: box.right <= el.parentElement.getBoundingClientRect().right + 1,
        prefix: visible.width > 0 && visible.left >= box.left - 1 && visible.right <= box.right + 1,
        truncated: el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis'
      }
    })
    assert.deepEqual(layout, { artistFits: true, inside: true, prefix: true, truncated: true })
  }
  for (const title of ['查看歌手 · 夏至', albumTitle]) {
    assert.equal(await $('footer .openSong .credit').count(), 0)
    assert.equal(await $('footer .openSong .song span').innerText(), '夏至 · ' + t.album)
    await $('footer .open-cover').click()
    await checkAlbum($('.album-meta'))
    const more = $('.album-meta .track-more')
    await more.click()
    await menu.waitFor()
    assert.equal(await opacity(), '0')
    await menu.locator('.track-comments').hover()
    assert.equal(await opacity(), '1')
    await leave()
    await w.keyboard.press('Escape')
    await more.press('Enter')
    await menu.waitFor()
    assert.equal(await opacity(), '1')
    await w.keyboard.press('Escape')
    await $('.album-meta').locator('[data-tip*='+JSON.stringify(title)+']').click()
    await $('.player-credit-page .resource-song').first().waitFor()
    await $('.player-credit-page').getByRole('button', { name: 'Back', exact: true }).click()
    await input.waitFor()
    assert.equal(await kind.inputValue(), 'lyricSearch')
    assert.equal(await source.inputValue(), 'QQ')
    assert.equal(await input.inputValue(), '未提交的歌词搜索')
    assert.deepEqual(await snapshot(), before)
  }
  const win = await app.browserWindow(w)
  await win.evaluate((win) => win.setContentSize(865, 650))
  await $('footer .cover-trigger').click()
  await checkAlbum($('.browse-meta'))
  await $('footer .cover-trigger').click()
  await $('.album-meta').waitFor()
  await w.keyboard.press('Escape')
  await $('aside .nav[aria-label="播放队列"]').click()
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'en' } }))
  const row = $('.queue-entry.current')
  await row.getByText('Current', { exact: true }).waitFor()
  await row.locator('.bound-mv').waitFor()
  for (const width of [350, 406]) {
    await $('.queue-board').evaluate((el, width) => (el.style.width = width + 'px'), width)
    assert.ok(await row.locator('.track-name strong').evaluate((el) => {
      const style = getComputedStyle(el)
      return el.clientWidth >= 2 * parseFloat(style.fontSize) && el.scrollWidth > el.clientWidth
    }), 'Title beside MV and Current at ' + width)
  }
  assert.deepEqual(errors, [])
  console.log('Pointer and keyboard menus, static footer and independent player credits passed')
} catch (e) {
  console.error((await $('body').innerText()).slice(0, 400), errors)
  throw e
} finally {
  await app.close()
}
