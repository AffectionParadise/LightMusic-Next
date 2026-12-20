// Compare the actual responses used by discover. Neither the primary chart
// nor its supplement is fetched a second time for comparisons.
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import JSON5 from 'json5'
import { createServer } from 'vite'

const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const network = globalThis.fetch
const cold = process.argv.includes('--artist-cold')
const artistOnly = cold || process.argv.includes('--artist')
let fallback = false
const failures = []
try {
  const load = (path) => dev.ssrLoadModule('/src/' + path + '.ts')
  const { discover } = await load('services/catalogue/discover')
  const { playlistInfo } = await load('services/catalogue/playlistInfo')
  const { clearPlaylistTags } = await load('services/catalogue/playlistTags')
  const { kwSong, tracks } = await load('services/catalogue/catalogue')
  const { sectionFields } = await load('services/catalogue/songSections')
  const { previewPage } = await load('services/catalogue/songFields')
  const { musicInfo } = await load('services/catalogue/kuwo')
  const { search } = await load('services/sources/kw/search')
  const { lyrics } = await load('services/sources/kw/lyrics')
  const { bannerCards } = await load('services/sources/kw/directory')
  const { responseBytes } = await load('services/media/remote')
  const { rasterMime, picture } = await load('shared/picture')
  const signal = () => AbortSignal.timeout(10000)
  const current = (kind, term = '', page = 1, s = signal()) => discover(kind, term, page, s, 'KW')
  let captured = []
  globalThis.fetch = async (url, init) => {
    const u = new URL(url)
    assert.ok(u.protocol === 'https:' && /(^|\.)kuwo\.cn$/.test(u.hostname))
    if (fallback && !u.pathname.startsWith('/api/www/')) return new Response(null, { status: 503 })
    const r = await network(url, { ...init, credentials: 'omit' })
    if (r.status === 429) console.log('Throttled', u.pathname, 'Retry-After', r.headers.get('retry-after'))
    if (r.ok && /^(?:qukudata|kbangserver|nplserver|search|wapi)\.kuwo\.cn$/.test(u.hostname)) {
      const raw = await responseBytes(r.clone())
      captured.push({ u, raw })
    }
    return r
  }
  const responses = (suffix) => captured.filter((t) => t.u.pathname.endsWith(suffix))
  const one = (suffix) => {
    const hits = responses(suffix)
    assert.equal(hits.length, 1, 'Unexpected number of responses for ' + suffix)
    return JSON5.parse(hits[0].raw.toString('utf8'))
  }
  async function check(label, fn) {
    if (cold ? label !== 'cold artistId' : artistOnly && !label.includes('artistId')) return
    await delay(1050)
    captured = []
    try {
      console.log('PASS', label, JSON.stringify(await fn()))
    } catch (error) {
      failures.push(label)
      console.log(
        'FAIL',
        label,
        error.name,
        error.code || '',
        error.message
          .split('\n')[0]
          .replace(/https?:\S+/g, '[remote]')
          .slice(0, 90),
        error.stack?.match(/kuwo-catalogue\.mjs:(\d+)/)?.[1] || ''
      )
    }
  }
  const ids = (list) => list.map((t) => t.remote.id)
  if (cold) {
    fallback = true
    await check('cold artistId', async () => {
      const shown = []
      const raw = []
      let total
      for (const page of [1, 2]) {
        const result = await current('artistId', '336', page).catch((error) => {
          const batches = new Map()
          for (const { u, raw: body } of responses('/artistMusic')) {
            const pn = Number(u.searchParams.get('pn'))
            const ids = JSON5.parse(body.toString('utf8')).data?.list?.map((t) => String(t.rid)) ?? []
            const prior = batches.get(pn)
            batches.set(pn, ids)
            const order = [...batches.values()].flat()
            console.log(
              'Cold batch',
              JSON.stringify({
                pn,
                slots: ids.length,
                overlaps: order.length - new Set(order).size,
                changed: prior && ids.filter((id, i) => id !== prior[i]).length
              })
            )
          }
          throw error
        })
        total ??= result.total
        assert.equal(result.total, total)
        assert.equal(result.songs.length, 30)
        shown.push(...ids(result.songs))
        const requests = responses('/artistMusic')
        const pages = requests.map(({ u }) => Number(u.searchParams.get('pn')))
        assert.deepEqual([...new Set(pages)], page === 1 ? [1, 2] : [1, 2, 3])
        assert.match(
          pages.join(','),
          page === 1 ? /^1,2(?:,2(?:,1)?)?$/ : /^1,2(?:,2(?:,1)?)?,3(?:,3(?:,2)?)?$/
        )
        assert.equal(responses('/musicInfo').length, 0)
        for (const { u, raw: body } of requests) {
          const data = JSON5.parse(body.toString('utf8')).data
          assert.equal(Number(data.total), total)
          assert.equal(data.list.length, 20)
          raw.splice(
            (Number(u.searchParams.get('pn')) - 1) * 20,
            20,
            ...data.list.map((t) => String(t.rid))
          )
        }
        assert.deepEqual(shown, raw.slice(0, page * 30))
        assert.equal(new Set(shown).size, page * 30)
        console.log('Cold artist', page, JSON.stringify({ pages, shown: shown.length }))
      }
      return { n: shown.length, total }
    })
    fallback = false
  }
  const charts = ['336', '331', '330', '154', '329', '291', '328', '297', '255', '293']
  await check('directory', async () => {
    const { items } = await current('rank')
    const pc = one('/q.k')
      .child.map((t) => String(t.sourceid))
      .filter((id) => /^[1-9]\d*$/.test(id))
    const web = one('/bangMenu').data.flatMap((g) => g.list.map((t) => String(t.sourceid)))
    const expected = [...new Set([...pc, ...web])]
    assert.deepEqual(
      items.map((t) => t.id),
      expected
    )
    const additions = expected.filter((id) => !pc.includes(id))
    for (const id of additions) if (!charts.includes(id)) charts.push(id)
    if (process.argv.includes('--all-charts'))
      for (const id of expected)
        if (!charts.includes(id) && !['16', '17', '93'].includes(id)) charts.push(id)
    const previews = one('/bangList').data
    const matched = previews.filter((t) =>
      items.some((i) => i.id === String(t.id) && i.by.includes(t.musicList[0]?.name))
    ).length
    assert.ok(matched > 0)
    return {
      pc: pc.length,
      web: new Set(web).size,
      merged: items.length,
      images: items.filter((t) => t.image).length,
      additions,
      previews: matched
    }
  })
  const summary = { slots: 0, matched: 0, sameIndex: 0, covers: 0, sections: 0, quality: 0, artRead: 0 }
  const stable = ({ remote, ...t }) => {
    const copy = { ...remote }
    delete copy.albumThumbUrl
    delete copy.songSections
    return { ...t, remote: copy }
  }
  async function chart(id, page, kind, stats) {
    const s = signal()
    let first
    const { songs } = await previewPage(
      s,
      () => current(kind, kind === 'rankId' ? id : '', page, s),
      (rows) => {
        first = structuredClone(rows)
      }
    )
    const original = one('/ksong.s').musiclist
    const baseline = tracks(original, (t) => kwSong(t)).songs
    assert.ok(baseline.length)
    assert.deepEqual(first, baseline)
    assert.deepEqual(songs.map(stable), baseline.map(stable))
    const raw = one('/bang/bang/musicList').data.musicList
    assert.equal(responses('/ksong.s')[0].u.searchParams.get('pn'), String(page - 1))
    const params = responses('/bang/bang/musicList')[0].u.searchParams
    assert.equal(params.get('bangId'), id)
    assert.equal(params.get('pn'), String(page))
    const matched = {
      slots: songs.length,
      matched: 0,
      sameIndex: 0,
      covers: 0,
      sections: 0,
      quality: 0,
      artRead: 0
    }
    for (const [index, t] of songs.entries()) {
      const before = baseline[index].remote,
        after = t.remote
      if (before.qualityType) matched.quality++
      const candidates = raw.filter((r) => String(r.rid) === after.id)
      const row = candidates[0]
      if (row) matched.matched++
      if (String(raw[index]?.rid) === after.id) matched.sameIndex++
      const cover = after.albumThumbUrl
      let art = before.albumThumbUrl,
        sections = before.songSections
      if (
        candidates.length === 1 &&
        original.filter((r) => String(r.id) === after.id).length === 1 &&
        String(row.musicrid).replace(/^MUSIC_/, '') === after.id &&
        Number(row.online) === 1 &&
        Number(original[index].online) === 1 &&
        t.duration > 0 &&
        row.duration > 0 &&
        Math.abs(t.duration - row.duration) <= 3
      ) {
        if (
          !Number(row.albumid) ||
          !Number(before.releaseId) ||
          String(row.albumid) === String(before.releaseId)
        )
          art ||= [row.albumpic, row.pic, row.pic120]
            .map(picture)
            .find((src) => src && new URL(src).pathname.startsWith('/star/albumcover/'))
        const times = sectionFields('KW', { payInfo: row.payInfo }, t.duration)
        if (times.length) sections ??= times
      }
      assert.ok(art === cover, 'Unexpected artwork for ' + after.id)
      assert.deepEqual(after.songSections, sections)
      if (!before.albumThumbUrl && cover) matched.covers++
      if (!before.songSections && after.songSections) matched.sections++
    }
    if (stats && page === 1) {
      for (const song of songs.filter((t) => t.remote.albumThumbUrl).slice(0, 2)) {
        const bytes = await responseBytes(
          await network(song.remote.albumThumbUrl, {
            signal: signal(),
            redirect: 'error',
            credentials: 'omit'
          })
        )
        assert.ok(rasterMime(bytes))
        matched.artRead++
      }
    }
    if (stats) for (const key of Object.keys(summary)) summary[key] += matched[key]
    return matched
  }
  for (const [id, kind] of [
    ['16', 'hotSongs'],
    ['17', 'new'],
    ['93', 'rising']
  ])
    for (const page of [1, 2]) await check('chart ' + id + ' p' + page, () => chart(id, page, kind, true))
  if (!artistOnly) console.log('Core', JSON.stringify(summary))
  for (const id of charts) await check('chart ' + id, () => chart(id, 1, 'rankId', false))

  for (const mid of ['228908', '78932517', '197123020', '385945441', '661993130']) {
    await check('track ' + mid, async () => {
      const row = await musicInfo(mid, signal())
      const [song] = kwSong(row)
      assert.equal(song.remote.id, mid)
      const cover = song.remote.albumThumbUrl
      assert.ok(!cover || !cover.includes('/star/starheads/'))
      if (mid === '228908') {
        assert.ok(cover && String(song.remote.releaseId) === '1293')
        const result = await lyrics(song, signal())
        assert.ok(/\[\d+:\d+/.test(result.lyric))
      }
      return {
        album: row.albumid,
        art: !!cover,
        portrait: row.pic?.includes('/star/starheads/'),
        lyrics: mid === '228908'
      }
    })
  }
  await check('search songs', async () => {
    const rows = await search('晴天', 1, signal())
    assert.ok(rows.length && rows.every((t) => !t.remote.albumThumbUrl?.includes('/star/starheads/')))
    return {
      n: rows.length,
      covers: rows.filter((t) => t.remote.albumThumbUrl).length,
      sections: rows.filter((t) => t.remote.songSections).length,
      albumRequests: responses('/albumInfo').length
    }
  })
  const mainIds = new Map()
  const artistQuality = new Map()
  for (const backup of [false, true]) {
    fallback = backup
    clearPlaylistTags()
    const prefix = backup ? 'web recovery ' : 'primary '
    for (const [kind, term] of [
      ['playlistId', '3701313176'],
      ['albumId', '1293'],
      ['artistId', '336']
    ]) {
      const all = []
      const liveArtistRows = new Map()
      const sourceOrder = []
      let snapshot
      for (const page of kind === 'albumId' ? [1] : [1, 2])
        await check(prefix + kind + ' p' + page, async () => {
          const result = await current(kind, term, page)
          const { songs, total, more, album } = result
          assert.ok(songs.length && total >= songs.length)
          if (album) {
            assert.ok(album.published && album.plays > 0 && album.item.image)
            if (!backup) assert.ok(album.company)
          }
          if (!backup) {
            const path = kind === 'playlistId' ? '/pl.svc' : '/r.s'
            if (kind !== 'artistId' || page === 1) snapshot = one(path).musiclist
            if (kind === 'artistId') {
              assert.equal(snapshot.length, 60)
              assert.equal(responses(path).length, page === 1 ? 1 : 0)
              for (const t of songs) artistQuality.set(t.remote.id, t.remote.qualityType)
            }
            const raw = kind === 'artistId' ? snapshot.slice((page - 1) * 30, page * 30) : snapshot
            const baseline = tracks(raw, (t) => kwSong(t)).songs
            assert.deepEqual(ids(songs), ids(baseline))
            assert.deepEqual(
              songs.map((t) => t.remote.qualityType),
              baseline.map((t) => t.remote.qualityType)
            )
            if (kind !== 'artistId') {
              const rows = one(kind === 'albumId' ? '/albumInfo' : '/playListInfo').data.musicList
              assert.ok(rows.length)
            }
            mainIds.set(kind + page, ids(songs))
          } else {
            if (kind === 'artistId') {
              const prior = mainIds.get(kind + page)
              const now = ids(songs)
              // A cached ranking may guide the order. It cannot serve as
              // evidence of a live fallback response for a missing recording.
              for (const { raw } of responses('/artistMusic')) {
                const rows = JSON5.parse(raw.toString('utf8')).data.list
                assert.equal(rows.length, 20)
                for (const t of rows) {
                  sourceOrder.push(String(t.rid))
                  liveArtistRows.set(String(t.rid), t)
                }
              }
              const details = responses('/musicInfo')
              assert.ok(details.length <= 3)
              for (const { u, raw } of details) {
                const t = JSON5.parse(raw.toString('utf8')).data
                assert.equal(String(t.rid), u.searchParams.get('mid'))
                assert.ok(!liveArtistRows.has(String(t.rid)))
                liveArtistRows.set(String(t.rid), t)
              }
              for (const song of songs) {
                const id = song.remote.id
                const row = liveArtistRows.get(id)
                assert.ok(
                  row && String(row.musicrid).replace(/^MUSIC_/, '') === id && Number(row.online) === 1
                )
                const live = tracks([row], (t) => kwSong(t)).songs[0]
                assert.equal(song.title, live.title)
                assert.equal(song.duration, live.duration)
                assert.equal(song.artist, live.artist)
                assert.ok(song.remote.albumThumbUrl === live.remote.albumThumbUrl)
                assert.equal(song.remote.qualityType, artistQuality.get(id))
              }
              console.log(
                'Artist comparison',
                page,
                JSON.stringify({
                  slots: now.length,
                  rawSameIndex: now.filter((id, i) => id === sourceOrder[(page - 1) * 30 + i]).length,
                  liveDetails: details.length,
                  quality: songs.filter((t) => t.remote.qualityType != null).length,
                  matches: now.filter((id) => prior.includes(id)).length,
                  sameIndex: now.filter((id, i) => id === prior[i]).length
                })
              )
              assert.deepEqual(
                responses('/artistMusic').map(({ u }) => u.searchParams.get('pn')),
                page === 1 ? ['1', '2'] : ['3']
              )
            }
            assert.deepEqual(ids(songs), mainIds.get(kind + page))
          }
          all.push(...ids(songs))
          if (kind === 'artistId') assert.equal(new Set(all).size, all.length)
          return {
            n: songs.length,
            total,
            more,
            art: songs.filter((t) => t.remote.albumThumbUrl).length,
            plays: album?.plays,
            company: !!album?.company
          }
        })
    }
    await check(prefix + 'playlist info', async () => {
      const info = await playlistInfo('KW', '3701313176', signal())
      assert.ok(info.tracks && info.plays && info.item.image && info.description && info.tags.length)
      const d = one('/playListInfo').data
      if (d.img700) assert.ok(picture(d.img700) === info.item.image)
      if (!backup) assert.equal(info.ownerId, String(one('/pl.svc').uid))
      return { n: info.tracks, plays: info.plays, owner: !!info.ownerId, tags: info.tags.length }
    })
    for (const [kind, term] of [
      ['tags', ''],
      ['byTag', '短视频'],
      ['recommended', ''],
      ['hot', ''],
      ['playlist', '晴天']
    ]) {
      await check(prefix + kind, async () => {
        const { items, notes, more } = await current(kind, term)
        assert.ok(items.length || notes?.length)
        assert.equal(new Set(items.map((t) => t.kind + ':' + t.id)).size, items.length)
        let featured, banners
        if (kind === 'recommended') {
          featured = one('/index/playlist').data.list.length
          banners = bannerCards(one('/bannerList').data)
          assert.ok(
            featured > 0 && banners.every((b) => items.some((t) => t.kind === b.kind && t.id === b.id))
          )
          if (!backup)
            for (const b of banners) {
              await delay(900)
              const result = await current(b.kind + 'Id', b.id)
              assert.ok(result.songs.length)
            }
          const next = await current(kind, '', 2)
          assert.ok(next.items.length && responses('/index/playlist').length === 1)
        }
        return { n: items.length || notes?.length, more, featured, banners: banners?.length }
      })
    }
  }
  fallback = false
  for (const [kind, term = ''] of [
    ['artist', '周杰伦'],
    ['album', '晴天'],
    ['mv', '晴天'],
    ['mvTop'],
    ['artistAlbumsId', '336'],
    ['artistVideosId', '336'],
    ['singers'],
    ['singers', 'Z'],
    ['suggest', '晴天'],
    ['trends']
  ]) {
    await check(kind + ' ' + term, async () => {
      const { items, songs, notes, more } = await current(kind, term)
      assert.ok(items.length || songs.length || notes?.length)
      if (kind === 'artist')
        assert.ok(items.some((t) => t.id === '336' && t.by && t.trackCount > 0 && t.userStats?.fans > 0))
      if (kind === 'mv' || kind === 'mvTop') {
        const raw = one(kind === 'mv' ? '/searchMvBykeyWord' : '/mvList').data.mvlist
        assert.deepEqual(
          ids(songs),
          raw.filter((t) => t.online == null || Number(t.online) === 1).map((t) => String(t.id))
        )
        assert.ok(songs.some((t) => t.remote.playCount > 0))
      }
      return {
        n: songs.length || items.length || notes?.length,
        more,
        fans: items.filter((t) => t.userStats?.fans).length
      }
    })
  }
  for (const target of ['song.228908', 'rank.16', 'playlist.3701313176', 'video.228908'])
    await check('comments ' + target, async () => {
      const r = await current('comments', 'new.' + target)
      assert.ok(r.threads?.length || r.total === 0)
      return { n: r.threads?.length, total: r.total }
    })
  await check('radio', async () => {
    const { items } = await current('hotRadio')
    const rows = one('/radioList').data.albumList
    assert.ok(items.length && rows.length === items.length)
    let next = 0
    for (const t of items) {
      assert.ok(t.kind === 'album' && rows.some((r) => r.album === t.name && String(r.rid) !== t.id))
      const a = await current('albumId', t.id)
      assert.ok(a.songs.length && a.album.item.id === t.id)
      if (a.more) {
        const b = await current('albumId', t.id, 2)
        assert.ok(b.songs.length && b.songs[0].id !== a.songs[0].id)
        next++
      }
      await delay(850)
    }
    return { opened: items.length, next }
  })
} finally {
  globalThis.fetch = network
  await dev.close()
}
assert.deepEqual(failures, [])
