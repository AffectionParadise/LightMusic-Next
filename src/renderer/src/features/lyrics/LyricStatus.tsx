import { useMemo } from 'react'
import { active, type State } from '../../../../shared/model'
import { withInterludes, type Line } from '../../../../core/lyrics'
import { applyLyricSegments } from '../../../../core/lyricSegmentation'
import { duetLines, lyricLoadState, timingMode } from '../../../../core/lyricReading'
import { useVocalFrame } from './useVocalFrame'

export function useReadingLines(s: State) {
  const id = active(s)?.id
  const segments = id ? s.prefs.lyricSegments?.[id] : undefined
  const duet = s.prefs.style === 'normal' && s.prefs.regularLook.duet
  return useMemo(() => {
    const lines = applyLyricSegments(s.lines, segments ?? [])
    return withInterludes(duet ? duetLines(lines) : lines)
  }, [s.lines, segments, duet])
}

export function emptyLyricsMessage(s: State, en: boolean) {
  const labels = {
    loading: ['正在加载歌词…', 'Loading lyrics…'],
    failed: ['部分来源取词失败', 'Could not load lyrics from some sources'],
    paused: ['部分歌词来源暂不可用', 'Some lyric sources are temporarily paused'],
    empty: ['暂无歌词', 'No lyrics available']
  }
  return labels[lyricLoadState(s)][en ? 1 : 0]
}

export function TimingLabel({ line, s, en }: { line: Line; s: State; en: boolean }) {
  const labels = {
    plain: ['未同步', 'Unsynced'],
    wait: ['等待演唱', 'Instrumental'],
    words: ['逐字时间', 'Word timing'],
    wordsOff: ['逐字时间 · 按行显示', 'Word timing · line display'],
    simulated: ['逐行时间 · 模拟逐字中', 'Line timing · simulated words'],
    line: ['逐行时间', 'Line timing']
  }
  return <div className="lyric-status">{labels[timingMode(line, s.prefs)][en ? 1 : 0]}</div>
}

// Mounted only with the menu. Scan annotations once per document, not per tick.
export function LyricStatus({ s, time, en }: { s: State; time: number; en: boolean }) {
  const lines = useReadingLines(s)
  const frame = useVocalFrame(lines, time + s.prefs.offset)
  const line = lines[Math.max(0, frame.anchor)]
  const availability = useMemo(() => {
    const voices = lines.flatMap((l) => [l, ...(l.backing ?? [])])
    return {
      translation: voices.some((l) => l.sub?.trim()),
      roman: voices.some((l) => l.roman?.trim()),
      kana: voices.some((l) => l.furigana?.length)
    }
  }, [lines])
  if (!line || s.loadingLyrics)
    return <div className="lyric-status">{emptyLyricsMessage(s, en)}</div>
  const p = s.prefs
  const missing = [
    p.translation && !availability.translation && (en ? 'translation' : '译文'),
    p.romaji && !availability.roman && !s.preparingReadings && (en ? 'romanization' : '罗马音'),
    p.furigana && !availability.kana && !s.preparingReadings && (en ? 'furigana' : '假名')
  ].filter(Boolean)
  return (
    <div className="lyric-availability">
      <TimingLabel line={line} s={s} en={en} />
      {s.preparingReadings && <div>{en ? 'Preparing readings…' : '正在生成读音…'}</div>}
      {!!missing.length && <div>{en ? 'Unavailable for this song · ' : '本曲暂无'}{missing.join(en ? ', ' : '、')}</div>}
    </div>
  )
}
