import '../helpers/test-output.mjs'
import { savedSamples } from '../helpers/media-samples.mjs'
import { sampleTracks } from '../helpers/stream-sample.mjs'
import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
  const { playbackRestricted } = await dev.ssrLoadModule('/src/shared/access.ts')
  const { qiVideo } = await dev.ssrLoadModule('/src/services/media/qiVideo.ts')
  const online = await dev.ssrLoadModule('/src/services/online.ts')
  const { search } = online
  const javaResolvers = process.env.LIGHTMUSIC_CHECK_JAVA_RESOLVERS === '1'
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
    'QI:recommended',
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
    'QS:recommended',
    'QQ:similar',
    'HF:similar',
    'GG:similar',
    'BI:author',
    'BI:partsId'
  ]
  const args = process.argv.slice(2)
  const java = args.includes('--java')
  const reference = []
  const jobs = args.length ? args.filter((k) => k !== '--java') : cases.slice()
  if (java && !jobs.length) throw Error('Select source:route samples after --java')
  const report = {}
  async function worker() {
    while (jobs.length) {
      const key = jobs.shift(),
        [source, spec] = key.split(':'),
        [kind, slot] = spec.split('@')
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
        if (kind === 'saved')
          items = savedSamples(source, (await dev.ssrLoadModule('/src/services/media/remote.ts')).remoteTrack)
        else if (kind === 'search')
          items = await search('夜曲', source, 1, time(), (_, why) => {
            failed = why
          })
        else if (kind === 'similar' || kind === 'partsId') {
          const entry = (await discover(kind === 'similar' ? 'new' : 'mvTop', '', 1, time(), source))
            .songs[0]
          const id = entry?.remote?.id
          items = id
            ? (
                await discover(
                  kind === 'similar' ? 'related' : 'partsId',
                  kind === 'similar' ? 'song.' + id : String(id),
                  1,
                  time(),
                  source
                )
              ).songs
            : []
        } else if (kind === 'author') {
          const menu = (await discover('hot', '', 1, time(), source)).items[0]
          const tracks = menu ? (await discover('playlistId', menu.id, 1, time(), source)).songs : []
          const author = tracks.flatMap((t) => t.remote?.credits || []).find((c) => c.id)
          items = author ? (await discover('userId', String(author.id), 1, time(), source)).songs : []
        } else {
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
        if (slot != null) {
          if (!/^[1-9]\d{0,3}$/.test(slot) || !items[Number(slot) - 1]) throw Error('schema')
          items = items.slice(Number(slot) - 1, Number(slot))
        }
        if (java) {
          const song = items.find((t) => !playbackRestricted(t))
          const info = song?.remote
          if (info?.id && !info.suggestion && /^[a-z0-9_-]{1,120}$/i.test(info.id)) {
            const hash = source === 'KG' && !song.video ? info.hash || info.id : ''
            reference.push([source + (song.video ? '.mv' : '.song'), info.id, hash].join(' '))
          }
        }
        await sampleTracks({
          playbackRestricted,
          qiVideo,
          items,
          source,
          time,
          reason,
          output,
          online,
          javaResolvers
        })
      } catch (e) {
        output.error = reason(e)
      }
      console.log(key, JSON.stringify(output))
    }
  }
  await Promise.all(Array.from({ length: 3 }, worker))
  if (java) await (await import('../reference/media-reference.mjs')).compareJava(reference)
  if (process.argv.length === 2)
    writeFileSync(
      '.scratch/runs/reports/stream-check.json',
      JSON.stringify(
        {
          checked: new Date().toISOString(),
          javaResolvers,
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
