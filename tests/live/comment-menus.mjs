// Run after building. Only public song metadata and counts leave the test instance.
import assert from 'node:assert/strict'
import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
const profile = mkdtempDisposableSync(join(tmpdir(), 'LM-menu-live-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  const w = await app.firstWindow()
  w.setDefaultTimeout(10000)
  await w.waitForSelector('main > .ambient[data-art]')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const read = () => w.evaluate(() => window.light.initial())
  await send({
    type: 'settings',
    patch: { output: 'browser', reduce: true, skipFailed: false, autoSwitch: false, onlineLyrics: false }
  })

  const sources = ['NC', 'QQ', 'KG', 'MG', 'KW']
  const fresh = [],
    popular = []
  for (const source of sources) {
    const songs = await w.evaluate(async (source) => {
      const catalogue = async (kind) => (await window.light.discover(kind, '', 1, source)).songs
      const recent = await catalogue('new').catch(() => [])
      let hits = await window.light.search('晴天 周杰伦', source, 1).catch(() => [])
      if (!hits.length) hits = await catalogue('hotSongs').catch(() => [])
      return [recent, hits].map((rows) =>
        rows
          .filter((t) => t.source === source && t.resourceId && !t.video)
          .map(({ id, title, artist, source }) => ({ id, title, artist, source }))
      )
    }, source)
    const a = songs[0].find((t) => !fresh.some((r) => r.title === t.title))
    const b = [...songs[1], ...songs[0]].find((t) => t.id !== a?.id)
    assert.ok(a && b, 'No song pair for ' + source)
    fresh.push(a)
    popular.push(b)
    console.log('Songs', source, a.title, b.title)
  }
  // Observe only comment requests. Delay delivery of the first live response so
  // that a previous track finishes after a different track becomes current.
  await app.evaluate(() => {
    const fetch = globalThis.fetch
    globalThis.commentTraffic = []
    const gate = new Promise((resolve) => {
      globalThis.releaseComment = resolve
    })
    const nextPage = new Promise((resolve) => {
      globalThis.releasePage = resolve
    })
    globalThis.fetch = async (input, init) => {
      const { hostname: h, pathname: p, searchParams: query } = new URL(input.url || input)
      const source =
        h === 'music.163.com' && p.includes('/resource/comments')
          ? 'NC'
          : h === 'c.y.qq.com' && p.endsWith('fcg_global_comment_h5.fcg')
            ? 'QQ'
            : h === 'm.comment.service.kugou.com' && p.endsWith('/newest')
              ? 'KG'
              : h === 'comment.kuwo.cn'
                ? 'KW'
                : h === 'app.c.nf.migu.cn' && p.includes('/user/comment/stack/')
                  ? 'MG'
                  : ''
      if (!source) return fetch(input, init)
      const page =
        source === 'QQ'
          ? 1 + Number(query.get('pagenum'))
          : source === 'KW'
            ? Number(query.get('page'))
            : source === 'KG'
              ? Number(query.get('p'))
              : source === 'MG' && query.has('commentId')
                ? 2
                : 1
      const event = { source, page, at: Date.now() }
      globalThis.commentTraffic.push(event)
      try {
        const response = await fetch(input, init)
        event.status = response.status
        const data = await response
          .clone()
          .json()
          .catch(() => null)
        const [count, rows] =
          source === 'NC'
            ? [data?.data?.totalCount, data?.data?.comments]
            : source === 'KG'
              ? [data?.count, data?.list]
              : source === 'QQ'
                ? [data?.comment?.commenttotal, data?.comment?.commentlist]
                : source === 'KW'
                  ? [data?.total, data?.rows]
                  : [data?.data?.commentNums, data?.data?.comments]
        event.total = /^\d+$/.test(String(count)) ? Number(count) : null
        event.rows = Array.isArray(rows) ? rows.length : null
        if (source === 'QQ') {
          event.more = Number(data?.morecomment) === 1
          if (page === 2) await nextPage
        }
        if (globalThis.commentTraffic[0] === event) await gate
        return response
      } finally {
        event.end = Date.now()
      }
    }
  })
  const traffic = () => app.evaluate(() => globalThis.commentTraffic)
  const playlist = [...fresh, ...popular]
  await send({ type: 'play', ids: playlist.map((t) => t.id) })
  const queue = (await read()).queue
  assert.deepEqual(
    queue.map((t) => t.id),
    playlist.map((t) => t.id)
  )
  async function change(track) {
    const key = queue.find((x) => x.id === track.id).key
    return w.evaluate(async (key) => {
      const api = window.light
      if ((await api.initial()).current !== key) await api.send({ type: 'select', id: key })
      const s = await api.initial()
      if (s.current !== key) throw Error('Selection failed')
      if (s.playing) await api.send({ type: 'toggle' })
      return s.session
    }, key)
  }
  await change(fresh[0])
  const created = app.waitForEvent('window')
  await send({ type: 'mini' })
  const mini = await created
  mini.setDefaultTimeout(9500)
  await mini.getByRole('button', { name: '更多操作' }).click()
  await mini.locator('.mini-actions').waitFor()
  await mini.evaluate(() => {
    window.samples = []
    const frame = () => {
      const title = document.querySelector('.mini-strip .song strong')?.textContent
      const badge = document.querySelector('.mini-actions .comment-count')?.textContent
      const last = window.samples.at(-1)
      if (title && (last?.title !== title || last.badge !== badge)) window.samples.push({ title, badge })
      window.frame = requestAnimationFrame(frame)
    }
    frame()
  })
  const selectMini = async (t) => {
    await change(t)
    await mini.waitForFunction(
      (title) => document.querySelector('.mini-strip .song strong')?.textContent === title,
      t.title
    )
    await mini.waitForTimeout(85)
  }
  await mini.waitForTimeout(120)
  for (const t of fresh.slice(1)) await selectMini(t)
  await mini.locator('.mini-actions .comment-count').waitFor()
  await app.evaluate(() => globalThis.releaseComment())
  await mini.waitForTimeout(160)
  for (const t of [...fresh, ...fresh]) await selectMini(t)
  const frames = await mini.evaluate(() => {
    cancelAnimationFrame(window.frame)
    return window.samples
  })
  const switched = await traffic()
  console.log('After fast switching:', switched.length, 'requests')
  assert.deepEqual(switched.map((e) => e.source).sort(), [...sources].sort())
  assert.ok(
    switched[0].end >= switched.find((e) => e.source === fresh.at(-1).source).end,
    'late response not exercised'
  )
  await send({ type: 'main' })
  const button = w.locator('.dock-card .track-more')
  const item = w.locator('.popup-menu .track-comments')
  const panel = w.locator('.comment-panel')
  const result = []
  for (const song of playlist) {
    const session = await change(song)
    await w.waitForFunction(
      ({ title, session }) =>
        Number(document.querySelector('#audio-system')?.dataset.session) === session &&
        document.querySelector('.dock-card .song strong')?.textContent === title,
      { title: song.title, session }
    )
    const badges = []
    for (let i = 0; i < 3; i++) {
      await button.click()
      await item.waitFor()
      if (i === 2) {
        await item.click()
        break
      }
      await w.keyboard.press('Escape')
      await item.waitFor({ state: 'detached' })
    }
    await panel.locator('.body[aria-busy=false]').waitFor()
    assert.equal(await panel.locator('h2').textContent(), song.title)
    if (song.source === 'QQ' && fresh.includes(song)) {
      const first = (await traffic()).find((e) => e.source === 'QQ')
      if (first?.more && first.rows === 25) {
        // A 30-row UI batch spans two 25-row QQ pages. Reopen during the second request.
        await panel.locator('.lazy-tail[data-state=busy]').waitFor()
        await w.keyboard.press('Escape')
        await panel.waitFor({ state: 'detached' })
        await button.click()
        await item.click()
        await panel.locator('.lazy-tail[data-state=busy]').waitFor()
      }
      await app.evaluate(() => globalThis.releasePage())
    }
    await panel.locator('.lazy-tail[data-state=busy]').waitFor({ state: 'hidden' })
    const detail = await panel.evaluate((el) => {
      const count = el.querySelector('.comment-toolbar > span')?.textContent
      return {
        total: count === undefined ? null : Number(count.replaceAll(',', '')),
        rows: el.querySelectorAll('.comment-row').length,
        failed: !!el.querySelector('.comment-state button')
      }
    })
    await w.keyboard.press('Escape')
    await panel.waitFor({ state: 'detached' })
    for (let i = 0; i < 2; i++) {
      await button.click()
      await item.waitFor()
      if (detail.total !== null) await item.locator('.comment-count').waitFor()
      else await w.waitForTimeout(160)
      badges.push(await item.evaluate((el) => el.querySelector('.comment-count')?.textContent ?? null))
      await w.keyboard.press('Escape')
      await item.waitFor({ state: 'detached' })
    }
    const { source, title, artist } = song
    const pages = (await traffic()).filter((r) => r.source === source).map((r) => r.page)
    const row = { source, title, artist, ...detail, badges, pages }
    console.log(JSON.stringify(row))
    result.push(row)
  }
  const events = await traffic()
  const report = { checked: new Date().toISOString(), result, events, frames }
  writeFileSync('.scratch/runs/reports/comment-menus.json', JSON.stringify(report, null, 2) + '\n')
  const format = (n) => (n === null ? null : n > 999 ? '999+' : String(n))
  assert.ok(
    events.every((e) => e.status === 200 && e.end),
    'Incomplete comment response'
  )
  for (const [i, row] of result.entries()) {
    assert.ok(!row.failed, row.source + ' detail failed')
    const requests = events.filter((r) => r.source === row.source && r.page === 1)
    assert.equal(
      row.pages.filter((p) => p === 1).length,
      i < sources.length ? 1 : 2,
      row.source + ' unexpected first-page requests'
    )
    const event = requests[i < sources.length ? 0 : 1]
    if (row.source === 'QQ') {
      const expected = requests
        .slice(0, i < sources.length ? 1 : 2)
        .flatMap((r) => (r.more && r.rows === 25 ? [1, 2] : [1]))
      assert.deepEqual(row.pages, expected, 'QQ request sequence')
    } else assert.deepEqual(row.pages, i < sources.length ? [1] : [1, 1], row.source + ' unexpected pages')
    const total = event.total === 0 && event.rows > 0 ? null : event.total
    assert.equal(row.total, total, row.title + ' incorrect detail')
    assert.deepEqual(row.badges, [format(total), format(total)], row.title + ' incorrect badge')
  }
  for (const { title, badge } of frames) {
    if (badge)
      assert.equal(
        badge,
        format(result.find((row) => row.title === title).total),
        'stale count on ' + title
      )
  }
  for (const row of result.slice(0, sources.length)) {
    assert.ok(
      frames.some((f) => f.title === row.title && (f.badge ?? null) === format(row.total)),
      row.title + ' mini count'
    )
  }
  console.log('PASS', result.length, 'tracks,', events.length, 'comment requests')
} finally {
  await app?.close()
  profile.remove()
}
