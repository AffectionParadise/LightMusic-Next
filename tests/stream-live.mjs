import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { discover } = await dev.ssrLoadModule('/src/services/discover.ts')
  const { search, stream, lyrics, deliveredSource } = await dev.ssrLoadModule('/src/services/online.ts')
  const cases = [
    'NC:search',
    'NC:programSearch',
    'XM:programSearch',
    'ME:programSearch',
    'KG:hotSongs',
    'KW:hotSongs',
    'QQ:hotSongs',
    'MG:recommended',
    'FS:recommended',
    'QQ:recommended',
    'KW:recommended',
    'KG:recommended',
    'NC:recommended',
    'NC:new',
    'NC:hotSongs',
    'NC:mvTop',
    'KG:new',
    'KG:mvTop',
    'QQ:new',
    'QQ:mvTop',
    'KW:new',
    'KW:search',
    'KG:search',
    'QQ:search',
    'HK:mvTop',
    'MG:new',
    'MG:singers',
    'MG:search',
    'MG:hotSongs',
    'ME:search',
    'QI:search',
    'QI:new',
    'QI:mvTop',
    'YY:mv',
    'BI:mvTop',
    'BI:recommended',
    'BI:hot',
    'BI:allPlaylists',
    'ME:program',
    'FA:hotSongs',
    'FA:mvTop',
    'GG:new',
    'HF:hotSongs',
    'GG:hotSongs',
    'GG:search',
    'HF:search',
    'FS:search',
    'QS:search',
    'HF:new',
    'XM:search',
    'FS:new',
    'LZ:newAlbum',
    'LZ:mvTop',
    'QS:recommended'
  ]
  const jobs = process.argv.length > 2 ? process.argv.slice(2) : cases.slice()
  const report = {}
  async function worker() {
    while (jobs.length) {
      const key = jobs.shift(),
        [source, kind] = key.split(':')
      const output = (report[key] = {})
      const time = () => AbortSignal.timeout(9500)
      let failed
      const reason = (e) =>
        failed ||
        e?.cause?.code ||
        e?.detail ||
        (/^(schema( -?\d+)?|restricted|HTTP \d+)$/.test(e.message) ? e.message : e.constructor.name)
      try {
        let items
        if (kind === 'search')
          items = await search('夜曲', source, 1, time(), (_, why) => {
            failed = why
          })
        else {
          const data = await discover(
            kind,
            kind === 'mv' ? '夜曲' : kind === 'programSearch' ? '音乐' : '',
            1,
            time(),
            source
          )
          if (
            kind === 'newAlbum' ||
            kind === 'recommended' ||
            kind === 'hot' ||
            kind === 'allPlaylists' ||
            kind === 'singers'
          ) {
            const id = data.items[0]?.id
            items = id
              ? (
                  await discover(
                    kind === 'newAlbum' ? 'albumId' : kind === 'singers' ? 'artistId' : 'playlistId',
                    id,
                    1,
                    time(),
                    source
                  )
                ).songs
              : []
          } else items = data.songs
        }
        output.count = items.length
        if (items.some((t) => t.remote?.catalogueMatch))
          output.scope = source === 'BI' ? 'chart excerpt only' : 'public catalogue only'
        if (items.some((t) => t.remote?.suggestion)) output.scope = 'suggestions only'
        for (const song of items.filter((t) => !t.remote?.onlyVipPlay).slice(0, source === 'QS' ? 6 : 3)) {
          if (!song.video && !output.lyrics) {
            try {
              output.lyrics = !!(await lyrics(song, time()))?.lyric
            } catch {
              output.lyrics = false
            }
          }
          for (const purpose of ['play', 'download']) {
            if (output[purpose]?.bytes) continue
            try {
              const r = await stream(song, 'bytes=0-8191', time(), song.video ? 720 : 128000, purpose)
              const reader = r.body.getReader()
              try {
                const { value } = await reader.read()
                if (!value?.length) throw new Error('empty')
                const signature = Buffer.from(value.slice(0, 12))
                const media = signature.includes('ftyp')
                  ? 'mp4'
                  : signature.includes('fLaC')
                    ? 'flac'
                    : signature.includes('ID3') || signature[0] === 255
                      ? 'mpeg'
                      : 'unknown'
                output[purpose] = {
                  via: deliveredSource(song, r),
                  status: r.status,
                  mime: r.headers.get('content-type')?.split(';')[0],
                  bytes: Math.min(8192, value.length),
                  media
                }
              } finally {
                await reader.cancel()
              }
            } catch (e) {
              output[purpose] = reason(e)
            }
          }
          if (output.play?.bytes && output.download?.bytes) break
        }
      } catch (e) {
        output.error = reason(e)
      }
      console.log(key, JSON.stringify(output))
    }
  }
  await Promise.all(Array.from({ length: 3 }, worker))
  if (process.argv.length === 2)
    writeFileSync(
      'docs/stream-check.json',
      JSON.stringify(
        {
          checked: new Date().toISOString(),
          sample: 'First 3 items without a known VIP playback flag (6 for QS), byte ranges only',
          results: outputSorted()
        },
        null,
        2
      ) + '\n'
    )
  function outputSorted() {
    return Object.fromEntries(cases.map((k) => [k, report[k]]))
  }
} finally {
  await dev.close()
}
