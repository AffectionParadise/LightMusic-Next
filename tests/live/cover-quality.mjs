// Optional public-network audit after npm run build. Pass source IDs to narrow the run.
// Exercise the renderer protocol, never logging remote URLs or song metadata.
import { _electron as electron } from 'playwright'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'

const core = 'song album playlist rank'
const feeds = {
  NC: core,
  QQ: core,
  KG: core,
  KW: core,
  MG: core,
  QS: core,
  QI: 'song album rank',
  XM: 'programSearch radio',
  ME: 'programSearch radio rank',
  BI: 'mv allPlaylists',
  DB: 'album radio',
  DT: 'album',
  HK: 'mv mvTop',
  FS: 'song playlist mvTop',
  FA: 'mvTop',
  LZ: 'newAlbum',
  YY: 'mv',
  GG: 'song',
  HF: 'song'
}
const selected = process.argv.slice(2)
const profile = mkdtempSync(join(tmpdir(), 'lm-cover-audit-'))
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {},
    lists: [],
    queue: [],
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      autoResume: false,
      hotSearch: false,
      suggest: false,
      output: 'browser',
      reduce: true
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
let tested = 0
const regressions = []
try {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  const page = await app.firstWindow()
  await page.waitForSelector('main')
  // A new search cancels the previous one. Keep provider work sequential.
  for (const [source, kinds] of Object.entries(feeds)) {
    if (selected.length && !selected.includes(source)) continue
    for (const kind of kinds.split(' ')) {
      const result = await page.evaluate(
        async ({ source, kind }) => {
          try {
            const q = source === 'ME' ? '山新' : source === 'XM' ? '三体' : '周杰伦'
            const data =
              kind === 'song'
                ? { songs: await window.light.search(q, source, 1), items: [] }
                : await window.light.discover(
                    kind,
                    ['newAlbum', 'mvTop', 'allPlaylists', 'rank'].includes(kind) ? '' : q,
                    1,
                    source
                  )
            const found = data.songs.find((row) => row.cover)
            const tile = data.items.find((row) => row.image)
            const src =
              found?.cover ||
              (tile
                ? 'light://art/tile-' + (source === 'NC' ? '' : source + '-') + tile.kind + '-' + tile.id
                : '')
            if (!src) return data.songs.length || data.items.length ? 'missing artwork' : 'empty'
            const size = async (suffix) => {
              const image = new Image()
              image.src = src + suffix
              try {
                await image.decode()
                return [image.naturalWidth, image.naturalHeight]
              } catch {
                return [0, 0]
              }
            }
            return await Promise.all(['', '?tile', '?large'].map(size))
          } catch (e) {
            return /restricted/.test(e.message) ? 'restricted' : 'unavailable'
          }
        },
        { source, kind }
      )
      if (typeof result === 'string') {
        console.log(source, kind, result)
        continue
      }
      const [row, card, full] = result.map(([w, h]) => Math.max(w, h))
      console.log(source, kind, result.map((x) => x.join('x')).join(' -> '))
      if (!row) continue
      tested++
      if (card < row || full < row) regressions.push(source + ' ' + kind)
    }
  }
  console.log('Decoded thumbnail comparisons', tested)
  assert.ok(tested > 0, 'No baseline artwork available')
  assert.deepEqual(regressions, [])
} finally {
  await app?.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
