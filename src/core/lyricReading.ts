import type { Prefs, State } from '../shared/model'
import type { Line } from './lyrics'
import { duetHold } from './motion'

export type LyricTrack = 'text' | 'roman' | 'sub'
export type ReadingLine = Line & { singer?: 'male' | 'female' | 'both' }
type Display = Pick<Prefs, 'translation' | 'romaji' | 'lyricHideOriginal' | 'lyricReadingFirst'>
const singerTag = /^\p{Script=Han}[:：]$/u

// 部分逐字文件给歌手提示单独计时，仅接受成对的普通标签，保留作者指定的声部。
function singerAt(lines: Line[], index: number): ReadingLine['singer'] {
  const tag = lines[index]
  const match = /^([男女合])[:：]$/u.exec(tag.text)
  if (!match || !tag.words.length || tag.words.length > 2 || tag.sub || tag.roman ||
    tag.kana || tag.before || tag.after || tag.furigana) return
  const next = lines[index + 1]
  if (!next?.words.length || next.time <= tag.time || lines[index - 1]?.time === tag.time ||
    lines[index + 2]?.time === next.time || singerTag.test(next.text)) return
  const end = Math.max(...tag.words.map(w => w.endTime))
  if (Math.round((end - next.time) * 1000) !== 0 || (tag.endTime ?? end) > next.time + 0.0005) return
  return match[1] === '男' ? 'male' : match[1] === '女' ? 'female' : 'both'
}

export function duetLines(lines: Line[]): ReadingLine[] {
  if (lines.some(l => l.agent || l.side || l.backing?.length)) return lines
  const roles = new Map<number, ReadingLine['singer']>()
  const solos = new Set<ReadingLine['singer']>()
  for (let i = 0; i < lines.length; i++) {
    if (!singerTag.test(lines[i].text)) continue
    const role = singerAt(lines, i)
    if (!role) return lines
    roles.set(i, role)
    if (role !== 'both') solos.add(role)
  }
  if (solos.size !== 2) return lines
  const first = solos.values().next().value
  const result: ReadingLine[] = []
  let singer: ReadingLine['singer']
  for (const [i, line] of lines.entries()) {
    const role = roles.get(i)
    if (role) {
      singer = role
      continue
    }
    if (!line.words.length) singer = undefined
    if (!singer) result.push(line)
    else result.push({ ...line, singer, side: singer === 'both' ? undefined : singer === first ? 'start' : 'end' })
  }
  return result
}

// 仅延迟视觉切换，两位歌手仍使用各自原始逐字时间。
export function duetDelay(lines: ReadingLine[], index: number, hold?: number, duration?: number) {
  const line = lines[index]
  const previous = lines[index - 1]
  if (!line?.singer || !line.side || !previous?.singer || !previous.side || line.side === previous.side)
    return 0
  const end = previous.words.at(-1)?.endTime
  if (end === undefined || Math.round(((previous.endTime ?? end) - line.time) * 1000) > 0) return 0
  const gap = Math.round((line.time - end) * 1000)
  if (gap < 0 || gap > 70) return 0
  const available = Math.round(((lines[index + 1]?.time ?? Infinity) - line.time) * 1000)
  return duetHold(previous.words.length, line.words.length, available, hold, duration)
}

export function lyricLoadState(s: Pick<State, 'loadingLyrics' | 'lyricLookup'>, now = Date.now()) {
  if (s.loadingLyrics) return 'loading'
  const results = Object.values(s.lyricLookup ?? {})
  if (results.includes('timeout') || results.includes('error')) return 'failed'
  if (results.some((result) => typeof result === 'object' && result.pausedUntil > now)) return 'paused'
  return 'empty'
}

// 逐声部独立判断，保留源提示供复制、编辑、桌面显示和原位置跳转。
export function lyricTracks(line: Line, prefs: Display): LyricTrack[] {
  if (line.kind === 'instrumental') return ['text']
  const tracks: LyricTrack[] = []
  if (prefs.romaji && line.roman?.trim()) tracks.push('roman')
  if (prefs.translation && line.sub?.trim()) tracks.push('sub')
  if (prefs.lyricHideOriginal && tracks.length) return tracks
  tracks.splice(prefs.lyricReadingFirst && tracks[0] === 'roman' ? 1 : 0, 0, 'text')
  return tracks
}

