// Public catalogue through the real renderer IPC. Run with --expiry for a real two-minute wait.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'LightMusic-xm-pages-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  env,
  args: [resolve(process.env.LIGHTMUSIC_TEST_APP || '.'), '--mute-audio']
})
const albums = ['96978008', '84674973']
const failures = []
let stage = 'startup'
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  // Pass every fetch through unchanged. Record only endpoint categories and public
  // numeric IDs/counts, never URLs, enclosure data, headers or media tokens.
  await app.evaluate(() => {
    const original = globalThis.fetch
    const events = []
    globalThis.readXmEvents = () => Promise.all(events.splice(0))
    globalThis.fetch = async (...args) => {
      const u = new URL(args[0].url ?? args[0])
      const res = await original(...args)
      if (u.hostname !== 'www.ximalaya.com') return res
      const path = u.pathname
      if (path === '/revision/album/v1/getTracksList')
        events.push(
          res
            .clone()
            .json()
            .then((data) => ({ kind: 'list', code: Number(data.ret) }))
        )
      if (/^\/album\/\d+\.xml$/.test(path))
        events.push(
          res
            .clone()
            .text()
            .then((text) => ({
              kind: 'rss',
              ids: Array.from(text.matchAll(/\/sound\/(\d+)\/?<\/link>/g), (m) => m[1])
            }))
        )
      if (path.endsWith('/queryRelativeTracksById'))
        events.push(
          res
            .clone()
            .json()
            .then((res) => ({
              kind: 'stats',
              rows: (Array.isArray(res.data) ? res.data : [])
                .filter((r) => r.id === r.trackInfo?.id && r.id === r.statCountInfo?.id)
                .map((r) => [String(r.trackInfo.albumId), String(r.id), Number(r.statCountInfo.playCount)])
            }))
        )
      return res
    }
  })
  const rss = new Map()
  const verified = new Map()
  const verify = (ok, reason) => {
    if (!ok) {
      console.error('FAIL', stage, reason)
      failures.push(stage + ' ' + reason)
    }
  }
  async function page(id, kind, index, expected) {
    stage = [id, kind, index].join(' ')
    const result = await w
      .evaluate((a) => window.light.discover(...a), [kind, id, index, 'XM'])
      .catch(() => null)
    const events = await app.evaluate(() => globalThis.readXmEvents())
    const album = id.split('_')[0]
    const reverse = kind === 'radioDescId' || id.endsWith('_1')
    for (const e of events) {
      if (e.kind === 'rss') {
        rss.set(album, e.ids)
        verified.set(album, new Map())
      }
      for (const [a, k, v] of e.rows ?? []) if (a === album) verified.get(album)?.set(k, v)
    }
    const paths = events.map((e) => e.kind).join('+')
    const songs = result?.songs ?? []
    const counted = songs.filter((t) => Number.isSafeInteger(t.plays)).length
    console.log(
      stage,
      'requests',
      paths || '-',
      'rows',
      songs.length,
      'plays',
      counted,
      'total',
      result?.total,
      events.find((e) => e.kind === 'list')?.code ?? ''
    )
    verify(paths === expected, 'expected ' + (expected || 'no requests'))
    if (!result || !songs.length) {
      verify(false, 'empty page')
      return
    }
    const ids = [...(rss.get(album) ?? [])]
    if (reverse) ids.reverse()
    verify(
      ids.length > 30 && result.total === ids.length && result.xm?.feedCount === ids.length,
      'total vs RSS ' + ids.length
    )
    verify(result.more === index * 30 < ids.length, 'next page')
    verify(
      JSON.stringify(songs.map((t) => t.resourceId)) ===
        JSON.stringify(ids.slice((index - 1) * 30, index * 30)),
      'episode order'
    )
    if (kind === 'xmFeed') {
      verify(counted === songs.length && songs.every((t) => t.credits?.[0]?.id), 'stats coverage')
      verify(
        songs.every((t) => verified.get(album)?.get(t.resourceId) === t.plays),
        'play counts vs response'
      )
    }
    return result
  }
  for (const id of albums) {
    const first = await page(id, 'radioId', 1, 'list+rss')
    if (!first) continue
    const pages = Math.ceil(first.total / 30)
    assert.ok(pages > 1 && pages <= 6)
    for (const kind of ['radioId', 'radioDescId']) {
      for (let i = 1; i <= pages; i++) await page(id, kind, i, '')
    }
    await page(id, 'radioId', 1, '')
    for (const sort of [0, 1]) {
      for (let i = 1; i <= pages; i++) await page(id + '_' + sort, 'xmFeed', i, sort ? '' : 'stats')
      await page(id + '_' + sort, 'xmFeed', 1, '')
    }
  }
  if (process.argv.includes('--expiry')) {
    console.log('Waiting for natural cache expiry')
    await w.waitForTimeout(122000)
    await page(albums[0] + '_0', 'xmFeed', 1, 'rss+stats')
    await page(albums[0], 'radioId', 1, '')
    await page(albums[1], 'radioId', 1, 'list+rss')
    await page(albums[1], 'radioDescId', 1, '')
    await page(albums[1] + '_1', 'xmFeed', 1, 'stats')
    await page(albums[1] + '_1', 'xmFeed', 1, '')
  }
  assert.deepEqual(failures, [])
  console.log('PASS RSS, both orders, matching play counts and request totals')
} catch (error) {
  console.error('At', stage, error.name)
  process.exitCode = 1
} finally {
  await app.close()
}
