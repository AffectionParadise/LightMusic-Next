import { javaRoot } from '../../scripts/java-root.mjs'
// Compare matching public resources, preserving only aggregate statistics on disk.
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
import { join, delimiter } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import assert from 'node:assert/strict'

const samples = {
  NC: {
    song: '468176711',
    program: '3733885729',
    album: '34708',
    playlist: '19723756',
    rank: '3778678',
    radio: '972022490',
    video: '4909'
  },
  KG: {
    song: '265053481~25B79D5F55FEE8C497036854AB739AA6',
    playlist: '3823475',
    album: '36516261'
  },
  QQ: {
    song: '0016hfoy28wyTn',
    playlist: '8075336924',
    album: '002eFUFm2XYZ7z',
    rank: '26',
    video: '001aIRIT1bNOoa'
  },
  KW: {
    song: '1496071',
    playlist: '3676640706',
    rank: '16',
    video: '156755380'
  },
  MG: {
    song: '60054701947'
  },
  XM: {
    song: '1026360152',
    radio: '291718'
  },
  FS: {
    song: 'yc_2392440',
    playlist: '80089993_6b203f893e69766bc718e50b',
    video: '50337'
  },
  ME: {
    song: '13716314',
    playlist: '8319348'
  },
  HK: {
    video: '12238153933739930181'
  },
  QS: {
    song: '7503756613871863809'
  },
  BI: {
    song: '2478206',
    video: '117789796932523'
  },
  HF: {
    song: '26795'
  },
  GG: {
    song: '54686'
  },
  DB: {
    album: '1401853',
    radio: '1292052',
    book: 'book_1084336',
    game: 'game_26817171'
  },
  LZ: {
    song: '486',
    album: '2025-kuala-lumpur-dvd-live',
    video: '2026-kuala-lumpur-live-14'
  }
}
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java'
const home = javaRoot()
const cp = ['classes', 'runtime-lib/*'].map((k) => join(home, 'target', k)).join(delimiter)
const wanted = process.argv.slice(2)
const report = {}
try {
  const { comments } = await dev.ssrLoadModule('/src/services/catalogue/comments.ts')
  const { richComment } = await dev.ssrLoadModule('/src/services/catalogue/richComment.ts')
  const { clean } = await dev.ssrLoadModule('/src/services/media/remote.ts')
  const { commentKinds, canSortComments } = await dev.ssrLoadModule('/src/shared/comments.ts')
  const routes = []
  for (const [source, kinds] of Object.entries(samples)) {
    for (const [label, id] of Object.entries(kinds)) {
      const kind = ['book', 'game'].includes(label) ? 'radio' : label
      for (const order of canSortComments(source, kind) ? ['new', 'hot'] : ['new']) {
        const key = [source, label, order].join('.')
        if (!wanted.length || wanted.some((k) => key === k || key.startsWith(k + '.')))
          routes.push([key, source, kind, order, id])
      }
    }
  }
  for (const [source, kinds] of Object.entries(commentKinds))
    for (const kind of kinds) assert.ok(samples[source]?.[kind], 'Missing sample ' + source + '.' + kind)
  assert.ok(routes.length)
  const child = spawn(
    java,
    ['-Djava.awt.headless=true', '-Dfile.encoding=UTF-8', '-cp', cp, 'tests/reference/CommentReference.java'],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'], timeout: 265000 }
  )
  const rows = new Map(),
    native = new Map()
  const complete = new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code) => (code === 0 ? resolve() : reject(Error('Java exited ' + code))))
  })
  createInterface({ input: child.stdout }).on('line', (s) => {
    if (s.startsWith('REFERENCE ')) {
      const r = JSON.parse(Buffer.from(s.slice(10), 'base64').toString('utf8'))
      rows.set(r.key, r)
    }
  })
  child.stdin.end(routes.map((r) => r.join(' ')).join('\n') + '\n')
  const queue = routes.slice()
  async function check() {
    while (queue.length) {
      const [key, source, kind, order, id] = queue.shift()
      let cursor = ''
      for (let p = 1; p <= 2; p++) {
        try {
          const r = await comments(
            source,
            order + '.' + kind + '.' + id + (cursor ? '.' + cursor : ''),
            p,
            AbortSignal.timeout(10000)
          )
          native.set(key + '.' + p, r)
          if (!r.more) break
          cursor = r.cursor
        } catch (e) {
          native.set(key + '.' + p, {
            error:
              e.cause?.code ||
              (/^HTTP \d+$|^(restricted|schema|id|source)$/.test(e.message) ? e.message : e.name)
          })
          break
        }
      }
    }
  }
  await Promise.all([complete, check(), check(), check()])
  const norm = (s) => (s || '').replace(/\s+/g, '')
  for (const [key] of routes) {
    assert.ok(rows.has(key + '.1'), 'Missing Java result ' + key)
    for (let p = 1; p <= 2; p++) {
      const k = key + '.' + p,
        j = rows.get(k),
        e = native.get(k)
      if (!j && !e) continue
      const refs = j?.entries || [],
        list = e?.threads || []
      const a = refs.filter((x) => !x[0]),
        b = refs.filter((x) => x[0])
      const stats = (report[k] = {
        java: !j ? 'end' : (j.error ?? a.length),
        electron: !e ? 'end' : (e.error ?? list.length),
        javaTotal: j?.total,
        electronTotal: e?.total,
        javaReplies: b.length,
        electronReplies: list.reduce((n, v) => n + v.replies.length, 0)
      })
      if (j && !j.error && e && !e.error) {
        const same = (x, t) =>
          t && norm(clean(x[1])) === norm(t.author) && norm(richComment(x[2] || '').text) === norm(t.text)
        stats.sameOrder = a.filter((x, i) => same(x, list[i])).length
        stats.sameContent = a.filter((x) => list.some((t) => same(x, t))).length
        stats.sameLikes = a.filter((x, i) => same(x, list[i]) && (x[3] ?? 0) === list[i].likes).length
        stats.sameMetadata = a.filter(
          (x, i) =>
            same(x, list[i]) &&
            norm(x[4]) === norm(list[i].location) &&
            (x[5] ?? -1) === (list[i].score ?? -1)
        ).length
        stats.extraLocations = a.filter((x, i) => !norm(x[4]) && norm(list[i]?.location)).length
        stats.sameScores = a.filter((x, i) => (x[5] ?? -1) === (list[i]?.score ?? -1)).length
        stats.userIdChecks = a.filter((x) => x[6]).length
        stats.sameUserId = a.filter((x, i) => x[6] && x[6] === list[i]?.userId).length
        stats.missingAvatars = a.filter((x, i) => x[7] && !list[i]?.avatar).length
        stats.missingTimes = a.filter((x, i) => x[8] && !list[i]?.timestamp && !list[i]?.timeLabel).length
        let i = -1,
          replyIndex = 0
        stats.sameReplies = refs.filter((x) => {
          if (!x[0]) {
            i++
            replyIndex = 0
            return false
          }
          return same(x, list[i]?.replies[replyIndex++])
        }).length
      }
      console.log(
        k,
        stats.java,
        stats.electron,
        stats.sameOrder ?? '-',
        stats.javaReplies,
        stats.electronReplies,
        stats.sameReplies ?? '-'
      )
    }
  }
  mkdirSync('.scratch/runs', { recursive: true })
  const file = '.scratch/runs/comments-' + (wanted.join('-') || 'all') + '.json'
  writeFileSync(file, JSON.stringify(report, null, 2) + '\n')
} finally {
  await dev.close()
}
