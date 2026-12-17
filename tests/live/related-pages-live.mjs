import { createServer } from 'vite'
import { writeFileSync, readFileSync } from 'node:fs'

const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const timeout = () => AbortSignal.timeout(10000)
try {
  const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
  const { artistInfo } = await dev.ssrLoadModule('/src/services/catalogue/artistInfo.ts')
  const results = {}
  async function check(source, kind, term = '', label = kind) {
    const key = source + ':' + label
    try {
      const r = await discover(kind, term, 1, timeout(), source)
      results[key] = {
        items: r.items.length,
        tracks: r.songs.length,
        videos: r.songs.filter((t) => t.video).length,
        notes: r.notes?.length,
        total: r.total,
        more: r.more
      }
      return r
    } catch (e) {
      results[key] = {
        error:
          e.cause?.code || (/^(HTTP \d+|restricted|schema( [\w-]+)?)$/.test(e.message) ? e.message : e.name)
      }
    }
  }
  for (const [site, id, label] of [
    ['NC', '1330348068', 'mlog'],
    ['NC', '1974443814', 'official'],
    ['QQ', '000yg6pd41Ysc5', 'official']
  ]) {
    const song = (await check(site, 'songVideosId', id, label))?.songs[0]
    if (song)
      await check(
        site,
        'related',
        'video.' + (song.remote.mlogId ? 'mlog_' + song.remote.mlogId : song.remote.id),
        label + 'Related'
      )
  }
  await check('NC', 'playlistSubscribersId', '2936255937')
  await check('NC', 'related', 'playlist.2936255937', 'similarPlaylists')
  await check('NC', 'suggest', '起风', 'suggestAlternate')
  await check('ME', 'artist', '阿杰', 'artistAlternate')
  await check('KW', 'playlist', '夜曲', 'playlistRetry')
  await check('KW', 'playlist', '轻音乐', 'playlistAlternate')
  const artists = await check('ME', 'singers')
  const organizations = artists?.items.filter((t) => t.id.startsWith('org_')) || []
  results['ME:singers'].groups = organizations.length
  if (organizations.length) {
    const id = organizations[0].id
    const info = await artistInfo('ME', id, timeout()).catch(() => null)
    results['ME:organization'] = { matches: info?.item.id === id, image: !!info?.item.image }
    for (const k of ['artistId', 'artistPartnersId', 'artistFansId']) await check('ME', k, id)
  }
  const radio = (await check('XM', 'hotRadio'))?.items[0]
  if (radio) await check('XM', 'radioDescId', radio.id)
  const author = (await check('BI', 'mvTop'))?.songs[0]?.remote?.credits?.[0]?.id
  if (author) await check('BI', 'userVideosId', String(author))
  console.log(results)
  writeFileSync(
    'docs/reports/history/160/related-pages-check-160.json',
    JSON.stringify(
      {
        checked: new Date().toISOString(),
        version: JSON.parse(readFileSync('package.json', 'utf8')).version,
        selection:
          'First page. NC songs 1330348068 and 1974443814, playlist 2936255937, QQ song 000yg6pd41Ysc5. First ME group, XM station, BI video uploader. Additional keyword cases 起风 and 阿杰 are separate from the directory baseline.',
        results
      },
      null,
      2
    ) + '\n'
  )
} finally {
  await dev.close()
}
