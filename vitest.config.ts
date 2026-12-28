import { availableParallelism } from 'node:os'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['**/LightMusic-Java/**'],
    globalSetup: ['scripts/check-caption-formats.mjs', 'tests/helpers/movieDecoderSetup.ts'],
    // Windows 各进程可启动原生解码器并与下载测试争用磁盘，限制并发以保持超时判断有效。
    maxWorkers: process.platform === 'win32' ? Math.min(4, availableParallelism()) : undefined
  }
})
