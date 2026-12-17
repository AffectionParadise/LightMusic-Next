import '../helpers/test-output.mjs'
import { createServer } from 'vite'
import { writeFileSync, readFileSync } from 'node:fs'
import { sampleTracks } from '../helpers/stream-sample.mjs'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const time = () => AbortSignal.timeout(12000)
const reason = (e) =>
  e.cause?.code ||
  e.detail ||
  (/^(schema( (id|page|-?\d+))?|restricted|HTTP \d+)$/.test(e.message) ? e.message : e.name)
try {
  const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
  const { userInfo } = await dev.ssrLoadModule('/src/services/catalogue/userInfo.ts')
  const { profileTabs } = await dev.ssrLoadModule('/src/shared/profiles.ts')
  const { playbackRestricted } = await dev.ssrLoadModule('/src/shared/access.ts')
  const online = await dev.ssrLoadModule('/src/services/online.ts')
  const results = {}
  for (const source of ['NC', 'FS', 'ME', 'BI', 'QQ', 'DT', 'DB', 'XM', 'HK']) {
    const out = (results[source] = {})
    const get = (kind, term, page = 1) => discover(kind, term, page, time(), source)
    try {
      const users = (await get('user', source === 'FS' ? '音乐' : '周杰伦')).items
      out.entries = users.length
      const first = users[0]
      if (!first) continue
      try {
        const r = await userInfo(source, first.id, time(), first)
        out.profile = {
          sameId: first.id === r.item.id,
          nameMatch: first.name === r.item.name,
          art: !!r.item.image,
          description: !!r.description,
          searchCard: source === 'QQ'
        }
      } catch (e) {
        out.profile = reason(e)
      }
      out.tabs = {}
      for (const kind of profileTabs(source, 'userId')) {
        try {
          const r = await get(kind, first.id)
          const row = (out.tabs[kind] = { tiles: r.items.length, songs: r.songs.length, more: r.more })
          if (r.more && kind !== 'userFansId') {
            try {
              const next = await get(kind, first.id, 2)
              row.second = next.songs.length + next.items.length
              if (source === 'DT' && next.more) {
                const last = await get(kind, first.id, 3)
                row.third = last.items.length
                row.unique = new Set([...r.items, ...next.items, ...last.items].map((x) => x.id)).size
                row.total = r.total
              }
              row.repeatedFirstPage =
                !!row.second &&
                JSON.stringify([...r.songs, ...r.items].map((t) => t.id)) ===
                  JSON.stringify([...next.songs, ...next.items].map((t) => t.id))
            } catch (e) {
              row.second = reason(e)
            }
          }
          let items = r.songs
          if (kind === 'userId' && r.items[0]?.kind === 'playlist') {
            try {
              items = (await get('playlistId', r.items[0].id)).songs
            } catch (e) {
              row.playlist = reason(e)
            }
          }
          if (items.length && ['userId', 'userAllId', 'userHotId', 'userWeekId'].includes(kind)) {
            row.sample = {}
            await sampleTracks({
              items,
              source,
              time,
              reason,
              output: row.sample,
              online,
              playbackRestricted
            })
          }
        } catch (e) {
          out.tabs[kind] = reason(e)
        }
      }
    } catch (e) {
      out.error = reason(e)
    }
    console.log(source, out.entries, out.profile?.sameId, out.error || Object.keys(out.tabs || {}).length)
  }
  writeFileSync(
    '.scratch/runs/reports/user-check.json',
    JSON.stringify(
      {
        checked: new Date().toISOString(),
        version: JSON.parse(readFileSync('package.json', 'utf8')).version,
        javaResolvers: false,
        selection:
          'First public user search item for 周杰伦 (5sing 音乐). QQ reuses the search card. The profile and individual tabs are independent. Media probes read opening bytes only.',
        results
      },
      null,
      2
    ) + '\n'
  )
} finally {
  await dev.close()
}
