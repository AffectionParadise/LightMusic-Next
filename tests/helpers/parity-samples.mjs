import { createServer } from 'vite'
import { savedSamples } from './media-samples.mjs'
import { compareJava } from '../reference/media-reference.mjs'

export const matrix =
  'NC:orange KG:new QQ:search KW:instrumental MG:new QI:search FS:search HF:search GG:search FA:hotSongs LZ:newAlbum BI:recommended QS:instrumental ME:programSearch XM:saved NC:mvTop KG:mvTop QQ:mv@2 KW:mv QI:mvTop FS:mvTop HK:mvTop BI:mvTop YY:saved FA:mvTop@101 LZ:mvTop'.split(
    ' '
  )

export const playbackMatrix =
  'NC:orange NC:search@3 KG:new@1 QQ:search@5 KW:instrumental@10 MG:new@1 QI:search@3 FS:search@1 HF:search@1 GG:search@1 FA:hotSongs@1 LZ:newAlbum@1 BI:recommended@1 QS:instrumental ME:programSearch@3 XM:saved@2 NC:mvTop@1 KG:mvTop@1 QQ:mv@2 KW:mv@1 QI:mvTop@27 FS:mvTop@1 HK:mvTop@1 BI:mvTop@1 YY:saved@3 FA:mvTop@101 LZ:mvTop@1'.split(
    ' '
  )
// Send the same catalogue entry to both engines. Never save provider URLs in a report.
export async function collectSamples(routes, options = {}) {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true }
  })
  try {
    const load = (f) => server.ssrLoadModule('/src/' + f + '.ts')
    const { search, stream, serviceError } = await load('services/online')
    const { discover } = await load('services/catalogue/discover')
    const { remoteTrack } = await load('services/media/remote')
    const { qiParts } = await load('services/media/qiVideo')
    const { resolveMedia } = await load('services/media/mediaSources')
    const { playbackRestricted } = await load('shared/access')
    const tasks = [...routes],
      result = {}
    const getItems = async (source, kind) => {
      const signal = AbortSignal.timeout(30000)
      if (kind === 'saved') return savedSamples(source, remoteTrack)
      // Fixed IDs from the original download-recovery run. Search positions
      // drift, especially for Qishui. Keep the original catalogue flags.
      if (kind === 'direct') {
        const pinned = {
          MG: ['69098400002', '尘埃', '王菲', 0],
          HF: ['23336', '夜曲(Live)', '周杰伦', 0],
          GG: ['47649', '蓝色夜曲', '李健', 0],
          QS: ['7391704304577103873', '集中注意力', '静心禅音', 225]
        }[source]
        if (!pinned) throw Error('Unknown reference')
        const [id, title, artist, duration] = pinned
        const [t] = remoteTrack(source, id, title, artist, '', duration)
        if (source === 'QS') Object.assign(t.remote, { onlyVipPlay: false, onlyVipDownload: true })
        return [t]
      }
      // Search rankings change between quality runs. Keep these comparisons
      // tied to the same public catalogue IDs as the initial failure report.
      if (source === 'NC' && (kind === 'nocturne' || kind === 'nightSong')) {
        const id = kind === 'nocturne' ? '1394617453' : '3385543623'
        return (await search('夜曲', source, 1, signal)).filter((t) => String(t.remote?.id) === id)
      }
      if (kind === 'orange')
        return (await search('橘子酸 那艺娜', source, 1, signal)).filter(
          (t) => String(t.remote?.id) === '3461414377' && t.title === '橘子酸' && t.artist === '那艺娜'
        )
      if (['instrumental', 'search'].includes(kind))
        return search(kind === 'instrumental' ? '轻音乐' : '夜曲', source, 1, signal)
      const page = await discover(
        kind,
        kind === 'mv' ? '夜曲' : kind === 'programSearch' ? '音乐' : '',
        1,
        signal,
        source
      )
      if (['newAlbum', 'recommended'].includes(kind) && page.items[0])
        return (
          await discover(
            kind === 'newAlbum' ? 'albumId' : 'playlistId',
            page.items[0].id,
            1,
            signal,
            source
          )
        ).songs
      return page.songs
    }
    async function worker() {
      while (tasks.length) {
        const key = tasks.shift()
        const [source, spec] = key.split(':'),
          [kind, index] = spec.split('@')
        try {
          const items = await getItems(source, kind)
          const eligible = items.filter((t) => t.source === source && !t.remote?.suggestion)
          const flag = (t) =>
            !!(
              playbackRestricted(t) ||
              Number(t.remote?.fee) ||
              Number(t.remote?.privilege) ||
              Number(t.remote?.payPlay)
            )
          const choices = index
            ? [items[Number(index) - 1]]
            : options.audit
              ? [eligible[0], eligible.find(flag), eligible.find((t) => !flag(t))]
              : eligible
                  .filter(
                    (t) =>
                      kind === 'direct' ||
                      source !== 'QS' ||
                      (!t.remote?.onlyVipDownload && !t.remote?.onlyVipPlay)
                  )
                  .slice(0, 3)
          const rows = []
          for (const t of new Set(choices.filter(Boolean))) {
            const id = String(t.remote?.id)
            const hash = source === 'KG' && !t.video ? String(t.remote.hash || id) : ''
            const fields = [source + (t.video ? '.mv' : '.song'), id, hash]
            const input =
              /^[a-z0-9_-]{1,120}$/i.test(id) && /^([a-f0-9]{32})?$/i.test(hash) ? fields.join(' ') : null
            const row = {
              index: items.indexOf(t) + 1,
              flag: flag(t),
              fingerprint: t.id.split('-').at(-1).slice(0, 12)
            }
            if (options.audit)
              for (const purpose of ['play', 'download']) {
                try {
                  const signal = AbortSignal.timeout(30000)
                  if (source === 'QI' && t.video) {
                    const url = new URL(await resolveMedia(t, signal, 720, purpose))
                    if (url.pathname.endsWith('.m3u8')) {
                      const { parts } = await qiParts(t, url, signal)
                      row[purpose] = (await parts[0](signal)).length ? 'bytes' : 'empty'
                      continue
                    }
                  }
                  const res = await stream(
                    t,
                    'bytes=0-8191',
                    signal,
                    t.video ? 720 : 128000,
                    purpose,
                    false,
                    true
                  )
                  const reader = res.body.getReader()
                  try {
                    row[purpose] = (await reader.read()).value?.length ? 'bytes' : 'empty'
                  } finally {
                    await reader.cancel()
                  }
                } catch (e) {
                  row[purpose] = e.detail || e.cause?.code || serviceError(e)
                }
              }
            rows.push({ row, input, t })
          }
          result[key] = rows
          console.log(
            'sample',
            key,
            rows
              .map(
                (r) =>
                  r.row.index +
                  (r.row.flag ? '*' : '') +
                  (options.audit ? ' ' + r.row.play + '/' + r.row.download : '')
              )
              .join(', ')
          )
        } catch (e) {
          console.log('sample', key, e.cause?.code || serviceError(e))
          result[key] = []
        }
      }
    }
    await Promise.all(Array.from({ length: 3 }, worker))
    const all = routes.flatMap((k) => result[k]).filter((r) => r.input)
    for (let i = 0; i < all.length; i += 16) {
      const group = all.slice(i, i + 16)
      const ref = await compareJava(
        group.map((r) => r.input),
        true
      )
      group.forEach(({ row }, j) => (row.java = ref[j]))
    }
    return result
  } finally {
    await server.close()
  }
}
