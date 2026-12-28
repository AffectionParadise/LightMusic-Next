import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { bundledMediaEnv, offlineRegistry } from '../../src/main/playback/mediaRuntime.ts'

const launch = promisify(execFile)
const root = resolve('resources')
const executable = join(root, 'gstreamer/bin/gst-launch-1.0.exe')

// 每个进程都从空目录启动。用静音采样验证解码结果，避免设备、扬声器和外部文件参与。
async function run(dir, cold) {
  const env = bundledMediaEnv(root, dir)
  const registry = join(dir, offlineRegistry)
  assert.equal(env.GST_REGISTRY, registry)
  assert.equal(env.GST_REGISTRY_1_0, registry)
  assert.ok(!env.GST_PLUGIN_LOADING_WHITELIST.split(',').includes('mediafoundation'))
  if (cold) await assert.rejects(stat(registry), { code: 'ENOENT' })
  const start = performance.now()
  const { stdout } = await launch(
    executable,
    [
      '-q',
      'audiotestsrc',
      'wave=silence',
      'num-buffers=8',
      'samplesperbuffer=1024',
      '!',
      'audio/x-raw,format=S16LE,channels=2,rate=48000',
      '!',
      'flacenc',
      '!',
      'flacparse',
      '!',
      'flacdec',
      '!',
      'fdsink',
      'fd=1'
    ],
    { env, cwd: dir, windowsHide: true, timeout: 10000, encoding: 'buffer' }
  )
  const ms = Math.round(performance.now() - start)
  assert.deepEqual(stdout, Buffer.alloc(8 * 1024 * 4))
  assert.ok((await stat(registry)).size > 0)
  return ms
}

test(
  '随附 GStreamer 同时启动 12 个独立的 FLAC 编解码管线',
  {
    skip: process.platform !== 'win32' && '仅 Windows 随附此运行时'
  },
  async (t) => {
    const dirs = []
    try {
      for (let i = 0; i < 12; i++) dirs.push(await mkdtemp(join(tmpdir(), 'lm-gst-cold-')))
      for (const cold of [true, false]) {
        // 等待全部进程退出再清理，保留每一路的原始超时及解码错误。
        const results = await Promise.allSettled(dirs.map((dir) => run(dir, cold)))
        const failures = results.filter((result) => result.status === 'rejected')
        if (failures.length)
          throw new AggregateError(
            failures.map((r) => r.reason),
            failures.length + ' 路失败'
          )
        const times = results.map((result) => result.value)
        t.diagnostic(
          (cold ? '冷启动' : '热启动') + ' ' + Math.min(...times) + '–' + Math.max(...times) + ' ms'
        )
      }
    } finally {
      await Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true, maxRetries: 3 })))
    }
  }
)
