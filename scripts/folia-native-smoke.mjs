// Child of folia-native.mjs. Never load the DLL into the process that removes its directory.
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const target = process.argv[2]
const api = createRequire(import.meta.url)(join(target, 'mnn.cjs'))
console.log('MNN ABI 2', api.isa())
const weights = process.env.LIGHTMUSIC_TEST_MIX_DIR
if (!weights) throw Error('Set LIGHTMUSIC_TEST_MIX_DIR to the verified model folder')
for (const [file, hash, method, dims, lengths] of [
  ['htdemucs-wgsl.bin', '27d5331a74a4e23b18172b3d59d0378e698fd79bc0d0fed3316da77e3a37d8d1', 'loadHtdemucs', [1, 2, 172032], [1376256]],
  ['beat_this-wgsl.bin', '6365ae5ba2e42922772da01fbfd0bde8dd20b7362a679018e78a5f251fe8a967', 'loadBeatThis', [1500, 128], [1500, 1500]]
]) {
  const raw = readFileSync(join(weights, file))
  if (createHash('sha256').update(raw).digest('hex') !== hash) throw Error('Wrong model: ' + file)
  const local = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-'))
  try {
    writeFileSync(join(local.path, file), raw)
    const model = api[method](join(local.path, file), { threads: 2, scratchDir: local.path })
    try {
      const data = new Float32Array(dims.reduce((a, b) => a * b))
      data[2048] = 0.25
      const results = await model.run([{ data, dims }])
      if (results.length !== lengths.length || !results.every((r, i) => r.data.length === lengths[i] &&
          r.data.every(Number.isFinite) && r.data.some(v => v !== 0))) throw Error('Graph check failed: ' + method)
      console.log('PASS', method)
    } finally { model.release() }
  } finally { local.remove() }
}
