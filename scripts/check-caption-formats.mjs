import { captionSdk, nugetSource } from './caption-tools.mjs'
import { execFileSync } from 'node:child_process'
import { statSync } from 'node:fs'
import { basename, join } from 'node:path'

const run = (bin, args) => execFileSync(bin, args, { stdio: 'inherit', windowsHide: true })

// Vitest runs global setup once, before workers can race to publish the same engine.
/** @param {import('vitest/node').TestProject} project */
export default function setup(project) {
  const files = new Set(project.vitest.state.getPaths().map((file) => basename(file)))
  const corpus = files.has('caption-corpus.test.ts')
  if (!corpus && !files.has('media-tools.test.ts') && !files.has('embedded-ass.test.ts')) return

  const engine = join(
    '.scratch/build/media-engine',
    process.platform === 'win32' ? 'Captions.exe' : 'Captions'
  )
  const built = statSync(engine, { throwIfNoEntry: false })
  const inputs = [
    'scripts/captions/Program.cs',
    'scripts/captions/Captions.csproj',
    'scripts/build-captions.mjs'
  ]
  try {
    if (!built || inputs.some((file) => statSync(file).mtimeMs > built.mtimeMs)) {
      run(process.execPath, ['scripts/build-captions.mjs'])
    }
    if (!corpus) return
    const command = captionSdk()
    const args = [
      'build',
      'scripts/caption-fixtures/Fixtures.csproj',
      '-c',
      'Release',
      '--artifacts-path',
      '.scratch/build/formats'
    ]
    if (nugetSource) args.push('--source', nugetSource)
    run(command, args)
    run(command, ['.scratch/build/formats/bin/Fixtures/release/Fixtures.dll'])
  } catch (cause) {
    throw Error('Caption tests need .NET 10 SDK and NuGet packages. See docs/development.md.', { cause })
  }
}

if (import.meta.main) {
  run(process.execPath, [
    'node_modules/vitest/vitest.mjs',
    'run',
    '--config',
    'vitest.config.ts',
    'tests/unit/caption-corpus.test.ts'
  ])
  console.log(
    'Reports in .scratch/runs/format-corpus/report.json and .scratch/runs/format-corpus/assisted.json'
  )
}