export function trackWords(line: Line, track: LyricTrack) {
  return track === 'text' ? line.words : track === 'roman' ? line.romanWords : line.subWords
}

export function timingMode(
  line: Line,
  prefs: Display & Pick<Prefs, 'wordByWord' | 'simulateLyrics'>
) {
  if (line.time < 0) return 'plain'
  if (line.kind === 'instrumental') return 'wait'
  const primary = lyricTracks(line, prefs)[0]
  if (trackWords(line, primary)?.length) return prefs.wordByWord ? 'words' : 'wordsOff'
  if (primary === 'text' && prefs.wordByWord && prefs.simulateLyrics && line.text.length <= 4096)
    return 'simulated'
  return 'line'
}

// 片头和片尾都可能把十几行署名压在数秒内。要求连续的短时间标记和多个制作角色，
// 允许标题和署名同时起始，排除演唱声部、长句、间奏和无时间轴的说明。
export function denseCreditCount(lines: Line[], edge: 'start' | 'end') {
  let roles = 0, labels = 0, count = 0, notes = 0
  for (let n = 0; n < lines.length; n++) {
    const i = edge === 'start' ? n : lines.length - n - 1
    const line = lines[i]
    if (line.time < 0 || line.kind || line.agent || line.backing?.length || singerTag.test(line.text)) break
    const until = line.endTime ?? line.words.at(-1)?.endTime ?? lines[i + 1]?.time
    const adjacent = edge === 'start' ? lines[i - 1] : lines[i + 1]
    const gap = adjacent ? Math.abs(line.time - adjacent.time) : 0
    if (i && line.time < lines[i - 1].time) break
    // 尾部署名常以“歌手 - 歌名”开头，末条角色的结束时间可能一直写到文件末尾。
    if (edge === 'end' && roles >= 2 && labels >= 3 && gap <= 1 && /^.{1,60} [-—] .{1,60}$/u.test(line.text)) {
      count++
      notes++
      break
    }
    if (gap > 0.75) break
    const sharedStart = edge === 'start' && line.time === 0 && lines[i + 1]?.time === 0
    const lastCredit = edge === 'end' && n === 0
    if (!sharedStart && !lastCredit && (until == null || until <= line.time || until - line.time > 0.75)) break
    const label = /^([^:：]{1,18})[:：]\s*\S/u.exec(line.text.trim())
    if (!label) {
      if (edge === 'start' && !n) continue
      // 已确认署名后的短括注也要保持同样的排版，避免窄窗里突然多折一行。
      if (edge === 'start' && notes < 2 && roles >= 2 && labels >= 3 && gap <= 0.4 &&
          (until ?? Infinity) - line.time <= 0.4 && /^[（(『].+[）)』]$/u.test(line.text.trim())) {
        notes++
        count = n + 1
        continue
      }
      break
    }
    if (/^(?:作词|作詞|词|作曲|曲|编曲|編曲|混音|录音|和声|制作|监制|发行|出品|lyrics|composer|producer)/iu.test(label[1])) roles++
    labels++
    count = n + 1
  }
  return labels >= 3 && roles >= 2 && labels * 3 >= (count - notes) * 2 ? count : 0
}

export function denseCreditEnd(lines: Line[]) {
  return denseCreditCount(lines, 'start')
}

// 短歌手标签可能单独计时并紧邻演唱前。一次滚到乐句，保留各行时钟和跳转目标。
export function lyricScrollTarget(lines: Line[], anchor: number, tail: number) {
  const tag = lines[anchor]
  const phrase = lines[anchor + 1]
  if (
    anchor !== tail ||
    !tag?.words.length ||
    !phrase?.words.length ||
    tag.words.length > 2 ||
    !singerTag.test(tag.text) ||
    singerTag.test(phrase.text) ||
    tag.agent || phrase.agent || tag.backing?.length || phrase.backing?.length ||
    lines[anchor - 1]?.time === tag.time ||
    lines[anchor + 2]?.time === phrase.time
  ) return anchor
  // 比较源数据的整数毫秒，包括紧邻的词尾时间。
  const gapMs = Math.round((phrase.time - tag.time) * 1000)
  const end = Math.max(tag.endTime ?? tag.time, ...tag.words.map(w => w.endTime))
  return gapMs > 0 && gapMs <= 70 && Math.round((end - phrase.time) * 1000) <= 0 ? anchor + 1 : anchor
}

