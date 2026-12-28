import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { beforeAll, expect } from 'vitest'
import { mediaRuntime } from '../../src/main/playback/mediaRuntime'

// 先在干净目录发现内置插件，再计时 MOV 导出和解码。各测试仍独享注册表和真实解码器。
export function useMovieDecoder() {
  let registry: Buffer | undefined
  beforeAll(() => {
    if (process.platform !== 'win32') return
    const dir = mkdtempSync(join(tmpdir(), 'lm-movie-plugins-'))
    try {
      const { gstCommand, env } = mediaRuntime(resolve('resources'), dir)
      const path = join(dir, 'registry.bin')
      if (env.GST_REGISTRY !== path) return // 原生 ARM64 运行时自行管理注册表。
      const probe = spawnSync(gstCommand!, ['-q', 'fakesrc', 'num-buffers=1', '!', 'fakesink'], {
        env, cwd: dir, windowsHide: true, timeout: 10000
      })
      expect(probe.status, probe.error?.message ?? probe.stderr?.toString().slice(-200)).toBe(0)
      registry = readFileSync(path)
      expect(registry.length).toBeGreaterThan(0)
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
    }
  })
  return (dir: string) => {
    if (registry) writeFileSync(join(dir, 'registry.bin'), registry, { flag: 'wx' })
  }
}
