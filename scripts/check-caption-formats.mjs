import { captionSdk, nugetSource } from './caption-tools.mjs'
import { execFileSync } from 'node:child_process'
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
const run = (bin, args) => execFileSync(bin, args, { stdio: 'inherit', windowsHide: true })
run(command, args)
run(command, ['.scratch/build/formats/bin/Fixtures/release/Fixtures.dll'])
process.env.LIGHTMUSIC_CAPTION_CORPUS = '1'
run(process.execPath, [
  'node_modules/vitest/vitest.mjs',
  'run',
  '--config',
  'vitest.config.ts',
  'tests/unit/caption-corpus.test.ts'
])
console.log('Reports in .scratch/runs/format-corpus/report.json and .scratch/runs/format-corpus/assisted.json')
