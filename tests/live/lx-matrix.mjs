// Opt in with node tests/live/lx-matrix.mjs <path-to-lx-music-source> [--live].
// Files are passed to the production importer, never required or evaluated by this runner.
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
assert(process.argv[2])
const root = resolve(process.argv[2])
const dir = mkdtempSync(join(tmpdir(), 'lm-matrix-'))
const env = { ...process.env, LIGHTMUSIC_TEST_WINDOWS: 'hidden', LIGHTMUSIC_PROFILE: join(dir, 'profile') }
delete env.ELECTRON_RUN_AS_NODE
const output = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/next-ui')
mkdirSync(output, { recursive: true })
const rows = []
const save = () => writeFileSync(join(output, 'lx-matrix.json'), JSON.stringify(rows, null, 2))
const codes = { kw: 'KW', wy: 'NC', tx: 'QQ', mg: 'MG', kg: 'KG' }
const files = readdirSync(root, { recursive: true })
  .map(String)
  .filter((x) => /\.js$/i.test(x))
  .sort((a, b) => Number(b.endsWith('latest.js')) - Number(a.endsWith('latest.js')) || a.localeCompare(b))
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const read = () => w.evaluate(() => window.light.initial())
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const pick = (files) =>
    app.evaluate(({ dialog }, files) => {
      dialog.showOpenDialog = async () => ({ filePaths: files, canceled: false })
    }, files)
  const exportTo = (path) =>
    app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ filePath, canceled: false })
    }, path)
  await send({
    type: 'settings',
    patch: {
      autoSwitch: false,
      skipFailed: false,
      diskCache: false,
      preloadSeconds: 0,
      playQuality: 128000,
      preferLossless: false,
      mediaTimeout: 14
    }
  })
  const known = new Map()
  for (const f of files) {
    const path = join(root, f)
    const bytes = readFileSync(path)
    const sha = createHash('sha256').update(bytes).digest('hex')
    if (known.has(sha)) {
      known.get(sha).copies.push(f)
      continue
    }
    const row = { file: f.replaceAll('\\', '/'), sha, copies: [], play: {} }
    known.set(sha, row)
    rows.push(row)
    await pick([path])
    row.error = await send({ type: 'lxImport' })
    const state = await read()
    if (!row.error) {
      const entry = state.lxSources.find((x) => x.enabled)
      assert(entry)
      row.id = entry.id
      row.providers = entry.providers
      row.version = entry.version
      await send({ type: 'lxToggle' })
      assert.equal((await read()).lxSource.enabled, false)
      assert.equal(await send({ type: 'lxSelect', id: entry.id }), '')
      assert((await read()).lxSource.enabled)
      const out = join(dir, 'export.js')
      await exportTo(out)
      assert.equal(await send({ type: 'lxExport', id: entry.id }), '')
      assert(readFileSync(out).equals(bytes))
    }
    console.log(row.file, row.error || row.providers)
    save()
  }
  const good = rows.filter((x) => x.id)
  if (good.length) {
    const bundle = join(dir, 'backup.json')
    await exportTo(bundle)
    assert.equal(await send({ type: 'lxExport' }), '')
    assert.equal(JSON.parse(readFileSync(bundle, 'utf8')).scripts.length, good.length)
    await send({ type: 'lxToggle' })
    if (process.argv.includes('--live')) {
      const tracks = {}
      for (const [key, code] of Object.entries(codes)) {
        for (const term of ['茉莉花', '小星星', '春天在哪里']) {
          const songs = await w
            .evaluate(([q, c]) => window.light.search(q, c, 1), [term, code])
            .catch(() => [])
          const candidates = songs.filter(
            (t) => t.source === code && !t.video && !t.restricted && t.duration > 30 && !t.suggestion
          )
          const t = candidates.find((t) => !t.noDownload) || candidates[0]
          if (t) {
            tracks[key] = t.id
            console.log(code, 'sample', t.title, t.artist)
            break
          }
        }
        console.log(code, tracks[key] ? 'catalogue ready' : 'no eligible track')
      }
      for (const row of good) {
        if (!row.file.endsWith('/latest.js') && !process.argv.includes('--history')) continue
        await send({ type: 'lxSelect', id: row.id })
        for (const key of row.providers) {
          const id = tracks[key]
          if (!id) {
            row.play[key] = 'no track'
            continue
          }
          await send({ type: 'clear' })
          const before = await read()
          await send({ type: 'play', ids: [id] })
          let result = 'no LX evidence'
          for (let i = 0; i < 64; i++) {
            await w.waitForTimeout(250)
            const s = await read()
            if (s.session === before.session) continue
            const lx = s.lxPlayback
            if (lx && lx.name === before.lxSource.name) {
              if (!lx.used) {
                result = lx.httpStatus ? 'HTTP ' + lx.httpStatus : 'resolution failed'
                break
              }
              result = 'no audio proof'
              const proof = await w.evaluate(() => ({ ...document.querySelector('#audio-system').dataset }))
              if (
                s.playing &&
                !s.error &&
                !s.actualSource &&
                s.queue.find((e) => e.key === s.current)?.id === id &&
                Number(proof.session) === s.session &&
                Number(proof.clock) > 2 &&
                Number(proof.peak) > 0
              ) {
                result = 'decoded'
                break
              }
            }
            if (s.error && !s.playing && i > 4) break
          }
          row.play[key] = result
          console.log(row.file, key, result)
          save()
          await send({ type: 'clear' })
        }
      }
    }
    for (const { id } of good) assert.equal(await send({ type: 'lxDelete', id }), '')
    assert.equal((await read()).lxSources.length, 0)
    await pick([bundle])
    const issues = await send({ type: 'lxImport', activate: false })
    console.log('Restored', (await read()).lxSources.length, 'of', good.length, issues)
    const restored = await read()
    assert(!restored.lxSource?.enabled)
    for (const row of good) row.restored = restored.lxSources.some((x) => x.id === row.id)
    save()
  }
  console.log('Unique', rows.length, 'of', files.length, 'imported', good.length)
} finally {
  await app.close()
}
