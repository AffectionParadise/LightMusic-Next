// Run after the application build and before packaging/signing. No downloaded executables.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { mkdtempDisposableSync } from 'node:fs'

const platform = process.platform, arch = process.arch
const lib = { win32: 'folia_mnn.dll', darwin: 'libfolia_mnn.dylib', linux: 'libfolia_mnn.so' }[platform]
if (!lib || !['arm64', 'x64'].includes(arch)) throw Error('Unsupported MNN platform')
const dir = resolve('out/main/mnn')
const vendor = resolve('third-party/folia/inference')
if (!existsSync('out/main/foliaNative.js')) throw Error('Run npm run build first')
let version
try {
  version = execFileSync('cmake', ['--version'], { encoding: 'utf8', windowsHide: true }).match(/version (\d+)\.(\d+)/)
} catch {
  console.error('MNN requires CMake 3.24+ on PATH and a C++17 compiler (Windows: Visual Studio C++ and Windows SDK).')
  process.exit(1)
}
if (!version || Number(version[1]) * 100 + Number(version[2]) < 324) throw Error('CMake 3.24+ required')
if (platform === 'win32') {
  const caps = JSON.parse(execFileSync('cmake', ['-E', 'capabilities'], { encoding: 'utf8', windowsHide: true }))
  if (!caps.generators.some(g => g.name.startsWith('Visual Studio'))) throw Error('MSVC generator required')
}
console.log('Toolchain', platform, arch, version[0])
if (!process.argv.includes('--check')) {
  const staging = resolve('.scratch/build/folia-mnn')
  cpSync(join(vendor, 'native'), join(staging, 'native'), { recursive: true })
  mkdirSync(join(staging, 'build'), { recursive: true })
  const script = join(staging, 'build/buildMnnRuntime.mjs')
  copyFileSync(join(vendor, 'build/buildMnnRuntime.mjs'), script)
  const { prepareBundledMnn, MNN_COMMIT } = await import(pathToFileURL(script))
  const compiled = await prepareBundledMnn()
  const bytes = readFileSync(join(compiled, lib))
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  // Only stage a runtime which has actually passed the ABI and graph tests.
  const fixture = mkdtempDisposableSync(join(staging, 'smoke-'))
  try {
    const target = fixture.path
    for (const file of ['mnn.cjs', 'packedWeights.cjs']) copyFileSync(join(vendor, 'electron/analysis', file), join(target, file))
    writeFileSync(join(target, lib), bytes)
    writeFileSync(join(target, 'identity.json'), JSON.stringify({ sha256, platform, arch, MNN_COMMIT }))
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
    mkdirSync(dir, { recursive: true })
    for (const file of [lib, 'mnn.cjs', 'packedWeights.cjs', 'identity.json']) copyFileSync(join(target, file), join(dir, file))
    copyFileSync(join(staging, 'build/.mnn-src', MNN_COMMIT, 'LICENSE.txt'), join(dir, 'MNN-LICENSE.txt'))
  } finally { fixture.remove() }
}
