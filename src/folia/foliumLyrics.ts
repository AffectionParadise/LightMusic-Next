export { isSoftwarePlayback } from './pixiPausedFrames'

// 每个挂载实例只跟随自己已经提交的歌词。时钟、订阅和封面仍由原有挂载作用域维护。
export function createFoliumLyrics<T extends { lines: readonly unknown[] }>(initial: T) {
  let lines = initial.lines
  return {
    context: Object.freeze({ ...initial, readStageLines: () => lines }),
    commit(next: T) {
      lines = next.lines
    }
  }
}
