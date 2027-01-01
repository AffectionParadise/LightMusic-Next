import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempDisposableSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { startWithStage } from '../../scripts/debug-hot-stage.mjs'
import { waitForStage } from '../../src/main/playback/debugStage.ts'

// node --test 为本文件分配独立进程。仅在临时目录里模拟启动器和 Electron 的交接。
function isolated(run) {
  return async t => {
    using temp = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-stage-'))
    const root = process.cwd()
    const env = process.env
    try {
      process.env = { ...env, LIGHTMUSIC_DEBUG_OWNER: String(process.ppid), ELECTRON_RENDERER_URL: 'http://localhost' }
      process.chdir(temp.path)
      const dir = join(temp.path, 'out/folia')
      mkdirSync(dir, { recursive: true })
      await run({ t, dir, own: join(dir, '.building-' + process.pid), pending: join(dir, '.building-' + process.ppid) })
    } finally {
      process.chdir(root)
      process.env = env
    }
  }
}

test('热更新先启动主程序，动效编译成功后解除等待', isolated(async ({ own }) => {
  let started = false
  await startWithStage(async () => {
    assert.equal(process.env.LIGHTMUSIC_DEBUG_STAGE, 'hot')
    assert.ok(existsSync(own))
    started = true
    rmSync(own + '.defer')
  }, async () => {
    assert.ok(started && existsSync(own))
  })
  assert.equal(existsSync(own), false)
}))

test('重新调试只清理已退出进程的标记，保留并行任务和未知文件', isolated(async ({ t, dir, own }) => {
  const stale = join(dir, '.building-123456')
  const keep = ['.building-45678', '.building-98765.defer', '.building', '.building-123456.txt', '.building-0']
  writeFileSync(stale, '')
  writeFileSync(stale + '.defer', '')
  for (const file of keep) writeFileSync(join(dir, file), '')
  mkdirSync(join(dir, '.building-555'))
  const kill = t.mock.method(process, 'kill', (pid, signal) => {
    assert.equal(signal, 0)
    if (pid === 123456) throw Object.assign(Error(), { code: 'ESRCH' })
    if (pid === 98765) throw Object.assign(Error(), { code: 'EPERM' })
    return true
  })
  await startWithStage(async () => rmSync(own + '.defer'), async () => {})
  assert.equal(kill.mock.callCount(), 4)
  assert.equal(existsSync(stale), false)
  assert.equal(existsSync(stale + '.defer'), false)
  for (const file of [...keep, '.building-555']) assert.ok(existsSync(join(dir, file)))
}))

test('开发服务器启动失败时清理标记，不再编译', isolated(async ({ own }) => {
  let compiled = false
  await assert.rejects(startWithStage(async () => { throw Error('启动失败') }, async () => {
    compiled = true
  }), /启动失败/)
  assert.equal(compiled, false)
  assert.equal(existsSync(own), false)
}))

test('冷启动的舞台和文字 PV 同时等待发布，不读取旧入口', isolated(async ({ dir, pending }) => {
  process.env.LIGHTMUSIC_DEBUG_STAGE = 'hot'
  writeFileSync(join(dir, 'index.html'), 'old')
  writeFileSync(pending, '')
  writeFileSync(pending + '.defer', '')
  let opened = 0
  const pages = Promise.all([waitForStage(dir), waitForStage(dir)]).then(() => { opened++ })
  await delay(25)
  assert.equal(opened, 0)
  assert.equal(existsSync(pending + '.defer'), false)
  rmSync(pending)
  await pages
  assert.equal(opened, 1)
}))

test('编译失败不能回落到旧动效，后续启动不受残留标记影响', isolated(async ({ t, dir, own, pending }) => {
  t.mock.method(console, 'error', () => {})
  const before = process.listeners('exit')
  await startWithStage(async () => rmSync(own + '.defer'), async () => { throw Error('编译失败') })
  try {
    assert.ok(existsSync(own))
    await waitForStage(dir)
    writeFileSync(pending, 'failed')
    await assert.rejects(waitForStage(dir), /构建失败/)
    delete process.env.ELECTRON_RENDERER_URL
    await waitForStage(dir)
  } finally {
    for (const fn of process.listeners('exit')) {
      if (!before.includes(fn)) process.off('exit', fn)
    }
  }
}))

test('快照只等自己的发布标记，超时明确报告', isolated(async ({ t, dir, pending }) => {
  process.env.LIGHTMUSIC_DEBUG_STAGE = 'building'
  writeFileSync(pending, 'failed')
  await waitForStage(dir)
  writeFileSync(join(dir, '.building'), '')
  let clock = 0
  t.mock.method(Date, 'now', () => (clock += 120000))
  await assert.rejects(waitForStage(dir), /超时/)
}))
