import { offlineRegistry } from '../../src/main/playback/mediaRuntime'
import { constants, copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { inject } from 'vitest'

declare module 'vitest' {
  export interface ProvidedContext {
    movieDecoderRegistry: string
  }
}

// 共享只读插件清单，每个导出任务仍在自己的临时目录使用真实解码器。
export function useMovieDecoder() {
  const registry = inject('movieDecoderRegistry')
  return (dir: string) => {
    if (registry) copyFileSync(registry, join(dir, offlineRegistry), constants.COPYFILE_EXCL)
  }
}
