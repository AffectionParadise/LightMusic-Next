import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

// 每个进程单独初始化插件清单，并在自己的临时目录执行完整断言。保留 Vitest 的单项时限。
if (process.platform !== 'win32') throw Error('此项并发回归需要 Windows 随附的 GStreamer')
const count = Number(process.argv[2] ?? Math.min(8, availableParallelism()))
assert.ok(Number.isInteger(count) && count >= 1 && count <= 32, '并发数应在 1 到 32 之间')
const run = promisify(execFile)
const title = 'verifies VP9, the output extension, exact audio length and cancellation'
async function verify() {
  try {
    const { stdout } = await run(
      process.execPath,
      [
        resolve('node_modules/vitest/vitest.mjs'),
        'run',
        '--config',
        'vitest.config.ts',
        '--no-cache',
        '--reporter=json',
        'tests/unit/movie-audio.test.ts',
        '-t',
        title
      ],
      { windowsHide: true }
    )
    const result = JSON.parse(stdout)
    const checks = result.testResults
      .flatMap((file) => file.assertionResults)
      .filter((item) => item.title === title)
    assert.equal(checks.length, 1)
    assert.equal(checks[0].status, 'passed')
    assert.ok(Number.isFinite(checks[0].duration))
    return Math.round(checks[0].duration)
  } catch (error) {
    const timeout = String(error.stdout).includes('Test timed out')
    throw Error(timeout ? 'VP9 用例超时' : 'VP9 用例或报告校验失败，请单独运行 movie-audio.test.ts 排查')
  }
}
const all = await Promise.allSettled(Array.from({ length: count }, verify))
const failures = all.filter((item) => item.status === 'rejected')
const times = all.filter((item) => item.status === 'fulfilled').map((item) => item.value)
console.log(
  'VP9',
  times.length + '/' + count,
  times.length ? Math.min(...times) + '–' + Math.max(...times) + ' ms' : ''
)
if (failures.length)
  throw new AggregateError(
    failures.map((item) => item.reason),
    'VP9 并发回归失败'
  )
