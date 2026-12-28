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
// 共享的 Intel macOS 执行器上错开 DSP 与其他高负载测试，保持原用例及超时。
await run(key === 'mac-x64' ? 'npm test -- --maxWorkers=2' : 'npm test')
if (key === 'win-x64') {
  await run('npm run lint')
  await run('npm run test:source-modules')
  await run('npm run test:updater')
  await run('pwsh -NoProfile -File tests/integration/clean-dist.ps1')
}
await run('npm run dist:' + key.split('-')[0])
// Linux 隐藏窗口会暂停界面时钟和频谱更新，仅在私有 Xvfb 中显示，让 LX 验证渲染出的 440 Hz 信号。
const display = process.platform === 'linux' ? 'xvfb-run -a env LIGHTMUSIC_TEST_WINDOWS=visible ' : ''
await run(display + 'node tests/integration/platform.mjs')
if (key === 'win-x64') await run('node scripts/source.mjs') // 源码归档和二进制资源分别验证。
