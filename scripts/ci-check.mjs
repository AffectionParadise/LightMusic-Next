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
async function run(command, env = process.env) {
  console.log('::group::' + command)
  const child = spawn(command, { shell: true, windowsHide: true, env })
  let tail = ''
  let fatal = ''
  for (const stream of [child.stderr, child.stdout]) {
    stream.on('data', (chunk) => {
      process.stdout.write(chunk)
      const output = tail + String(chunk)
      // 原生调用栈可能挤掉 Node 首行错误，先截取原因，再保留末尾的进程退出信息。
      fatal ||= output.match(/FATAL ERROR:[^\r\n]{1,400}/i)?.[0] ?? ''
      tail = output.slice(-6000)
    })
  }
  const status = await new Promise((ok, fail) => {
    child.on('error', fail)
    child.on('close', ok)
  })
  console.log('::endgroup::')
  if (status !== 0) {
    const reason = (fatal ? fatal + ' ' + tail.slice(-1900) : tail)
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
// 共享的 x64 执行器上减少音频计算与临时文件读写的争用，保留全部用例和原时限。
const limitWorkers = key === 'mac-x64' || key === 'win-x64'
await run(limitWorkers ? 'npm test -- --maxWorkers=2' : 'npm test')
if (key === 'win-x64') {
  await run('npm run lint')
  await run('npm run test:source-modules')
  await run('npm run test:updater')
  await run('pwsh -NoProfile -File tests/integration/clean-dist.ps1')
}
// 与播放器、歌词副轨工作流保持相同的编译堆上限，后续安装包启动验收仍使用默认环境。
await run('npm run dist:' + key.split('-')[0], {
  ...process.env,
  NODE_OPTIONS: '--max-old-space-size=6144'
})
// Linux 隐藏窗口会暂停界面时钟和频谱更新，仅在私有 Xvfb 中显示，让 LX 验证渲染出的 440 Hz 信号。
const display = process.platform === 'linux' ? 'xvfb-run -a env LIGHTMUSIC_TEST_WINDOWS=visible ' : ''
await run(display + 'node tests/integration/platform.mjs')
if (key === 'win-x64') await run('node scripts/source.mjs') // 源码归档和二进制资源分别验证。
