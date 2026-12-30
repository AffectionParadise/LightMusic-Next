import { captionSdk, nugetSource } from './caption-tools.mjs'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, readdirSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { homedir } from 'node:os'

const os = { win32: 'win', darwin: 'osx', linux: 'linux' }[process.platform]
if (!os || !['x64', 'arm64'].includes(process.arch)) throw Error('Unsupported platform')
const rid = os + '-' + process.arch
const target = resolve('.scratch/build/media-engine')
const sdk = captionSdk()
const args = [
  'publish',
  'scripts/captions/Captions.csproj',
  '-c',
  'Release',
  '-r',
  rid,
  '--self-contained',
  'true',
  '-p:DisableTransitiveFrameworkReferenceDownloads=true',
  '--artifacts-path',
  resolve('.scratch/build/media'),
  '-o',
  target
]
if (nugetSource) args.push('--source', nugetSource)
execFileSync(sdk, args, { stdio: 'inherit', windowsHide: true })
const exe = join(target, os === 'win' ? 'Captions.exe' : 'Captions')
const sample = resolve('.scratch/build/verify-caption.srt')
writeFileSync(sample, '1\n00:00:01,000 --> 00:00:02,400\nTest\n\n2\n00:00:03,000 --> 00:00:04,000\nOK\n')
const tracks = JSON.parse(
  execFileSync(exe, [sample, '25'], { encoding: 'utf8', timeout: 30000, windowsHide: true })
)
if (tracks[0]?.cues[0]?.end !== 2.4) throw Error('Caption engine smoke test failed')
// 隔离构建可单独指定命令行主目录。复制原生库和许可时沿用还原所用的包目录。
const packages = process.env.NUGET_PACKAGES || join(process.env.DOTNET_CLI_HOME || homedir(), '.nuget', 'packages')
// 增量发布后也要显式放入原生位图渲染器。
const suffix = { win: 'win32', osx: 'macos', linux: 'linux.nodependencies' }[os]
const library = { win: 'libSkiaSharp.dll', osx: 'libSkiaSharp.dylib', linux: 'libSkiaSharp.so' }[os]
const native = join(packages, 'skiasharp.nativeassets.' + suffix, '3.119.4')
copyFileSync(join(native, 'runtimes', os === 'osx' ? 'osx' : rid, 'native', library), join(target, library))
const licenses = join(target, 'licenses')
mkdirSync(licenses, { recursive: true })
const thirdParty = join(native, 'THIRD-PARTY-NOTICES.txt')
if (existsSync(thirdParty)) copyFileSync(thirdParty, join(licenses, 'SkiaSharp-THIRD-PARTY-NOTICES.txt'))
for (const [id, version] of Object.entries({
  libse: '5.4.0',
  skiasharp: '3.119.4',
  'utf.unknown': '2.8.0'
})) {
  const folder = join(packages, id, version)
  const file = ['LICENSE.txt', 'LICENSE', 'LICENSE.md', 'License.txt']
    .map((n) => join(folder, n))
    .find(existsSync)
  if (file) writeFileSync(join(licenses, id + '.txt'), readFileSync(file))
}
writeFileSync(
  join(licenses, 'utf.unknown.txt'),
  [
    'Utf.Unknown 2.8.0 (MPL-1.1)',
    'https://licenses.nuget.org/MPL-1.1',
    'https://github.com/CharsetDetector/UTF-unknown/tree/4654fbf0cdb47705e74a2c74bae20d486eb23fa8'
  ].join('\n')
)
const runtimes = join(packages, 'microsoft.netcore.app.runtime.' + rid)
const versions = readdirSync(runtimes)
  .filter((v) => v.startsWith('10.0.'))
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
const runtime = join(runtimes, versions.at(-1))
for (const file of ['LICENSE.TXT', 'THIRD-PARTY-NOTICES.TXT']) {
  writeFileSync(join(licenses, 'dotnet-' + file), readFileSync(join(runtime, file)))
}
console.log('Verified caption converter for', rid)