// 不可见的器乐占位不能让下一可读行变暗。
export function lyricDepths(lines: Line[], focus: Set<number>) {
  const depths = new Uint8Array(lines.length).fill(4)
  for (const start of focus) {
    depths[start] = 0
    for (const step of [-1, 1]) {
      let distance = 0
      for (let i = start + step; i >= 0 && i < lines.length && distance < 3; i += step) {
        if (focus.has(i)) break
        if (lines[i].kind !== 'instrumental') distance++
        depths[i] = Math.min(depths[i], Math.max(1, distance))
      }
    }
  }
  return depths
}

export type Band = { top: number; bottom: number }

export type VocalBands = { full: Band; text: Band; focus: Band }

// 多个声部的歌词与译文可能相距数屏。先压缩空白，再缩小到演唱轨，最后才取每个声部正在唱的行。
// 同时演唱时使用相同比例，保留原有的主次关系。所有计算都相对布局盒，不能反馈到下一轮测量。
export function vocalWindows(height: number, voices: VocalBands[], rise: number) {
  if (!voices.length || height <= 0) return
  const depth = (b: Band) => b.bottom - b.top
  const solo = voices.length === 1
  if (solo) {
    const { text, focus } = voices[0]
    // 单个超长声部只剩一行空间时，边缘不露出相邻行的残字，也不缩小用户选择的字号。
    if (depth(text) <= height || depth(focus) * 2 + rise <= height) return
    rise = Math.min(rise, Math.max(0, height - depth(focus)))
  }
  const start = Math.min(...voices.map(v => v.full.top))
  const end = Math.max(...voices.map(v => v.full.bottom))
  if (end - start + rise <= height) return
  const gap = solo ? 0 : Math.min(12, height * 0.08 / voices.length)
  const room = height - gap * (voices.length + 1)
  const total = (key: keyof VocalBands) => voices.reduce((n, v) => n + depth(v[key]) + rise, 0)
  const key = total('full') <= room ? 'full' : total('text') <= room ? 'text' : 'focus'
  const length = total(key)
  const scale = Math.min(1, room / Math.max(1, length))
  let y = (height - length * scale - gap * (voices.length - 1)) / 2
  return voices.map(v => {
    const b = v[key]
    const top = b.top - v.full.top - rise
    const bottom = v.full.bottom - b.bottom
    const shift = y - top * scale
    y += (depth(b) + rise) * scale + gap
    return { top, bottom, shift, scale, key }
  })
}

// 各声部按优先级排列。先保护同一时刻正在唱的字，再扩展到所在轨和包含译文的完整声部。
// 不把已放不下的声部重新带入计算，避免两组超长歌词在相邻帧之间争夺视口。
export function fitVocalBands(viewport: number, voices: VocalBands[], clearance = 0) {
  const { full, focus } = voices[0]
  // 独唱整句能放下时先让出动效留白。否则在临界高度会丢掉罗马音和翻译，滚动锚点也会退回第一行。
  if (voices.length === 1 && full.bottom - full.top <= viewport) return { ...full, complete: true }
  const height = Math.max(focus.bottom - focus.top, viewport - clearance)
  let { top, bottom } = focus
  const kept = []
  function include(item: Band) {
    const start = Math.min(top, item.top)
    const end = Math.max(bottom, item.bottom)
    if (end - start > height) return false
    top = start
    bottom = end
    return true
  }
  for (const voice of voices) if (include(voice.focus)) kept.push(voice)
  for (const voice of kept) include(voice.text)
  let complete = kept.length === voices.length
  for (const voice of kept) if (!include(voice.full)) complete = false
  return { top, bottom, complete }
}

// 优先保留正常渐隐边距，舞台较矮时先回收边距以保持演唱行可见。
export function lyricPosition(height: number, preferred: number, first: Band, last: Band, margin = 0.23) {
  const span = last.bottom - first.top
  const top = span <= height ? first.top : last.top
  const space = Math.max(0, (height - (last.bottom - top)) / 2)
  const inset = Math.min(height * margin, space)
  const lower = last.bottom - height + inset
  const upper = top - inset
  return {
    scroll: Math.max(0, Math.min(upper, Math.max(lower, preferred))),
    // 为字形上浮和亚像素舍入预留少量空间。
    fade: Math.max(0, Math.min(height * 0.21, inset - 8))
  }
}
