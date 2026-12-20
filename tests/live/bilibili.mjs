// Opt-in, anonymous, serial checks through the real source adapter. Never log responses or URLs.
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true },
  appType: 'custom'
})
const load = (name) => server.ssrLoadModule('/src/services/' + name + '.ts')
let passed = 0,
  limited = 0,
  failed = 0
async function check(label, run) {
  try {
    const detail = await run()
    console.log('PASS', label, detail)
    passed++
  } catch (e) {
    const message = e.message || ''
    if (/^(restricted|HTTP (403|412|429)|schema -(352|412|403|101))$/.test(message)) {
      limited++
      console.log('LIMITED', label, message)
    } else {
      failed++
      console.log('FAIL', label, /^(HTTP \d+|schema (\w+|-?\d+))$/.test(message) ? message : e.name)
    }
  }
}
try {
  const { discover } = await load('catalogue/discover')
  const { userInfo } = await load('catalogue/userInfo')
  const { lyrics } = await load('sources/bi/lyrics')
  const { view } = await load('sources/bi/details')
  const budget = () => AbortSignal.timeout(12000)
  const page = (kind, term = '', n = 1) => discover(kind, term, n, budget(), 'BI')
  const size = (r) => r.items.length + r.songs.length
  const user = '8047632'
  const firstUploads = new Set()
  const menuCounts = new Map()
  for (const [kind, term, n] of [
    ['trends', ''],
    ['suggest', 'music'],
    ['user', '音乐'],
    ['user', '音乐', 2],
    ['mv', '音乐'],
    ['mv', '音乐', 2],
    ['mvTop', ''],
    ['mvTop', '音乐'],
    ['hot', ''],
    ['recommended', ''],
    ['allPlaylists', ''],
    ['userId', user],
    ['userHotId', user],
    ['userAudioSavedId', user],
    ['userFeaturedId', user],
    ['userSavedId', user],
    ['userVideosId', user],
    ['userVideosId', user, 2],
    ['userVideosPlayedId', user],
    ['userVideosSavedId', user],
    ['userVideosSavedId', '645769214'],
    ['userCollectionsId', '645769214'],
    ['playlistId', 'series645769214_2022612'],
    ['playlistId', 'season645769214_3541247']
  ])
    await check([kind, term, n].filter(Boolean).join(' '), async () => {
      const r = await page(kind, term, n)
      if (kind === 'trends' || kind === 'suggest') {
        assert.ok(r.notes.length && r.notes.every((t) => typeof t === 'string' && t.trim()))
        assert.equal(size(r), 0)
        return { suggestions: r.notes.length }
      }
      assert.ok(size(r) > 0)
      if (kind === 'allPlaylists') for (const item of r.items) menuCounts.set(item.id, item.trackCount)
      if (kind.startsWith('userVideos')) {
        assert.ok(r.songs.length && r.songs.every((t) => t.video && /^BV/.test(t.remote.id)))
        if (kind === 'userVideosSavedId') {
          const ids = r.songs.map((t) => t.remote.id)
          assert.equal(new Set(ids).size, ids.length)
          const again = await page(kind, term, n)
          assert.deepEqual(
            again.songs.map((t) => t.remote.id),
            ids
          )
          const saved = []
          for (const id of ids.slice(0, 3)) {
            const info = await view(id, budget())
            assert.ok(Number.isSafeInteger(info.stat?.favorite))
            saved.push(info.stat.favorite)
          }
          assert.ok(
            saved.every((n, i) => i === 0 || saved[i - 1] >= n),
            'inconsistent saved order'
          )
          console.log('checked favorite counts', term, saved)
        }
        if (kind === 'userVideosPlayedId') {
          const counts = r.songs.map((t) => t.remote.playCount)
          assert.ok(counts.every((n, i) => Number.isFinite(n) && (!i || counts[i - 1] >= n)))
        }
        if (kind === 'userVideosId') {
          for (const t of r.songs) {
            if (n === 2) assert.ok(!firstUploads.has(t.remote.id))
            else firstUploads.add(t.remote.id)
          }
        }
      }
      if (term === 'season645769214_3541247') {
        assert.ok(r.total && r.songs.length === r.total && !r.more && !r.bili?.partial)
        assert.equal(new Set(r.songs.map((t) => t.remote.id)).size, r.songs.length)
        assert.ok(r.album?.item.image)
      }
      if (kind === 'mv') assert.ok(r.songs.every((t) => t.video && /^BV/.test(t.remote.id)))
      if (kind === 'user') assert.equal(new Set(r.items.map((t) => t.id)).size, r.items.length)
      return { count: size(r), more: r.more, partial: r.bili?.partial }
    })
  await check('UP card', async () => {
    const r = await userInfo('BI', user, budget())
    assert.equal(r.item.id, user)
    assert.ok(r.item.userStats.works > 0 && r.item.userStats.fans > 0)
    return 'works + fans'
  })
  await check('chart archive', async () => {
    const r = await page('rank')
    assert.ok(r.items[0].id.startsWith('1_') && r.items[1].id.startsWith('2_'))
    assert.ok(r.more && r.total > r.items.length)
    assert.ok(r.items[0].image && r.items[1].image)
    return r.total
  })
  for (const id of ['1_459', '2_342'])
    await check(id, async () => {
      const r = await page('rankId', id)
      const chart = r.bili.chart
      assert.ok(chart.length && !r.songs.length && chart.every((t) => /^MA\d+$/.test(t.musicId)))
      assert.ok(r.items.length && r.items.every((t) => /^ml\d+$/.test(t.id)))
      return {
        entries: chart.length,
        mv: chart.filter((t) => t.mv).length,
        creation: chart.filter((t) => t.creation).length,
        folders: r.items.length
      }
    })
  // Public AM directory samples from the audit. Include the three editorial charts as well.
  for (const id of [
    '10624',
    '10627',
    '10628',
    '10629',
    '10630',
    '10631',
    '10632',
    '10633',
    '10634',
    '30472',
    '30473',
    '30474'
  ])
    await check('am' + id, async () => {
      const r = await page('playlistId', id)
      assert.ok(
        r.songs.length &&
          r.songs.every((t) => !t.video && /^\d+$/.test(t.remote.id) && !t.remote.catalogueMatch)
      )
      assert.equal(r.songs.length, r.total)
      assert.ok(!r.more && !r.bili?.partial)
      if (menuCounts.get(id)) assert.equal(r.total, menuCounts.get(id))
      if (id === '10624' || id === '10629') assert.ok(r.songs.length > 3)
      return {
        tracks: r.songs.length,
        covers: r.songs.filter((t) => t.remote.albumThumbUrl).length,
        counts: r.songs.filter((t) => t.remote.playCount != null).length
      }
    })
  await check('ML pagination', async () => {
    const first = await page('playlistId', 'ml1052622027')
    const second = await page('playlistId', 'ml1052622027', 2)
    assert.ok(first.more && size(second) > 0 && !second.more)
    const ids = new Set(first.songs.map((t) => t.remote.id))
    assert.ok(second.songs.every((t) => !ids.has(t.remote.id)))
    return [size(first), size(second)]
  })
  await check('AU credits + association', async () => {
    const r = await page('biliInfoId', '13598')
    assert.ok(r.songs.some((t) => t.remote.id === '13598') && r.songs.some((t) => t.video))
    assert.ok(r.bili.credits.length && r.bili.tags.length)
    return { roles: r.bili.credits.length, tags: r.bili.tags.length }
  })
  await check('AU lyrics', async () => {
    const r = await page('biliInfoId', '15664')
    const result = await lyrics(
      r.songs.find((t) => t.remote.id === '15664'),
      budget()
    )
    assert.ok(result?.lyric?.length)
    return result.lyric.length
  })
  await check('AV + BV + CID', async () => {
    const r = await page('biliInfoId', 'av170001')
    const p = await page('partsId', 'BV17x411w7KC')
    assert.equal(r.songs[0].remote.id, 'BV17x411w7KC')
    assert.equal(p.songs[0].remote.id, 'BV17x411w7KC_p1_279786')
    assert.ok(r.songs[0].duration > p.songs[0].duration && r.bili.preview.times.length > 0)
    return [p.total, r.songs[0].duration, p.songs[0].duration]
  })
  await check('BGM + episodes', async () => {
    const r = await page('biliInfoId', 'BV1MU411S7iJ')
    assert.ok(r.bili.bgm && r.bili.episodes.length)
    return {
      episodes: r.bili.episodes.length,
      chapters: r.bili.chapters.length,
      subtitles: r.bili.subtitles.length
    }
  })
  for (const key of ['new.video.BV17x411w7KC', 'hot.song.13598'])
    await check(key, async () => {
      const a = await page('comments', key)
      assert.ok(a.cursor && a.threads.length)
      const b = await page('comments', key + '.' + a.cursor, 2)
      assert.ok(b.threads.length && b.total > 0)
      return [a.threads.length, b.threads.length, b.total]
    })
  console.log({ passed, limited, failed })
  if (failed || !passed) process.exitCode = 1
} finally {
  await server.close()
}
