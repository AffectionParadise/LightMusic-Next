import '../helpers/test-output.mjs'
import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { channels, songChannels, programOnly, lyricSources } =
    await dev.ssrLoadModule('/src/shared/sources.ts')
  const { querySource, auxiliary } = await dev.ssrLoadModule('/src/services/providers.ts')
  const { search, lyrics } = await dev.ssrLoadModule('/src/services/online.ts')
  const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
  const result = {}
  const jobs = Object.keys(channels)
  const more = process.argv.slice(2)
  if (more.length) jobs.splice(0, jobs.length, ...more)
  async function worker() {
    while (jobs.length) {
      const key = jobs.shift()
      const signal = AbortSignal.timeout(12000)
      try {
        const rows = key.startsWith('nc-')
          ? await discover(
              key.slice(3),
              key === 'nc-comments' ? '186016' : key === 'nc-suggest' ? '夜曲' : '',
              1,
              signal
            ).then((r) => [...r.items, ...r.songs, ...(r.notes || [])])
          : await (['NC', 'KG'].includes(key)
              ? search('夜曲', key, 1, signal)
              : songChannels.includes(key) || programOnly.includes(key)
                ? querySource(key, '夜曲', 1, signal)
                : auxiliary(key, '夜曲', 1, signal))
        result[key] = { rows: rows.length }
        if (rows.some((t) => t.remote?.catalogueMatch)) result[key].scope = 'public catalogue only'
        if (rows.some((t) => t.remote?.suggestion)) result[key].scope = 'suggestions only'
        if (rows[0] && lyricSources.includes(key))
          result[key].lyrics = !!(await lyrics(rows[0], signal).catch(() => null))?.lyric
      } catch (e) {
        result[key] = {
          error:
            e.cause?.code ||
            (e.name === 'SyntaxError'
              ? 'non-JSON'
              : /^(HTTP \d+|schema|source|restricted|no public audio)/.test(e.message)
                ? e.message.slice(0, 42)
                : e.name)
        }
      }
      console.log(key, result[key])
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  writeFileSync(
    more.length ? '.scratch/runs/reports/discovery-check.json' : '.scratch/runs/reports/provider-check.json',
    JSON.stringify({ date: new Date().toISOString(), keyword: '夜曲', result }, null, 2)
  )
} finally {
  await dev.close()
}
