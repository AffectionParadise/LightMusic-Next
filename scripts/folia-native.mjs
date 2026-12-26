// Run after the application build and before packaging/signing. No downloaded executables.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join, delimiter } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdtempDisposableSync } from 'node:fs'

if (process.argv.includes('--if-enabled') && process.env.LIGHTMUSIC_BUILD_MNN !== '1') process.exit(0)

const platform = process.platform, arch = process.arch
const lib = { win32: 'folia_mnn.dll', darwin: 'libfolia_mnn.dylib', linux: 'libfolia_mnn.so' }[platform]
if (!lib || !['arm64', 'x64'].includes(arch)) throw Error('Unsupported MNN platform')
const dir = resolve('out/main/mnn')
const vendor = resolve('third-party/folia/inference')
if (!existsSync('out/main/foliaNative.js')) throw Error('Run npm run build first')
// VS Build Tools ships a private CMake. Use it without changing the user's PATH.
if (platform === 'win32') {
  const finder = join(process.env['ProgramFiles(x86)'] || process.env.ProgramFiles, 'Microsoft Visual Studio/Installer/vswhere.exe')
  if (existsSync(finder)) {
    const vs = execFileSync(finder, ['-latest', '-products', '*', '-requires',
      'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath', '-utf8'],
    { encoding: 'utf8', windowsHide: true }).trim()
    if (!vs) throw Error('Install Visual Studio C++ Build Tools and Windows SDK')
    const bin = join(vs, 'Common7/IDE/CommonExtensions/Microsoft/CMake/CMake/bin')
    if (existsSync(join(bin, 'cmake.exe'))) process.env.PATH = bin + delimiter + process.env.PATH
  }
}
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
    // Windows holds a loaded DLL open until process exit. Keep the parent free to clean up,
    // including on graph errors or a native crash.
    execFileSync(process.execPath, [resolve('scripts/folia-native-smoke.mjs'), target],
      { stdio: 'inherit', windowsHide: true })
    mkdirSync(dir, { recursive: true })
    for (const file of [lib, 'mnn.cjs', 'packedWeights.cjs', 'identity.json']) copyFileSync(join(target, file), join(dir, file))
    copyFileSync(join(staging, 'build/.mnn-src', MNN_COMMIT, 'LICENSE.txt'), join(dir, 'MNN-LICENSE.txt'))
  } finally { fixture.remove() }
}
