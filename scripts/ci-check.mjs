import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import update from '../resources/update.cjs'
import { releaseSummary } from './release-notes.mjs'

const { key } = update.target()
assert.equal(key, process.env.BUILD_TARGET)
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
assert.match(version, /^\d+\.\d+\.\d+$/)
releaseSummary(version)
async function run(command) {
  console.log('::group::' + command)
  const child = spawn(command, { shell: true, windowsHide: true })
  let tail = ''
  for (const stream of [child.stderr, child.stdout]) {
    stream.on('data', (chunk) => {
      process.stdout.write(chunk)
      tail = (tail + String(chunk)).slice(-6000)
    })
  }
  const status = await new Promise((ok, fail) => {
    child.on('error', fail)
    child.on('close', ok)
  })
  console.log('::endgroup::')
  if (status !== 0) {
    const reason = tail
      .replace(/\x1b\[[0-9;]*m/g, '')
      .replace(/https?:\/\/\S+/g, '[URL]')
      .replace(/\s+/g, ' ')
      .replaceAll('%', '%25')
      .slice(-2900)
    console.error('::error::' + key + ' ' + command + ' failed ' + reason)
    process.exit(1)
  }
}
await run('npm ci --no-audit --no-fund')
await run('npm run typecheck')
if (key === 'linux-x64') await run('npm run test:release-notes')
// Keep DSP and the other CPU-heavy suites from starving each other
// on the shared Intel macOS runner. Run the same suite with its usual deadlines.
await run(key === 'mac-x64' ? 'npm test -- --maxWorkers=2' : 'npm test')
if (key === 'win-x64') {
  await run('npm run lint')
  await run('npm run test:source-modules')
  await run('npm run test:updater')
  await run('pwsh -NoProfile -File tests/integration/clean-dist.ps1')
}
await run('npm run dist:' + key.split('-')[0])
// A hidden Linux window suspends UI clock and spectrum updates. Show it only
// inside the private Xvfb display so LX can verify the rendered 440 Hz signal.
const display = process.platform === 'linux' ? 'xvfb-run -a env LIGHTMUSIC_TEST_WINDOWS=visible ' : ''
await run(display + 'node tests/integration/platform.mjs')
if (key === 'win-x64') await run('node scripts/source.mjs') // Validate source packaging separately from binary assets.
