type Timed = { startTime: number; endTime: number; text: string }
type Word = Timed & { syllables?: readonly Timed[] }
type Line = { startTime: number; endTime: number; fullText: string; words?: readonly Word[] }
type Snapshot = Readonly<{
  lines: readonly Line[]
  song: { title: string; artist?: string; album?: string | null } | null
  seed: string | null
}>
type GlassPlayback = Readonly<{ session: number; coverUrl?: string }>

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

// 只对已核实 init 可重置时间轴、歌曲信息和字形的舞台复用上下文。
// 切换歌词文件时不销毁仍在绘制的子帧，避免重新编译整套着色器。
const resetOnInit = new Set([
  'lizi-001-particles', 'lizi-002-starfield', 'lizi-010-embers', 'lizi-031-cube',
  'lizi-067-etch', 'lizi-083-frost', 'lizi-099-bioluma',
  // 这两个场景在歌曲标识变化时也会清零。
  'lizi-559-highway', 'lizi-563-arcade'
])
const replaceable = new Set([
  ...resetOnInit,
  'lizi-674-neon-alley', 'lizi-582-tunnel', 'lizi-614-portal',
  'lizi-542-thunderhead', 'lizi-552-rainpavilion', 'lizi-604-noir', 'lizi-621-overpass',
  'lizi-561-popart', 'lizi-628-paperflash', 'lizi-631-startrack'
])

export function createLiziSession<T extends Snapshot & { staticMode: boolean }>(
  id: string, initial: T, playback?: GlassPlayback
) {
  // 没有本机播放会话时沿用原挂载边界。只在 React 确认交接后恢复新会话的帧和补绘。
  const glass = id === 'lizi-581-spatial-glass' && !!playback
  if (initial.staticMode || (!glass && !replaceable.has(id))) return
  const { lines, song, seed, ...view } = initial
  // 舞台只需识别换曲，不把原始曲库标识传入内嵌文档。同曲换词或补全标签时沿用代号。
  let songSeed = seed
  let sequence = 0
  const snapshot = (lines: Snapshot['lines'], song: Snapshot['song']) =>
    Object.freeze({ lines, song, songKey: 'folia-' + sequence })
  let current = snapshot(lines, song)
  return {
    // 只保留不可变的歌曲快照。音频、订阅和播放时钟继续由当前挂载作用域接管。
    context: Object.freeze({
      ...view, liziResetsClock: resetOnInit.has(id), readLiziSong: () => current,
      ...(glass && {
        matchesLiziSession: (session?: number) => session === playback?.session,
        readLiziCover: () => playback?.coverUrl ?? ''
      })
    }),
    commit(next: T, incoming?: GlassPlayback) {
      if (glass && !incoming) return
      const switched = glass && playback?.session !== incoming?.session
      // 封面迟到时由共享桥单独换纹理，不为相同歌词再发 init 和重建字形。
      playback = incoming
      // 元数据和时长回填可能重新生成等价的歌词对象。只在提交新快照时检查传给场景的字段。
      const sameMetadata = current.song?.title === next.song?.title &&
        current.song?.artist === next.song?.artist && current.song?.album === next.song?.album
      if (!switched && songSeed === next.seed && sameMetadata && sameItems(current.lines, next.lines, sameLine)) return
      if (switched || songSeed !== next.seed || (!songSeed && !sameMetadata)) sequence++
      songSeed = next.seed
      current = snapshot(next.lines, next.song)
    }
  }
}
