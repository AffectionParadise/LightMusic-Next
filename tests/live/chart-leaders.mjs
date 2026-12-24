// Two independent public catalogue reads. No login, media requests or playback.
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-live-leaders-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const failures = []
try {
  const w = await app.firstWindow()
  await w.locator('main').waitFor()
  // Compare against the source's original slots too. Both views use the
  // same parser, so agreement between the two alone would miss dropped rows.
  await app.evaluate(() => {
    const fetch = globalThis.fetch
    globalThis.fetch = async (input, init) => {
      const response = await fetch(input, init)
      const path = new URL(input.url || input).pathname
      if (!response.ok || !/playlist\/detail|musicu\.fcg|rank\/(song|audio)|ksong\.s|rank-info|bd\/list|pc\/charts\/|toplist\/music_list|soundalllist/.test(path))
        return response
      const payload = await response.clone().json().catch(() => null)
      if (!payload) return response
      const qq = payload.req?.data
      const chart = payload.chart?.track_ranks
      const slots = payload.playlist?.trackIds?.map((t) => t.id)
        || qq?.data?.song?.map((t) => qq.songInfoList.find((r) => String(r.id) === String(t.songId))?.mid)
        || payload.musiclist?.map((t) => t.id)
        || payload.data?.info?.map?.((t) => t.album_audio_id)
        || payload.data?.songlist?.map((t) => t.album_audio_id)
        || payload.data?.contents?.map?.((t) => t.copyrightId)
        || payload.data?.result?.map?.((t) => t.TSID)
        || chart?.map((r) => r.rank?.track_id || r.track.id)
        || payload.data?.list?.map?.((t) => t.music_id)
        || payload.info?.sounds?.map((t) => t.id)
      if (slots?.length) globalThis.chartSlots = slots.slice(0, 3)
      return response
    }
  })
  const sources = ['NC', 'KG', 'KW', 'QQ', 'MG', 'QI', 'QS', 'BI', 'ME']
  const requested = process.argv.slice(2)
  assert.ok(requested.every((s) => sources.includes(s)))
  const read = (source, id) => w.evaluate(({ source, id }) =>
    window.light.discover(id ? 'rankId' : 'rank', id || '', 1, source, true), { source, id })
  const errorCode = (e) => String(e.message).match(/catalog-[a-z-]+|HTTP \d+|TimeoutError|AbortError|unavailable/)?.[0] || 'request'
  for (const source of requested.length ? requested : sources) {
    let charts
    try {
      charts = (await read(source)).items.filter((t) => t.kind === 'rank' && t.source === source)
      if (!charts.length) throw Error('unavailable')
    } catch (e) {
      failures.push([source, 'menu', errorCode(e)])
      console.log(source, 'menu', errorCode(e))
      continue
    }
    console.log(source, 'charts', charts.length)
    for (const chart of charts.slice(0, 3)) {
      const key = (source === 'NC' ? '' : source + '-') + 'rank-' + chart.id
      try {
        await app.evaluate(() => { globalThis.chartSlots = [] })
        const { rows, missing } = await w.evaluate((key) => window.light.chartLeaders(key, true), key)
        const slots = await app.evaluate(() => globalThis.chartSlots)
        const original = slots.length === 3 && slots.every((id, i) => {
          const entry = rows.find((row) => row.rank === i + 1)
          if (!id) return false
          return source === 'BI' ? entry?.video?.musicId === id :
            entry?.track?.id === source + '-' + createHash('sha256').update(String(id)).digest('hex')
        })
        await wait(250)
        const full = await read(source, chart.id)
        const gaps = full.ncGap?.positions ?? full.kg?.unavailablePositions ?? []
        let n = 0
        const expected = full.bili?.chart || full.kg?.excerpt || (full.songs.length
          ? full.songs.map((track) => {
              do n++
              while (gaps.includes(n))
              const rank = track.chart?.rank ?? n
              return { rank, title: track.title, track }
            }).filter(({ track }) => !track.video)
          : full.items.filter((t) => t.kind === 'album').map((t, i) => ({ rank: i + 1, title: t.name })))
        const signature = (row) => [row.rank, row.track?.id || row.musicId || row.video?.musicId, row.title || row.name]
        const start = expected.filter((t) => t.rank >= 1 && t.rank <= 3).sort((a, b) => a.rank - b.rank).slice(0, 3)
        const match = JSON.stringify(rows.map(signature)) === JSON.stringify(start.map(signature))
        const statuses = rows.map(({ rank, track }) => rank + '-' + (!track ? 'listing' :
          track.source !== source || !track.id ? 'identity' : track.missing ? 'missing' :
          track.restricted ? track.restrictionHint || 'restricted' : 'candidate'))
        const stale = chart.preview?.filter((s, i) => rows[i] && !s.includes(rows[i].title)).length
        console.log(key, chart.name.slice(0, 24), match ? 'match' : 'MISMATCH',
          original ? 'raw-ok' : slots.length ? 'RAW-MISMATCH' : 'NO-RAW', statuses.join(','),
          'page', expected.length, 'gaps', gaps.filter((n) => n <= 3), 'different highlights', stale || 0)
        if (!original || !match || missing.length || !rows.length || statuses.some((s) => s.endsWith('identity')) ||
          (new Set(rows.map((r) => r.rank)).size < 3 && expected.length >= 3))
          failures.push([source, chart.id, !original ? 'original slots' : match ? 'incomplete' : 'mismatch'])
      } catch (e) {
        failures.push([source, chart.id, errorCode(e)])
        console.log(key, errorCode(e))
      }
      await wait(250)
    }
  }
  assert.deepEqual(failures, [])
} finally {
  await app.close()
}
