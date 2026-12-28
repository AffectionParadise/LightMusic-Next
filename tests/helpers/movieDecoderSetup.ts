import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import type { TestProject } from 'vitest/node'
import { mediaRuntime, offlineRegistry } from '../../src/main/playback/mediaRuntime'

// 在工作线程启动前探测一次，避免两套导出测试并发扫描相同的 GStreamer 插件目录。
export default function setup(project: TestProject) {
  const suites = new Set(['movie-audio.test.ts', 'stage-media.test.ts'])
  if (!project.vitest.state.getPaths().some(file => suites.has(basename(file)))) return
  if (process.platform !== 'win32') {
    project.provide('movieDecoderRegistry', '')
    return
  }
  const dir = mkdtempSync(join(tmpdir(), 'lm-movie-plugins-'))
  const cleanup = () => rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  try {
    const { gstCommand, env } = mediaRuntime(resolve('resources'), dir)
    const path = join(dir, offlineRegistry)
    if (env.GST_REGISTRY !== path) {
      // 系统安装的 ARM64 运行时自行管理插件清单。
      project.provide('movieDecoderRegistry', '')
    } else {
      const probe = spawnSync(gstCommand!, ['-q', 'fakesrc', 'num-buffers=1', '!', 'fakesink'], {
        env, cwd: dir, windowsHide: true, timeout: 10000
      })
      if (probe.error) throw probe.error
      assert.equal(probe.status, 0, probe.stderr?.toString().slice(-200))
      assert.ok(statSync(path).size > 0)
      project.provide('movieDecoderRegistry', path)
    }
    return cleanup
  } catch (error) {
    cleanup()
    throw error
  }
}
