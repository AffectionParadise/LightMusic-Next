import { recommendationTab } from '../e2e/recommendation-tab.mjs'
// Run after npm run build. Public catalogue, temporary library, muted output.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'LightMusic-xm-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  env,
  args: [resolve(process.env.LIGHTMUSIC_TEST_APP || '.'), '--mute-audio']
})
let stage = 'startup'
try {
  const w = await app.firstWindow()
  const errors = []
  w.setDefaultTimeout(18000)
  w.on('pageerror', (e) => errors.push(e.name))
  const hls = { manifests: 0, segments: 0, failed: 0 }
  w.on('response', (r) => {
    const url = new URL(r.url())
    if (url.protocol !== 'light:' || url.hostname !== 'hls') return
    if (r.status() !== 200) hls.failed++
    else if (url.pathname.endsWith('.m3u8')) hls.manifests++
    else if (url.pathname.endsWith('.ts')) hls.segments++
  })
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const read = () =>
    w.evaluate(async () => {
      const state = await window.light.initial()
      const proof = document.querySelector('#audio-system')?.dataset
      return {
        session: state.session,
        playing: state.playing,
        error: !!state.error,
        clock: Number(proof?.clock),
        peak: Number(proof?.peak),
        current: Number(proof?.session) === state.session,
        duration: state.duration,
        id: state.tracks[state.queue.find((e) => e.key === state.current)?.id]?.resourceId
      }
    })
  async function check(goal, limit = 24000) {
    const end = Date.now() + limit
    let last
    do {
      last = await read()
      if (goal(last)) return last
      if (last.error) break
      await w.waitForTimeout(140)
    } while (Date.now() < end)
    throw Error(JSON.stringify({ ...last, hls }))
  }
  await send({
    type: 'settings',
    patch: {
      autoSwitch: false,
      autoUpgrade: false,
      skipFailed: false,
      preload: false,
      javaResolvers: false,
      diskCache: false
    }
  })
  const get = (kind, term = '', page = 1) =>
    w.evaluate((a) => window.light.discover(...a), [kind, term, page, 'XM'])
  const playing = (id, start = 0) =>
    check((v) => v.id === id && v.current && v.playing && v.clock > start + 0.6 && v.peak > 0)
  const stall = process.argv.includes('--stall-first')
  if (stall) {
    // Stall exactly one manifest up to the app's own cancellation. Every
    // successful playlist, TS segment and audio sample still comes from XM.
    await app.evaluate(() => {
      const original = globalThis.fetch
      globalThis.fetch = async (input, options) => {
        const url = new URL(input.url ?? input)
        if (url.hostname !== 'live.ximalaya.com' || !url.pathname.endsWith('.m3u8'))
          return original(input, options)
        globalThis.fetch = original
        globalThis.firstManifestStalled = true
        return new Promise((_, reject) => {
          options.signal.throwIfAborted()
          options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })
        })
      }
    })
  }
  let strip, card
  const island = process.argv.includes('--island')
  async function openIslandWindow(trigger, mode) {
    const created = app.waitForEvent('window')
    await trigger()
    const page = await created
    page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => errors.push(e.name))
    await page.locator('.music-island[data-mode="' + mode + '"]').waitFor()
    return page
  }
  async function synced(t, running) {
    if (!island) return
    if (!strip) strip = await openIslandWindow(() => send({ type: 'island' }), 'strip')
    if (!card || card.isClosed())
      card = await openIslandWindow(() => strip.locator('[data-action="expand"]').click(), 'wide')
    for (const window of [strip, card]) {
      await window
        .locator('[data-action="toggle"] [data-icon="' + (running ? 'pauseSolid' : 'playSolid') + '"]')
        .waitFor()
    }
    await card.locator('.island-cover strong').filter({ hasText: t.title }).waitFor()
    const live = t.resourceId.startsWith('fm_')
    await card.locator(live ? '.xm-progress' : 'input[aria-label="Progress"]').waitFor()
    assert.equal(await card.locator(live ? 'input[aria-label="Progress"]' : '.xm-progress').count(), 0)
    if (live)
      assert.equal(await card.locator('.xm-progress span').textContent(), running ? '正在直播' : '已暂停')
    const state = await read()
    assert.equal(state.id, t.resourceId)
    assert.equal(state.playing, running)
    console.log('PASS island', state.id, state.session, running ? 'playing' : 'paused')
  }
  for (const id of ['fm_1011', 'fm_966']) {
    stage = id
    const before = { ...hls }
    const r = await get('radioId', id)
    assert.equal(r.songs.length, 1)
    const t = r.songs[0]
    assert.equal(t.resourceId, id)
    assert.equal(t.noDownload, true)
    assert.equal(t.format, 'M3U8')
    assert.ok(r.xm.station.days[1].length)
    assert.doesNotMatch(JSON.stringify(r), /playUrl|listenBackUrl|https?:\/\/live\.ximalaya/)
    await send({ type: 'play', ids: [t.id] })
    const a = await playing(id)
    if (stall && id === 'fm_1011') {
      assert.equal(await app.evaluate(() => globalThis.firstManifestStalled), true)
      console.log('PASS startup recovery after stalled first manifest', id)
    }
    assert.equal(a.duration, 0)
    await w.locator('.xm-progress').first().waitFor()
    await synced(t, true)
    const b = await playing(id, a.clock + 8)
    const manifests = hls.manifests - before.manifests
    const segments = hls.segments - before.segments
    console.log('Live clock, signal and HLS', id, a.clock, b.clock, b.peak, { manifests, segments, failed: hls.failed - before.failed })
    assert.ok(manifests >= 1 && segments >= 2,'Playlist and audio segments must reach the player')
    if (island) await card.locator('[data-action="toggle"]').click()
    else await send({ type: 'toggle' })
    const pause = await check((v) => !v.playing)
    await synced(t, false)
    await w.waitForTimeout(1250)
    assert.ok(Math.abs((await read()).clock - pause.clock) < 0.8)
    await send({ type: 'toggle' })
    const c = await playing(id, b.clock + 0.25)
    await synced(t, true)
    assert.equal(c.session, a.session)
    console.log('PASS pause and resume', id, c.clock)
  }
  await send({ type: 'toggle' })
  for (const id of ['886263989', '808625256']) {
    stage = 'podcast ' + id
    const r = await get('programSearch', 'id:' + id)
    const t = r.songs[0]
    assert.ok(t.artist && t.cover && t.credits?.[0]?.id && t.plays)
    await send({ type: 'play', ids: [t.id] })
    const a = await playing(id)
    await synced(t, true)
    console.log('PASS cold podcast', id, a.clock, a.peak)
    await send({ type: 'toggle' })
    await synced(t, false)
  }
  if (island) {
    for (const [album, kind] of [
      ['96978008', 'radioId'],
      ['84674973', 'radioDescId']
    ]) {
      stage = 'RSS playback ' + album + ' ' + kind
      const first = await get(kind, album)
      assert.ok(first.xm?.feedCount > 30)
      const next = await get(kind, album, 2)
      const t = next.songs[0]
      assert.ok(t?.resourceId && t.duration > 0)
      await send({ type: 'play', ids: [t.id] })
      const a = await playing(t.resourceId)
      await synced(t, true)
      assert.ok(a.duration > 0)
      const b = await playing(t.resourceId, a.clock + 1)
      assert.equal(b.session, a.session)
      await strip.locator('[data-action="toggle"]').click()
      await check((v) => !v.playing)
      await synced(t, false)
      console.log('PASS RSS playback', album, kind, t.resourceId, a.clock, b.clock, b.peak)
    }
    await send({ type: 'island' })
    assert.deepEqual(errors, [])
  }
  if (process.argv.includes('--catalogue')) {
    stage = 'web catalogue'
    for (const [kind, term] of [
      ['trends', ''],
      ['radio', '音乐'],
      ['user', '音乐'],
      ['xmSearch', 'user_音乐'],
      ['xmSearch', 'album_音乐'],
      ['xmSearch', 'track_音乐'],
      ['xmLatest', ''],
      ['xmLatest', 'albums'],
      ['xmHome', ''],
      ['xmHome', 'soar_0'],
      ['xmHome', 'channels'],
      ['xmHome', 'guess'],
      ['xmHome', 'words'],
      ['xmHome', 'subjects'],
      ['xmCategory', '2'],
      ['xmCategory', '2_811307'],
      ['xmCategory', '2_811308'],
      ['xmHost', '4584385'],
      ['xmHost', '4584385_tracks'],
      ['xmHost', '4584385_sub'],
      ['xmHost', '4584385_fans'],
      ['xmHost', '4584385_follow'],
      ['xmHost', '4584385_rec'],
      ['userRecommendedId', '4584385'],
      ['userRadiosId', '4584385'],
      ['userSubscriptionsId', '4584385'],
      ['userFansId', '4584385'],
      ['userFollowsId', '4584385'],
      ['userId', '4584385'],
      ['userDescId', '4584385'],
      ['xmContext', '886263989'],
      ['xmRelated', '2_886263989'],
      ['xmRelated', '1_96978008'],
      ['xmFm', ''],
      ['xmFm', '14_0_0'],
      ['xmFm', '0_110000_0'],
      ['xmFm', 'focus'],
      ['xmFm', 'local']
    ]) {
      stage = kind + ' ' + term
      const r = await get(kind, term)
      const rows = r.items.length ? r.items : r.songs
      const n = rows.length || r.xm?.subjects?.length || r.xm?.tags?.length || r.notes?.length
      assert.ok(n)
      if (kind === 'radio' || kind === 'xmCategory') assert.ok(rows.some((t) => t.plays && t.image))
      if (kind === 'xmFm') assert.ok(rows.every((t) => /^fm_\d+$/.test(t.id)))
      if (term === 'subjects') assert.ok(r.xm.subjects.some((t) => t.cover?.startsWith('light://art/')))
      if (kind === 'xmContext') assert.ok(rows.some((t) => t.resourceId === term && t.plays))
      console.log('PASS', stage, n, r.more, r.total ?? '')
    }
    const root = await get('xmAnchors')
    for (const o of root.xm.groups[0].options) {
      stage = 'chart ' + o.term
      const r = await get('xmAnchors', o.term)
      assert.ok(r.items.length && r.items.every((t) => t.kind === 'user'))
      console.log('PASS', stage, r.total)
    }
    for (const [kind, term] of [
      ['xmLatest', '2'],
      ['xmSearch', 'track_音乐'],
      ['xmFm', '14_0_0'],
      ['userFansId', '4584385']
    ]) {
      stage = 'pagination ' + kind
      const r = await get(kind, term)
      if (!r.more) {
        assert.equal(kind, 'xmLatest')
        console.log('PASS filtered latest', r.songs.length)
        continue
      }
      const next = await get(kind, term, 2)
      const seen = new Set([...r.songs, ...r.items].map((t) => t.id))
      assert.ok([...next.songs, ...next.items].some((t) => !seen.has(t.id)))
      console.log('PASS', stage)
    }
    for (const [id, total] of [
      ['96978008', 66],
      ['84674973', 53]
    ]) {
      stage = 'podcast metadata ' + id
      const feed = await get('radioId', id)
      assert.ok(feed.total >= total)
      const enriched = await get('xmFeed', id + '_0')
      assert.deepEqual(
        enriched.songs.map((t) => t.id),
        feed.songs.map((t) => t.id)
      )
      const complete = enriched.songs.filter((t) => t.plays && t.credits?.[0]?.id && t.cover).length
      assert.ok(complete)
      console.log('PASS', stage, complete, feed.songs.length)
    }
    for (const [dir, prev] of [
      ['radioDescId', 'next'],
      ['radioId', 'previous']
    ]) {
      stage = 'partial ' + dir
      const r = await get(dir, '291718')
      assert.ok(r.xm?.partial?.[prev])
      const adjacent = await get('xmWindow', r.xm.partial[prev])
      assert.ok(adjacent.songs.length)
      assert.ok(!r.songs.some((t) => adjacent.songs.some((x) => x.id === t.id)))
      const returned = await get('xmWindow', adjacent.xm.partial[prev === 'next' ? 'previous' : 'next'])
      assert.deepEqual(
        returned.songs.map((t) => t.id),
        r.songs.map((t) => t.id)
      )
      console.log('PASS', stage, r.xm.partial.page, adjacent.xm.partial.page)
    }
  }
  stage = 'navigation'
  await w.locator('aside .nav').filter({ hasText: '推荐' }).first().click()
  await w.getByLabel('推荐音源', { exact: true }).selectOption('XM')
  const ready = () => w.locator('.catalogue-scroll[aria-busy=false]').waitFor()
  const back = () => w.locator('.result-back').first().click()
  const panel = w.locator('.xm-panel')
  const choose = async (title) => {
    stage = title
    await recommendationTab(w, title)
    await panel.waitFor()
    await ready()
    assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  }
  for (const title of ['精选与频道', '分类专辑', '最近更新', '主播榜', 'FM 直播电台']) {
    await choose(title)
    if (title === '分类专辑') {
      await panel.getByLabel('细分', { exact: true }).selectOption('2_811307')
      await ready()
      await panel.locator('select[aria-label="细分"]').waitFor()
      assert.equal(await panel.locator('select[aria-label="细分"]').inputValue(), '2_811307')
    }
    if (title === '精选与频道') {
      await panel.getByRole('button', { name: '随便搜搜', exact: true }).click()
      await panel.getByLabel('搜索喜马拉雅', { exact: true }).fill('音乐')
      await panel.getByRole('button', { name: '网页搜索', exact: true }).click()
      await panel.getByRole('button', { name: '专辑', exact: true }).click()
      await ready()
      await w.locator('.tile[data-result-id*="radio"] > button').first().waitFor()
      await back()
      await panel.getByRole('button', { name: '专题', exact: true }).click()
      await panel.locator('.xm-poster').first().waitFor()
    }
    if (title === 'FM 直播电台') {
      await panel.getByLabel('分类', { exact: true }).selectOption('14_0_0')
      await ready()
      await w.locator('.tile[data-result-id*="fm_"] > button').first().click()
      const live = w.locator('.xm-live')
      await live.waitFor()
      for (const d of ['昨天', '明天', '今天']) {
        await live.getByRole('button', { name: d, exact: true }).click()
        assert.equal(
          await live.getByRole('button', { name: d, exact: true }).getAttribute('aria-pressed'),
          'true'
        )
      }
      await live.getByRole('button', { name: '刷新节目单' }).click()
      await live.locator('button[aria-label="刷新节目单"]:enabled').waitFor()
      assert.ok(await live.locator('li').count())
      await live.locator('.xm-listen').click()
      await check((v) => v.id?.startsWith('fm_') && v.playing && v.current && v.clock > 0.7)
      await live.locator('.xm-listen').click()
      await check((v) => !v.playing)
      await back()
      await panel.waitFor()
    }
    assert.ok(await w.locator('.browse-nav').isVisible())
    console.log('PASS UI', title)
  }
  assert.deepEqual(errors, [])
} catch (e) {
  console.error('At', stage)
  throw e
} finally {
  await app.close()
}
