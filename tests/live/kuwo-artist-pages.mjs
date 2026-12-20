// Long-running, anonymous catalogue check. Never fetch media or use a login.
// Each row must have come from this run's responses, including during recovery.
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import JSON5 from 'json5'
import { createServer } from 'vite'

const artists = process.argv.slice(2).filter((s) => /^\d+$/.test(s))
if (!artists.length) artists.push('336')
const primaryOnly = process.argv.includes('--primary-only')
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const network = globalThis.fetch
try {
  const load = (name) => dev.ssrLoadModule('/src/services/catalogue/' + name + '.ts')
  const { discover } = await load('discover')
  const { kwSong } = await load('catalogue')
  for (const term of artists) {
    const reference = [],
      evidence = new Map(),
      pages = new Map()
    let fallback = false,
      total,
      faults = 0,
      details = 0,
      throttles = 0,
      conflicts = 0,
      pcRequests = 0,
      webRequests = 0,
      anchorChanges = 0,
      rejectedSnapshots = 0,
      changedTotals = 0
    const observe = (row) => {
      const [song] = kwSong(row)
      assert.ok(song && song.remote.id === String(row.rid))
      assert.ok(row.online == null || Number(row.online) === 1)
      const id = song.remote.id
      if (!evidence.has(id)) evidence.set(id, [])
      evidence.get(id).push(song)
    }
    globalThis.fetch = async (url, init) => {
      const u = new URL(url)
      assert.equal(u.protocol, 'https:')
      const pc = u.hostname === 'search.kuwo.cn' && u.pathname === '/r.s'
      const list = u.pathname === '/api/www/artist/artistMusic'
      assert.ok(pc || (u.host === 'wapi.kuwo.cn' && (list || u.pathname === '/api/www/music/musicInfo')))
      if (pc || list) assert.equal(u.searchParams.get('artistid'), term)
      if (pc && fallback) {
        faults++
        return new Response(null, { status: 503 })
      }
      assert.equal(!pc, fallback)
      const r = await network(url, { ...init, credentials: 'omit' })
      if (!r.ok) {
        console.log(
          'HTTP',
          r.status,
          term,
          u.pathname,
          u.searchParams.get('pn'),
          r.headers.get('retry-after')
        )
        return r
      }
      const data = JSON5.parse(await r.clone().text())
      if (Number(data.code) === 429) return r
      if (pc) {
        pcRequests++
        total ??= Number(data.total)
        if (reference.length && Number(data.total) !== total) {
          rejectedSnapshots++
          console.log('PC total changed', term, total, data.total)
          return r
        }
        const tracks = data.musiclist.map((t) => kwSong(t)[0])
        assert.equal(new Set(tracks.map((t) => t.remote.id)).size, tracks.length)
        const start = Number(u.searchParams.get('pn')) * Number(u.searchParams.get('rn'))
        assert.equal(tracks.length, Math.min(total - start, Number(u.searchParams.get('rn'))))
        if (!start && reference.length) {
          const prefix = new Set(reference.map((t) => t.remote.id))
          assert.equal(tracks.length, total)
          anchorChanges = tracks
            .slice(0, reference.length)
            .filter((t, i) => t.remote.id !== reference[i].remote.id).length
          const kept = tracks.filter((t) => prefix.has(t.remote.id)).length
          if (kept !== prefix.size) {
            rejectedSnapshots++
            console.log('PC snapshot conflict', term, prefix.size - kept)
            return r
          }
          reference.push(...tracks.filter((t) => !prefix.has(t.remote.id)))
        } else {
          assert.equal(start, reference.length)
          reference.push(...tracks)
        }
      } else if (list) {
        webRequests++
        const pn = Number(u.searchParams.get('pn'))
        if (Number(data.data.total) !== total) {
          console.log('WEB total changed', term, pn, total, data.data.total)
          changedTotals++
          return r
        }
        const rows = data.data.list
        assert.equal(rows.length, Math.min(20, total - (pn - 1) * 20))
        const keys = rows.map((t) => String(t.rid))
        const expected = reference.slice((pn - 1) * 20, pn * 20).map((t) => t.remote.id)
        const displaced = expected.filter((id) => !keys.includes(id)).length
        if (displaced || pages.has(pn))
          console.log('BATCH', pn, 'different', displaced, 'repeat', pages.has(pn))
        if (!pages.has(pn)) pages.set(pn, keys)
        rows.forEach(observe)
      } else {
        details++
        assert.equal(String(data.data.rid), u.searchParams.get('mid'))
        observe(data.data)
      }
      return r
    }
    for (const backup of primaryOnly ? [false] : [false, true]) {
      fallback = backup
      const delivered = new Set()
      const mode = backup ? 'WEB' : 'PC'
      const counts = [0, 0, 0, 0, 0, 0]
      let tail = 0
      for (let page = 1; ; page++) {
        let result,
          refusals = 0,
          mismatches = 0
        const wanted = (page - 1) * 30
        for (let attempt = 0; !result; attempt++) {
          if (backup && attempt === 0) await sleep(7000)
          try {
            result = await discover('artistId', term, page, AbortSignal.timeout(12000), 'KW')
          } catch (e) {
            const limited = e.message === 'HTTP 429'
            if (limited ? ++refusals > 4 : e.message !== 'schema page' || ++mismatches > 4) throw e
            if (limited) throttles++
            else conflicts++
            const wait = limited ? Math.max(60000, (e.retryAt || 0) - Date.now()) : 15000
            console.log('RETRY', mode, term, page, e.message, Math.ceil(wait / 1000))
            await sleep(wait + 500)
          }
        }
        if (term === '336') assert.equal(total, 1705)
        assert.ok(total > 0)
        assert.equal(result.total, total)
        assert.equal(result.more, page * 30 < total)
        tail = Math.min(30, total - wanted)
        assert.equal(result.songs.length, tail)
        for (const [i, t] of result.songs.entries()) {
          const id = t.remote.id
          const same = (s) =>
            s.title === t.title &&
            s.artist === t.artist &&
            s.duration === t.duration &&
            s.remote.albumThumbUrl === t.remote.albumThumbUrl
          assert.ok(!delivered.has(id), 'duplicate recording')
          const ref = reference[wanted + i]
          assert.equal(id, ref.remote.id)
          assert.equal(t.remote.qualityType, ref.remote.qualityType)
          counts[t.remote.qualityType ?? 5]++
          if (backup) assert.ok(evidence.get(id)?.some(same), 'missing live web record')
          else assert.ok(same(ref))
          delivered.add(id)
        }
        console.log('PAGE', mode, term, page, tail, delivered.size, total, webRequests, details)
        if (!result.more) break
      }
      assert.equal(delivered.size, total)
      assert.equal(reference.length, total)
      const raw = [...pages.values()].flat()
      if (backup) {
        assert.ok(faults > 0)
        assert.equal(pages.size, Math.ceil(total / 20))
        assert.equal(raw.length, total)
      }
      const summary = {
        term,
        mode,
        total,
        tail,
        counts,
        pcRequests,
        anchorChanges,
        rejectedSnapshots,
        webRequests,
        details,
        throttles,
        conflicts,
        changedTotals
      }
      if (backup)
        Object.assign(summary, {
          rawUnique: new Set(raw).size,
          rawSame: raw.filter((rid, i) => rid === reference[i].remote.id).length
        })
      console.log('PASS', JSON.stringify(summary))
    }
    await sleep(1200)
  }
} finally {
  globalThis.fetch = network
  await dev.close()
}
