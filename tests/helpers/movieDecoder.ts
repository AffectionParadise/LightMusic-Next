import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { beforeAll, expect } from 'vitest'
import { mediaRuntime } from '../../src/main/playback/mediaRuntime'

// Discover the bundled plugins in a clean directory before timing MOV export
// and decoding. Each test still gets its own registry and real decoder.
export function useMovieDecoder() {
  let registry: Buffer | undefined
  beforeAll(() => {
    if (process.platform !== 'win32') return
    const dir = mkdtempSync(join(tmpdir(), 'lm-movie-plugins-'))
    try {
      const { gstCommand, env } = mediaRuntime(resolve('resources'), dir)
      const path = join(dir, 'registry.bin')
      if (env.GST_REGISTRY !== path) return // Native ARM64 runtime manages its own registry.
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
