// Opt-in full suite with the local reference files. A missing prerequisite
// must not turn a reference check into a successful run with skipped tests.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempDisposableSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { javaRoot } from '../../scripts/java-root.mjs'

const java = javaRoot()
const panels = process.env.LIGHTMUSIC_V4A_RES
const engine = process.platform === 'win32' ? 'Captions.exe' : 'Captions'
const inputs = [
  ['npm run build:captions', join('.scratch/build/media-engine', engine)],
  ['npm run test:caption-corpus', '.scratch/runs/format-corpus/index.json'],
  ['LIGHTMUSIC_JAVA_ROOT', join(java, 'src/main/java/net/doge/catalog/tag/TagModule.java')],
  ...['values/arrays.xml', 'xml/headset_preferences_l2.xml', 'xml/speaker_preferences_l2.xml'].map(
    (file) => ['LIGHTMUSIC_V4A_RES / ' + file, panels && join(panels, file)]
  )
]
const missing = inputs
  .filter(([, file]) => !file || !statSync(file, { throwIfNoEntry: false })?.isFile())
  .map(([label]) => label)
assert.deepEqual(missing, [], 'Missing local references: ' + missing.join(', '))
using folder = mkdtempDisposableSync(join(tmpdir(), 'lm-reference-results-'))
const report = join(folder.path, 'result.json')
const cli = join(dirname(createRequire(import.meta.url).resolve('vitest/package.json')), 'vitest.mjs')
execFileSync(
  process.execPath,
  [
    cli,
    'run',
    '--config',
    'vitest.config.ts',
    '--reporter=default',
    '--reporter=json',
    '--outputFile.json=' + report
  ],
  {
    stdio: 'inherit',
    windowsHide: true,
    env: { ...process.env, LIGHTMUSIC_CAPTION_CORPUS: '1', LIGHTMUSIC_JAVA_ROOT: java }
  }
)
const results = JSON.parse(readFileSync(report, 'utf8'))
assert.ok(results.success && results.numTotalTests > 0)
assert.equal(results.numPassedTests, results.numTotalTests, 'The reference run must execute every test')
console.log('All tests passed with local references:', results.numPassedTests)
