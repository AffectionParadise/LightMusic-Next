import '../helpers/test-output.mjs'
import { createServer } from 'vite'
import { writeFileSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { discover } = await server.ssrLoadModule('/src/services/catalogue/discover.ts')
  const { meAudio } = await server.ssrLoadModule('/src/services/media/meAudio.ts')
  const { stream } = await server.ssrLoadModule('/src/services/online.ts')
  const report = {
    version: JSON.parse(readFileSync('package.json', 'utf8')).version,
    at: new Date().toISOString(),
    pages: [],
    probes: []
  }
  const signal = () => AbortSignal.timeout(14000)
  const reason = (e) =>
    ['protected', 'playlist', 'unavailable', 'login', 'programme-access', 'audio-download'].includes(
      e.detail
    )
      ? e.detail
      : /abort|timeout/i.test(e.name)
        ? 'timeout'
        : /^HTTP \d{3}$/.test(e.message)
          ? e.message
          : 'failed'
  async function page(category = '', n = 1) {
    const data = await discover('programSearch', '音乐', n, signal(), 'ALL', true, category)
    const bySource = {}
    for (const t of data.songs) bySource[t.source] = (bySource[t.source] || 0) + 1
    if (category) assert.ok(data.songs.every((t) => t.source === 'ME'))
    report.pages.push({
      category: category || 'ALL',
      page: n,
      count: data.songs.length,
      bySource,
      categories: data.categories?.length,
      failed: data.failed || []
    })
    return data
  }
  const all = await page()
  const tag =
    all.categories?.find((t) => t === '音乐') || all.categories?.find((t) => /音乐|翻唱|广播剧/.test(t))
  let sample = all.songs.filter((t) => t.source === 'ME')
  if (tag) {
    const first = await page(tag)
    const second = await page(tag, 2)
    const ids = new Set(first.songs.map((t) => t.id))
    report.freshOnSecond = second.songs.filter((t) => !ids.has(t.id)).length
    sample = [...first.songs.slice(0, 2), ...second.songs.slice(0, 1), ...sample]
    await page()
  }
  for (const t of [...new Map(sample.map((t) => [t.id, t])).values()].slice(0, 5)) {
    const probe = {}
    for (const [purpose, quality] of [
      ['play', 128000],
      ['play', 320000],
      ['download', 128000]
    ]) {
      const key = purpose + '-' + quality
      try {
        const choice = await meAudio(t, quality, purpose, signal())
        if (choice.playlist?.parts[0].kind === 'ts') {
          probe[key] = 'TS manifest'
          continue
        }
        const response = await stream(
          t,
          choice.playlist && purpose === 'download' ? null : 'bytes=0-4095',
          signal(),
          quality,
          purpose,
          false,
          false
        )
        const reader = response.body?.getReader()
        try {
          probe[key] = (await reader?.read())?.value?.byteLength ? 'bytes' : 'empty'
        } finally {
          await reader?.cancel()
        }
      } catch (e) {
        probe[key] = reason(e)
      }
    }
    report.probes.push(probe)
  }
  if (process.argv.includes('--samples')) {
    // Fixed IDs from the 2026-12-17 catalogue. Exercise both quality orders on
    // the same episodes even when the ranking changes. Do not save signed URLs.
    report.samples = []
    for (const id of [
      3326856, 984899, 1032953, 144796, 11326256, 4010182, 80180, 224805, 5911789, 6733589, 6733630,
      1310094, 13548539, 11415699, 1689161
    ]) {
      const row = { id }
      try {
        const { songs } = await discover('programSearch', 'id:' + id, 1, signal(), 'ME')
        const song = songs[0]
        if (!song) throw Error('missing')
        row.download = song.remote?.download
        for (const quality of [128000, 320000]) {
          try {
            const choice = await meAudio(song, quality, 'play', signal())
            row[quality] = choice.playlist ? 'clear playlist' : 'direct link'
          } catch (error) {
            row[quality] = reason(error)
          }
          // The resolver tries both candidate URLs before reporting protection.
          if (row[quality] === 'protected' || row[quality] === 'programme-access') break
        }
      } catch (error) {
        row.error = reason(error)
      }
      report.samples.push(row)
    }
  }
  writeFileSync('.scratch/runs/reports/program-check.json', JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report))
} finally {
  await server.close()
}
