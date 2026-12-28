import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
const packaged = process.argv.includes('--packaged')
const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), '轻音 歌手资料 ')) }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  env,
  args: packaged ? ['--mute-audio'] : [resolve('.'), '--mute-audio'],
  executablePath: packaged
    ? resolve(process.env.PACKAGED_EXE || 'dist/win-unpacked/LightMusic.exe')
    : undefined
})
const w = await app.firstWindow()
const errors = []
w.on('pageerror', (e) => errors.push(e.message))
w.setDefaultTimeout(6000)
try {
  await w.waitForSelector('main')
  await app.evaluate(() => {
    const calls = (globalThis.artistCalls = { profiles: 0, songs: 0 })
    globalThis.fetch = async (input, init) => {
      const u = new URL(input.url || input)
      const fail = () => new Response(null, { status: 503 })
      if (u.host !== 'music.163.com') return fail()
      const id = Number(u.searchParams.get('id'))
      const artist = { id, name: id === 123 ? '远山乐队' : id === 456 ? '微风合唱团' : '云间乐队' }
      if (u.pathname.endsWith('artist/head/info/get')) {
        if (++calls.profiles === 1) return fail()
        if (id === 456)
          await new Promise((r) => {
            globalThis.finishOldArtist = r
            init?.signal?.addEventListener(
              'abort',
              () => {
                calls.aborted = true
              },
              { once: true }
            )
          })
        return Response.json({
          code: 200,
          data: {
            artist: {
              ...artist,
              alias: ['Far Hills', 'Far Hills'],
              identities: ['独立乐队'],
              musicSize: 32,
              albumSize: 4,
              mvSize: 3,
              briefDesc:
                '<p>四位来自海边的音乐人，把散步时听到的声音写进歌里。</p><p>代表作《长夏》和《夜航》。</p><script>bad()</script>'
            }
          }
        })
      }
      if (u.pathname.endsWith('/artist/songs')) {
        calls.songs++
        const offset = Number(u.searchParams.get('offset'))
        return Response.json({
          code: 200,
          total: 32,
          more: !offset,
          songs: Array.from({ length: offset ? 2 : 30 }, (_, i) => ({
            id: id * 100 + i + offset,
            name: artist.name + ' · 夜航 ' + (i + offset + 1),
            ar: [artist],
            al: { id: 888, name: '长夏' },
            dt: 196000
          }))
        })
      }
      if (u.pathname.includes('/artist/albums/'))
        return Response.json({ code: 200, hotAlbums: [{ id: 147, name: '海上四季', artists: [artist] }] })
      if (u.pathname.endsWith('/discovery/simiArtist'))
        return Response.json({ code: 200, artists: [{ id: 456, name: '微风合唱团' }] })
      return fail()
    }
  })
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await w.getByLabel('搜索类型', { exact: true }).selectOption('artistId')
  const picker = w.getByLabel('搜索音源', { exact: true })
  await picker.selectOption('QQ')
  const q = w.getByLabel('输入歌手 ID', { exact: true })
  const search = async (value) => {
    await q.fill(value)
    await q.press('Enter')
  }
  const btn = (name) => w.getByRole('button', { name, exact: true })
  const see = (t) => w.getByText(t, { exact: true }).first().waitFor()
  await search('https://music.163.com.invalid/artist?id=123')
  assert(await q.evaluate((input) => input.validity.customError))
  await search('https://music.163.com/#/artist?id=123&share=private')

  const summary = w.locator('.artist-summary')
  const calls = () => app.evaluate(() => globalThis.artistCalls)
  await see('远山乐队 · 夜航 1')
  const firstSong = w.locator('.resource-song').first()
  assert.equal(await firstSong.locator('.credit').filter({ hasText: '远山乐队' }).count(), 0)
  assert.equal(await firstSong.locator('.credit').filter({ hasText: '长夏' }).count(), 1)
  await summary.locator('.playlist-retry').click()
  await see('远山乐队')
  await see('4 张专辑')
  await see('3 MV')
  await see('32 首')
  assert.equal(await picker.inputValue(), 'NC')
  assert.equal(await q.inputValue(), '123')
  assert.equal(await q.isVisible(), false)
  await w.locator('.entity-detail').waitFor()
  assert.equal((await calls()).songs, 1)
  assert.equal(await summary.locator('.playlist-tags span').count(), 2)
  assert(!(await summary.innerText()).includes('bad'))
  await btn('展开简介').click()
  await btn('收藏歌手').click()
  await summary.locator('.playlist-save[aria-pressed=true]').waitFor()
  const state = await w.evaluate(() => window.light.initial())
  assert(
    state.favorites.some(
      (t) => t.kind === 'artist' && t.source === 'NC' && t.id === '123' && t.name === '远山乐队'
    )
  )
  assert(!JSON.stringify(state.catalogSearches).includes('private'))
  if (process.argv.includes('--screenshot'))
    await w.screenshot({ path: resolve('.scratch/runs/screenshots/artist-info.png') })
  const scroll = w.locator('.catalogue-scroll')
  await scroll.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await see('远山乐队 · 夜航 32')
  assert.equal(await scroll.locator('.resource-song').count(), 32)
  await btn('相似歌手').click()
  await see('微风合唱团')
  const moving = async (selector) => {
    const key = 'artist-456'
    await w.waitForFunction((key) => document.getAnimations().some(
      a => a.id === 'entity-cover' && a.effect.target.dataset.coverFlight === key
    ), key)
    const frames = await w.evaluate(async ({ selector, key }) => {
      const dest = document.querySelector(selector)
      const a = document.getAnimations().find(a => a.id === 'entity-cover')
      const visual = a.effect.target
      if (dest.dataset.entityKey !== key || getComputedStyle(dest).opacity !== '0' ||
          !visual.inert || visual.parentElement !== document.body || !visual.naturalWidth)
        throw Error('Missing or clipped portrait overlay')
      const rect = el => {
        const { left, top, width, height } = el.getBoundingClientRect()
        return [left, top, width, height]
      }
      a.pause()
      const samples = [0, 0.18, 0.5, 1].map(t => {
        a.currentTime = t * a.effect.getTiming().duration
        return rect(visual)
      })
      const end = rect(dest)
      a.finish()
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      if (visual.isConnected || dest.style.opacity) throw Error('Portrait overlay survived completion')
      return { samples, end }
    }, { selector, key })
    const [start, first, middle, last] = frames.samples
    assert.ok(last.every((value, i) => Math.abs(value - frames.end[i]) < 1))
    const distance = box => Math.hypot(...box.map((v, i) => v - last[i]))
    assert.ok(distance(start) > distance(first) && distance(first) > distance(middle) && distance(middle) > 0)
  }
  await w.locator('.tile').filter({ hasText: '微风合唱团' }).locator('button').first().click()
  await moving('.playlist-cover')
  for (let i = 0; i < 30 && (await calls()).profiles < 3; i++) await w.waitForTimeout(20)
  const afterOpening = (await calls()).profiles
  await btn('返回').click()
  await moving('.tile img[data-entity-key="artist-456"]')
  await btn('返回').click()
  await see('远山乐队 · 夜航 32')
  await w.locator('.profile-tabs').getByText('专辑', { exact: true }).click()
  await see('海上四季')
  assert.equal(afterOpening, 3)
  assert.equal((await calls()).profiles, afterOpening)
  await btn('返回').click()
  await q.waitFor()
  await search('456')
  await see('微风合唱团 · 夜航 1')
  assert(await app.evaluate(() => !!globalThis.finishOldArtist))
  await btn('返回').click()
  await q.waitFor()
  await search('789')
  await see('云间乐队 · 夜航 1')
  await see('云间乐队')
  await app.evaluate(() => globalThis.finishOldArtist())
  assert(await w.locator('.artist-summary h2').evaluate((el) => el.textContent === '云间乐队'))
  assert.deepEqual(errors, [])
  console.log(
    'artist URL, independent retry, favorites, page 2, recommendations, albums and stale response OK'
  )
} catch (error) {
  console.error((await w.locator('body').innerText()).slice(0, 470), errors)
  throw error
} finally {
  await app.close()
}
