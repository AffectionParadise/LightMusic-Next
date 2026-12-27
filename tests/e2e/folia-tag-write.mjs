import { wav } from '../helpers/library-wave.mjs'
import assert from 'node:assert/strict'
import { Worker } from 'node:worker_threads'
import { parseFile } from 'music-metadata'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'lightmusic-verified-tags-'))
try {
  const file = wav(dir, 'sample', 330)
  const original = readFileSync(file)
  const { size: bytes, mtimeMs: modified } = statSync(file)
  const save = version => new Promise((ok, fail) => {
    const worker = new Worker(resolve('out/main/metadata.js'), {
      workerData: { files: [file], patch: { artist: 'Manual' }, expected: new Map([[file, version]]) }
    })
    let result
    worker.once('message', value => { result = value })
    worker.once('error', fail)
    worker.once('exit', code => code === 0 ? ok(result) : fail(Error('Metadata worker failed')))
  })
  for (const stale of [{ bytes: bytes + 1, modified }, { bytes, modified: modified - 1 }]) {
    assert.deepEqual(await save(stale), [])
    assert(readFileSync(file).equals(original))
    assert(!readdirSync(dir).some(name => name.endsWith('.bak')))
  }
  assert.deepEqual(await save({ bytes, modified }), [file])
  assert.equal((await parseFile(file)).common.artist, 'Manual')
  const backups = readdirSync(dir).filter(name => name.endsWith('.bak'))
  assert.equal(backups.length, 1)
  assert(readFileSync(join(dir, backups[0])).equals(original))
  console.log('PASS stale size and modification time rejected before backup, current WAV tag and backup verified')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
