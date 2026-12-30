type Timed = { startTime: number; endTime: number; text: string }
type Word = Timed & { syllables?: readonly Timed[] }
type Line = { startTime: number; endTime: number; fullText: string; words?: readonly Word[] }
type Snapshot = Readonly<{
  lines: readonly Line[]
  song: { title: string; artist?: string; album?: string | null } | null
  seed: string | null
}>

function sameItems<T>(a: readonly T[] | undefined, b: readonly T[] | undefined, same: (x: T, y: T) => boolean) {
  return a === b || !!(a && b && a.length === b.length && a.every((x, i) => same(x, b[i])))
}
function sameTime(a: Timed, b: Timed) {
  return a.text === b.text && a.startTime === b.startTime && a.endTime === b.endTime
}
function sameWord(a: Word, b: Word) {
  return sameTime(a, b) && sameItems(a.syllables, b.syllables, sameTime)
}
function sameLine(a: Line, b: Line) {
  return a.startTime === b.startTime && a.endTime === b.endTime && a.fullText === b.fullText &&
    sameItems(a.words, b.words, sameWord)
}

// 这三个内置舞台的 init 会重置歌词索引、歌曲信息和当前字形。其他模组仍按上游契约重新挂载。
const replaceable = new Set(['lizi-674-neon-alley', 'lizi-582-tunnel', 'lizi-614-portal'])

export function createLiziSession<T extends Snapshot & { staticMode: boolean }>(id: string, initial: T) {
  if (initial.staticMode || !replaceable.has(id)) return
  const { lines, song, seed, ...view } = initial
  let current: Snapshot = Object.freeze({ lines, song, seed })
  return {
    // 只保留不可变的歌曲快照。音频、订阅和播放时钟继续由当前挂载作用域接管。
    context: Object.freeze({ ...view, readLiziSong: () => current }),
    commit(next: T) {
      // 元数据和时长回填可能重新生成等价的歌词对象。只在提交新快照时检查传给场景的字段。
      if (current.seed === next.seed && current.song?.title === next.song?.title &&
          current.song?.artist === next.song?.artist && current.song?.album === next.song?.album &&
          sameItems(current.lines, next.lines, sameLine)) return
      current = Object.freeze({ lines: next.lines, song: next.song, seed: next.seed })
    }
  }
}
