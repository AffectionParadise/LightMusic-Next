import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { artistPage, clearArtistPages } from '../../src/services/sources/kw/artist'
import { artistGate } from '../../src/services/sources/kw/artistRequests'
import type { Results } from '../../src/services/catalogue/catalogue'

let now = Date.now()
const read = (page = 1, artist = '336', signal = new AbortController().signal) =>
  artistPage(artist, page, signal)
const ids = (page: Results) => page.songs.map((s) => Number(s.remote?.id))
const qualities = (page: Results) => page.songs.map((s) => s.remote?.qualityType)
const range = (start: number, n: number) => Array.from({ length: n }, (_, i) => i + start)
const primary = (id: number) => ({
  musicrid: 'MUSIC_' + id,
  artistid: 336,
  albumid: 5,
  name: 'PC ' + id,
  artist: '甲',
  duration: 200,
  formats: id % 2 ? 'HIRFLAC' : 'MP3H'
})
const online = (rid: number) => ({
  rid,
  musicrid: 'MUSIC_' + rid,
  name: 'Web ' + rid,
  artistid: 336,
  artist: '甲',
  albumid: 5,
  duration: 200,
  online: 1
})
const ok = (data: unknown) => Response.json({ code: 200, data })
const down = () => new Response(null, { status: 503 })
function pendingResponse() {
  let resolve!: (response: Response) => void
  const promise = new Promise<Response>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
function server(fn: (url: URL, signal: AbortSignal) => Response | Promise<Response>) {
  const requests = vi.fn(async (input: string, init: RequestInit) => {
    now += 1500
    return fn(new URL(input), init.signal!)
  })
  vi.stubGlobal('fetch', requests)
  return requests
}
beforeEach(() => {
  now += 300000
  vi.spyOn(Date, 'now').mockImplementation(() => now)
})
afterEach(() => {
  clearArtistPages()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('repairs live gaps by exact ID and retains every original quality, including Hi-Res zero', async () => {
  let fail = false
  const pages: number[] = [],
    details: number[] = []
  server((u) => {
    const pn = Number(u.searchParams.get('pn'))
    if (u.pathname === '/r.s')
      return fail ? down() : Response.json({ pn: 0, total: 60, musiclist: range(1, 60).map(primary) })
    if (u.pathname.endsWith('/musicInfo')) {
      const mid = Number(u.searchParams.get('mid'))
      details.push(mid)
      return ok(online(mid))
    }
    pages.push(pn)
    const rows = range(20 * (pn - 1) + 1, 20)
      .reverse()
      .map((id) => online(id === 23 ? 19 : id === 38 ? 42 : id))
    return ok({ pn, total: 60, list: rows })
  })
  const pc = [await read(), await read(2)]
  fail = true
  const web = await Promise.all([read(), read(2)])
  expect(pages).toEqual([1, 2, 3])
  expect(details).toEqual([23, 38])
  expect(web.flatMap(ids)).toEqual(range(1, 60))
  expect(web.flatMap(qualities)).toEqual(pc.flatMap(qualities))
  expect(qualities(web[0])[0]).toBe(0)
  expect(web.flatMap((p) => p.songs).every((t) => t.title === 'Web ' + t.remote?.id)).toBe(true)
  expect(web[1].more).toBe(false)
})

it.each([
  { rid: 92 },
  { musicrid: 'MUSIC_92' },
  { artistid: 999, artist: '乙' },
  { albumid: 8 },
  { online: 0 },
  { duration: 204 }
])('does not use a cached row to cover a conflicting detail %j', async (patch) => {
  let fail = false
  server((u) => {
    if (u.pathname === '/r.s')
      return fail ? down() : Response.json({ total: 30, musiclist: range(1, 30).map(primary) })
    if (u.pathname.endsWith('/musicInfo')) return ok({ ...online(23), ...patch })
    const keys = u.searchParams.get('pn') === '1' ? range(1, 20) : range(21, 10)
    return ok({ total: 30, list: keys.map((id) => online(id === 23 ? 19 : id)) })
  })
  await read()
  fail = true
  await expect(read()).rejects.toThrow()
})
it('rejects wholesale ranking changes without a burst of per-song lookups', async () => {
  let fail = false
  const req = server((u) => {
    if (u.pathname === '/r.s')
      return fail ? down() : Response.json({ total: 60, musiclist: range(1, 60).map(primary) })
    const start = Number(u.searchParams.get('pn')) * 20 + 101
    return ok({ total: 60, list: range(start, 20).map(online) })
  })
  await read()
  fail = true
  await expect(read()).rejects.toThrow('schema page')
  expect(req.mock.calls.some(([url]) => url.includes('/musicInfo'))).toBe(false)
})
it('keeps interleaved artists separate and refuses a duplicate crossing the next two-page window', async () => {
  const pages: string[] = []
  server((u) => {
    if (u.pathname === '/r.s') return down()
    const artistid = u.searchParams.get('artistid')!
    const pn = Number(u.searchParams.get('pn'))
    pages.push(artistid + '/' + pn)
    return ok({
      total: 90,
      list: range((pn - 1) * 20 + 1, pn === 5 ? 10 : 20).map((n) => ({
        ...online(n === 61 ? 5 : n),
        artistid
      }))
    })
  })
  await read()
  await read(1, '123')
  const page = await read(2)
  expect(ids(page)).toEqual(range(31, 30))
  expect(qualities(page).every((q) => q === undefined)).toBe(true)
  expect(pages).toEqual(['336/1', '336/2', '123/1', '123/2', '336/3'])
  await expect(read(3)).rejects.toThrow('schema page')
})
it('rechecks only the overlapping web page once on a cold start, keeping its corrected tail', async () => {
  const pages: number[] = []
  server((u) => {
    if (u.pathname === '/r.s') return down()
    const pn = Number(u.searchParams.get('pn'))
    const retry = pages.includes(pn)
    pages.push(pn)
    const list = range((pn - 1) * 20 + 1, 20).map((rid) =>
      online(!retry && (rid === 23 || rid === 42) ? 19 : rid)
    )
    return ok({ pn, total: 60, list })
  })
  expect([await read(), await read(2)].flatMap(ids)).toEqual(range(1, 60))
  expect(pages).toEqual([1, 2, 2, 3, 3])
})
it('rechecks an unpublished left boundary only when the right side is stable', async () => {
  const pages: number[] = []
  server((u) => {
    if (u.pathname === '/r.s') return down()
    const pn = Number(u.searchParams.get('pn'))
    pages.push(pn)
    const keys = range((pn - 1) * 20 + 1, 20)
    if (pages.length === 1) keys[19] = 21
    return ok({ pn, total: 60, list: keys.map(online) })
  })
  expect([await read(), await read(2)].flatMap(ids)).toEqual(range(1, 60))
  expect(pages).toEqual([1, 2, 2, 1, 3])
})
it.each([false, true])(
  'pins the published half of page two when repairing a stale tail (changed=%s)',
  async (changed) => {
    const pages: number[] = []
    server((u) => {
      if (u.pathname === '/r.s') return down()
      const pn = Number(u.searchParams.get('pn'))
      pages.push(pn)
      const keys = range((pn - 1) * 20 + 1, 20)
      if (pages.length === 2) keys[17] = 42
      if (pages.length === 5 && changed) keys[0] = 61
      return ok({ pn, total: 60, list: keys.map(online) })
    })
    const start = await read()
    if (changed) await expect(read(2)).rejects.toThrow('schema page')
    else expect(ids(await read(2))).toEqual(range(31, 30))
    expect(ids(start)).toEqual(range(1, 30))
    expect(pages).toEqual([1, 2, 3, 3, 2])
  }
)
it.each(['repeat', 'drift', 'total', 'throttle'])(
  'rejects %s during a bounded cold recheck',
  async (mode) => {
    let hits = 0
    server((u) => {
      if (u.pathname === '/r.s') return down()
      const pn = Number(u.searchParams.get('pn'))
      const retry = ++hits === 3
      if (retry && mode === 'throttle') return new Response(null, { status: 429 })
      const start = retry && mode === 'drift' ? 100 : (pn - 1) * 20 + 1
      const list = range(start, 20).map((n) => online(n === 23 && (!retry || mode === 'repeat') ? 19 : n))
      return ok({ pn, total: retry && mode === 'total' ? 61 : 60, list })
    })
    await expect(read()).rejects.toThrow(mode === 'throttle' ? 'HTTP 429' : 'schema page')
    expect(hits).toBe(mode === 'repeat' ? 4 : 3)
  }
)
it('does not reuse an expired order or a cleared catalogue', async () => {
  let fail = false
  server((u) =>
    u.pathname === '/r.s'
      ? fail
        ? down()
        : Response.json({ total: 20, musiclist: range(1, 20).map(primary) })
      : ok({ total: 20, list: range(1, 20).reverse().map(online) })
  )
  for (const reset of [
    () => {
      now += 121000
    },
    clearArtistPages
  ]) {
    fail = false
    await read()
    reset()
    fail = true
    const cold = await read()
    expect(ids(cold)).toEqual(range(1, 20).reverse())
    expect(qualities(cold).every((q) => q === undefined)).toBe(true)
  }
})
it('coalesces readers, aborting a network request only after the last one leaves', async () => {
  const task = pendingResponse()
  const req = server(() => task.promise)
  const a = new AbortController()
  const first = read(1, '336', a.signal)
  const second = read()
  a.abort()
  await expect(first).rejects.toMatchObject({ name: 'AbortError' })
  expect(req.mock.calls[0][1].signal?.aborted).toBe(false)
  task.resolve(Response.json({ total: 1, musiclist: [primary(1)] }))
  expect(ids(await second)).toEqual([1])
  expect(req).toHaveBeenCalledTimes(1)
})
it('discards an abandoned response even if the HTTP implementation ignores abort', async () => {
  const late = pendingResponse()
  let stale = true
  const req = server(() =>
    stale ? late.promise : Response.json({ total: 60, musiclist: range(101, 60).map(primary) })
  )
  const abort = new AbortController()
  const first = read(1, '336', abort.signal)
  abort.abort()
  stale = false
  const fresh = read()
  await expect(first).rejects.toMatchObject({ name: 'AbortError' })
  expect(ids(await fresh)).toEqual(range(101, 30))
  expect(req.mock.calls[0][1].signal?.aborted).toBe(true)
  late.resolve(Response.json({ total: 60, musiclist: range(1, 60).map(primary) }))
  await late.promise
  expect(ids(await read(2))).toEqual(range(131, 30))
})

it.each(['seconds', 'date', 'absent', 'business'])(
  'honours a %s rate limit across artists without immediately retrying',
  async (mode) => {
    let hits = 0
    server((u) => {
      if (u.pathname === '/r.s') return down()
      if (++hits > 1) return ok({ total: 1, list: [online(1)] })
      if (mode === 'business') return Response.json({ code: 429 })
      const headers = new Headers()
      if (mode === 'seconds') headers.set('Retry-After', '120')
      if (mode === 'date') headers.set('Retry-After', new Date(now + 120000).toUTCString())
      return new Response(null, { status: 429, headers })
    })
    await expect(read()).rejects.toThrow('HTTP 429')
    now += mode === 'seconds' || mode === 'date' ? 100000 : 50000
    await expect(read(1, '123')).rejects.toThrow('HTTP 429')
    expect(hits).toBe(1)
    now += 25000
    expect(ids(await read())).toEqual([1])
    expect(hits).toBe(2)
  }
)
it('extends consecutive refusals without a retry hint and resets after a successful read', async () => {
  const gate = artistGate(0)
  const signal = new AbortController().signal
  const send = vi.fn(async () => {
    throw Error('HTTP 429')
  })
  for (const wait of [60000, 180000, 300000, 300000]) {
    await expect(gate(signal, send)).rejects.toThrow('HTTP 429')
    now += wait - 1
    await expect(gate(signal, send)).rejects.toThrow('HTTP 429')
    now++
  }
  expect(send).toHaveBeenCalledTimes(4)
  await gate(signal, async () => true)
  await expect(gate(signal, send)).rejects.toThrow('HTTP 429')
  now += 60000
  expect(await gate(signal, async () => true)).toBe(true)
})
it('cancels a reader waiting for the next network slot', async () => {
  const gate = artistGate(1000)
  const control = new AbortController()
  const send = vi.fn(async () => 1)
  await gate(control.signal, send)
  const next = gate(control.signal, send)
  control.abort()
  await expect(next).rejects.toMatchObject({ name: 'AbortError' })
  expect(send).toHaveBeenCalledTimes(1)
})

it('keeps all 1705 slots through deep drift, a long 429 after page 30, and the 25-song tail', async () => {
  const order = range(1, 1705)
  const requests: number[] = []
  const seen = new Map<number, number>()
  let fail = false
  server((url) => {
    const pn = Number(url.searchParams.get('pn'))
    if (url.pathname === '/r.s') {
      if (fail) return down()
      const rn = Number(url.searchParams.get('rn'))
      requests.push(rn)
      expect(pn).toBe(0)
      const keys = order.slice(0, rn)
      if (rn > 60) [keys[3], keys[80]] = [keys[80], keys[3]]
      return Response.json({ pn, total: order.length, musiclist: keys.map(primary) })
    }
    expect(url.pathname).toMatch(/artistMusic$/)
    const count = seen.get(pn) ?? 0
    seen.set(pn, count + 1)
    if (!count && pn === 48) return new Response(null, { status: 429, headers: { 'Retry-After': '240' } })
    const rows = order.slice((pn - 1) * 20, pn * 20)
    if (!count && (pn === 6 || pn === 86)) rows.splice(0, rows.length, ...order.slice(0, rows.length))
    return ok({ pn, total: order.length, list: rows.map(online) })
  })
  const all = async () => {
    const pages = []
    for (let page = 1; page <= 57; ++page) {
      if (fail && page === 32) {
        await expect(read(page)).rejects.toThrow('HTTP 429')
        now += 180000
        await expect(read(page)).rejects.toThrow('HTTP 429')
        expect(seen.get(48)).toBe(1)
        now += 61000
      }
      const p = await read(page)
      expect(p.songs).toHaveLength(page === 57 ? 25 : 30)
      expect(p.total).toBe(1705)
      expect(p.more).toBe(page < 57)
      pages.push(p)
      now += 12000
    }
    return pages
  }
  const pc = await all()
  expect(requests).toEqual([60, 1705])
  // 81 moved ahead of the pinned 60. It must lead the unseen suffix while
  // 4 keeps its published position and cannot appear again on page three.
  const expected = [...range(1, 60), 81, ...range(61, 20), ...range(82, 1624)]
  expect(pc.flatMap(ids)).toEqual(expected)
  expect([...new Set(pc.flatMap(ids))].sort((a, b) => a - b)).toEqual(order)
  fail = true
  const web = await all()
  expect(web.flatMap(ids)).toEqual(expected)
  expect([...new Set(web.flatMap(ids))].sort((a, b) => a - b)).toEqual(order)
  expect(web.flatMap(qualities)).toEqual(pc.flatMap(qualities))
  expect(web.flatMap((p) => p.songs).every((t) => t.title === 'Web ' + t.remote?.id)).toBe(true)
  expect([...seen.keys()]).toEqual(range(1, 86))
  expect([...seen].filter(([, count]) => count > 1)).toEqual([
    [6, 2],
    [48, 2],
    [86, 2]
  ])
})

it('rejects an inconsistent snapshot and retries only that read before publishing the next page', async () => {
  let count = 0
  server((u) => {
    const rn = Number(u.searchParams.get('rn'))
    const keys = range(1, rn)
    if (++count === 2) keys[0] = 1000
    return Response.json({ total: 95, musiclist: keys.map(primary) })
  })
  const pages = [await read(), await read(2), await read(3), await read(4)]
  expect(pages.flatMap(ids)).toEqual(range(1, 95))
  expect(count).toBe(3)
})

it.each(['limit', 'drift'])(
  'retains only a verified web batch after a %s on the adjacent batch',
  async (mode) => {
    let fail = false,
      fixed = false
    const pages: number[] = []
    server((u) => {
      if (u.pathname === '/r.s')
        return fail ? down() : Response.json({ total: 60, musiclist: range(1, 60).map(primary) })
      const pn = Number(u.searchParams.get('pn'))
      pages.push(pn)
      if (!fixed && pn === 2 && mode === 'limit') return new Response(null, { status: 429 })
      const start = !fixed && pn === 2 ? 41 : (pn - 1) * 20 + 1
      return ok({ total: 60, list: range(start, 20).map(online) })
    })
    await read()
    fail = true
    await expect(read()).rejects.toThrow(mode === 'limit' ? 'HTTP 429' : 'schema page')
    now += 61000
    fixed = true
    const web = [await read(), await read(2)]
    expect(web.flatMap(ids)).toEqual(range(1, 60))
    expect(pages).toEqual(mode === 'limit' ? [1, 2, 2, 3] : [1, 2, 2, 2, 3])
  }
)

it.each(['duplicate', 'foreign', 'truncated'])(
  'does not cache a %s full response or lose the prefix',
  async (mode) => {
    let count = 0
    server((u) => {
      const rn = Number(u.searchParams.get('rn'))
      const rows = range(1, rn).map(primary)
      if (++count === 2) {
        if (mode === 'duplicate') rows[89] = rows[88]
        if (mode === 'foreign') rows[89].artistid = 42
        if (mode === 'truncated') rows.pop()
      }
      return Response.json({ total: 95, musiclist: rows })
    })
    await read()
    await read(2)
    await expect(read(3)).rejects.toThrow(/schema/)
    expect(ids(await read(3))).toEqual(range(61, 30))
    expect(ids(await read(4))).toEqual(range(91, 5))
    expect(count).toBe(3)
  }
)
