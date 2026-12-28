import type { Line } from './lyrics'
import { lyricTextDigest } from './lyricSegmentation'

// 歌曲相同但歌词版本不同也可能有整段偏差。异步翻译、读音和手动分词不改变原时间轴。
const versions = new WeakMap<Line[], string>()
export function calibrationKey(id: string | undefined, lines: Line[]) {
  if (!id || !lines.length || lines[0].time < 0) return ''
  let version = versions.get(lines)
  if (!version) {
    const cues = lines.flatMap(line => [line, ...(line.backing ?? [])]).map(line =>
      [line.time, line.endTime, line.text, line.words.map(w => [w.startTime, w.endTime])])
    version = lyricTextDigest(JSON.stringify(cues))
    versions.set(lines, version)
  }
  return lyricTextDigest(id) + '-' + version
}
