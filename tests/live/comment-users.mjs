import '../helpers/test-output.mjs'
import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'

// Stable resources from the comment comparison suite. Never log names,
// account IDs, avatar URLs or comment text.
const samples = {
  NC: 'new.song.468176711',
  KG: 'new.song.265053481~25B79D5F55FEE8C497036854AB739AA6',
  QQ: 'new.song.0016hfoy28wyTn',
  KW: 'new.song.1496071',
  MG: 'new.song.60054701947',
  XM: 'new.radio.291718',
  FS: 'new.song.yc_2392440',
  ME: 'new.song.13716314',
  HK: 'new.video.12238153933739930181',
  QS: 'new.song.7503756613871863809',
  BI: 'hot.video.117789796932523',
  HF: 'new.song.26795',
  GG: 'new.song.47571',
  DB: 'new.album.1401853',
  LZ: 'new.song.486'
}
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const { avatarHeaders } = await dev.ssrLoadModule('/src/shared/picture.ts')
const time = () => AbortSignal.timeout(11000)
function reason(e) {
  return e.cause?.code || (/^(HTTP \d+|schema|restricted|id|source)$/.test(e.message) ? e.message : e.name)
}
async function width(url) {
  const res = await fetch(url, { signal: time(), headers: avatarHeaders(url), redirect: 'error' })
  if (!res.ok) return 'HTTP ' + res.status
  if (Number(res.headers.get('content-length')) > 8388608) return 'oversized'
  const b = Buffer.from(await res.arrayBuffer())
  if (b.length < 24) return
  if (b.toString('ascii', 1, 4) === 'PNG') return b.readUInt32BE(16)
  if (b.toString('ascii', 0, 3) === 'GIF') return b.readUInt16LE(6)
  if (b.toString('ascii', 8, 12) === 'WEBP') {
    const fmt = b.toString('ascii', 12, 16)
    if (fmt === 'VP8X') return b.readUIntLE(24, 3) + 1
    if (fmt === 'VP8L') return (b.readUInt16LE(21) & 16383) + 1
    if (fmt === 'VP8 ' && b.length >= 30) return b.readUInt16LE(26) & 16383
  }
  if (b[0] === 255 && b[1] === 216)
    for (let i = 2; i + 9 < b.length && b[i] === 255;) {
      if ([192, 193, 194, 195].includes(b[i + 1])) return b.readUInt16BE(i + 7)
      i += b.readUInt16BE(i + 2) + 2
    }
}
try {
  const { comments } = await dev.ssrLoadModule('/src/services/catalogue/comments.ts')
  const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
  const { userInfo } = await dev.ssrLoadModule('/src/services/catalogue/userInfo.ts')
  const { commentAuthor, commentKinds } = await dev.ssrLoadModule('/src/shared/comments.ts')
  const { avatarCandidates } = await dev.ssrLoadModule('/src/shared/picture.ts')
  const queue = Object.keys(commentKinds)
  const results = Object.fromEntries(queue.map((s) => [s, {}]))
  async function run() {
    while (queue.length) {
      const s = queue.shift(),
        r = results[s]
      try {
        const page = await comments(s, samples[s], 1, time())
        const source = (r.provider = page.commentSource || s)
        const rows = page.threads || []
        r.comments = rows.length
        const authors = rows.map((t) => commentAuthor(source, t)).filter(Boolean)
        r.links = authors.length
        const a = authors.find((t) => t.avatar) || authors[0]
        if (a?.local) r.profile = 'comment only'
        else if (a) {
          const previous = { kind: 'user', source, id: a.id, name: a.name, by: '', image: a.avatar }
          try {
            const { item } = await userInfo(source, a.id, time(), previous)
            r.profile =
              item === previous
                ? 'comment card'
                : item.id === a.id && item.name === a.name
                  ? 'matched'
                  : 'check profile'
          } catch (e) {
            r.profile = reason(e)
          }
          try {
            const p = await discover('userId', a.id, 1, time(), source)
            r.items = p.items.length + p.songs.length
          } catch (e) {
            r.items = reason(e)
          }
        }
        const image = a?.avatar || rows.find((x) => x.avatar)?.avatar
        if (image) {
          const original = rows.find((x) => x.avatar === image)?.avatarOriginal
          r.widths = await Promise.all(avatarCandidates(image, original).map((u) => width(u).catch(reason)))
        }
      } catch (e) {
        r.error = reason(e)
      }
      console.log(s, JSON.stringify(r))
    }
  }
  await Promise.all([run(), run(), run()])
  writeFileSync(
    '.scratch/runs/reports/comment-users.json',
    JSON.stringify({ checked: new Date().toISOString(), results }, null, 2) + '\n'
  )
} finally {
  await dev.close()
}
