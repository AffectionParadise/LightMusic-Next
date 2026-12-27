import { availableParallelism } from 'node:os'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['**/LightMusic-Java/**'],
    globalSetup: ['scripts/check-caption-formats.mjs'],
    // On Windows each process can start native decoders and compete with
    // the download tests for disk access. Keep their deadlines meaningful.
    maxWorkers: process.platform === 'win32' ? Math.min(4, availableParallelism()) : undefined
  }
})
