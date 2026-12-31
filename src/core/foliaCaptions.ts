import { matchesKana } from './japanese'
import { timeline, type Line, type Word } from './lyrics'
import type { FoliaDisplay } from '../shared/foliaPresentation'

type Track = 'current' | 'translation' | 'romanization' | 'kana' | 'next'
type Piece = Pick<Word, 'text' | 'startTime' | 'endTime'>
export type StageCaption = {
  track: Track
  text: string
  pieces?: Piece[]
  harmony?: boolean
  from: number
  to: number
}
type Choices = Pick<FoliaDisplay, 'content' | 'rows' | 'subtitles' | 'harmony' | 'upcoming'>
type Options = {
  translation: boolean; romanization: boolean; kana: boolean; timed: boolean
  decoration?: 'translation' | 'romanization' | 'miroSwap'
}

function matching(text: string, words?: Piece[]) {
  if (!words?.length || words.map(w => w.text).join('') !== text ||
    words.some(w => !Number.isFinite(w.startTime) || !Number.isFinite(w.endTime) || w.endTime < w.startTime)) return
  return words.map(({ text, startTime, endTime }) => ({ text, startTime, endTime }))
}

// 上标需还原为完整读音，保留词间的假名、标点与空格。没有时钟的片段保持常亮。
function reading(line: Line) {
  const pieces: Piece[] = []
  let text = '', cursor = 0
  function append(value: string, times?: Piece[]) {
    if (!value) return
    text += value
    const timed = matching(value, times)
    if (timed) pieces.push(...timed)
    else pieces.push({ text: value, startTime: -1, endTime: -1 })
  }
  for (const note of line.furigana ?? []) {
    if (note.start < cursor || note.end > line.text.length || note.start >= note.end) continue
    append(line.text.slice(cursor, note.start))
    append(note.reading, note.words)
    cursor = note.end
  }
  if (!cursor) return { text: line.kana, words: line.kanaWords }
  append(line.text.slice(cursor))
  // 整轨读音保留文件的助词发音、片假名和时间。仅给汉字注音的文件仍需补全送假名。
  const plain = (s: string) => s.replace(/[\p{P}\p{S}\s]/gu, '')
  if (line.kana && (line.kana === text || (
    line.kana !== line.furigana?.map(n => n.reading).join('') &&
    matchesKana(plain(text), plain(line.kana))
  ))) {
    const words = matching(line.kana, line.kanaWords)
    if (words || !pieces.some(p => p.startTime >= 0)) return { text: line.kana, words }
  }
  return { text, words: pieces }
}

// 专属开关只在自动布局下生效，手动指定的行序仍优先于动效默认值。
export function captionContent(display: Choices, mode: string, params?: Record<string, unknown>) {
  if (!params || display.rows !== 'auto' || display.content !== 'auto') return display.content
  if (mode === 'mod:visualizer-jump:jump-course') {
    const value = params.translationMode
    if (value === 'romanization' || value === 'translation' || value === 'off') return value
  }
  if ((mode === 'mod:letterpress:letterpress' || mode === 'mod:huayu:huayu') && params.showTranslation === false ||
      mode === 'mod:pixel-journey:pixel-journey' && params.translation === 0 ||
      mode.startsWith('mod:lyrics-motion-') && params.translation === false) return 'off'
  return display.content
}

// 场景文字（町景灯牌、环形文字和模组单独启用的绘制）仅取指定原始轨，禁止传入多行合并值。
export function stageDecoration(
  mode: string,
  profile?: { tuning?: Record<string, unknown>; params?: Record<string, unknown> }
): Options['decoration'] {
  if (mode === 'miro' && profile?.tuning?.swapTranslation === true) return 'miroSwap'
  const params = profile?.params
  if (mode === 'machi' || (mode === 'claddagh' && profile?.tuning?.showTranslation === true) ||
      (mode === 'mod:letterpress:letterpress' && params?.showTranslation === true)) return 'translation'
  if (mode === 'mod:visualizer-jump:jump-course') {
    if (params?.translationMode === 'romanization') return 'romanization'
    if (params?.translationMode === 'translation') return 'translation'
  }
}

// 米偌由上游 swapMiroLine 交换主词。共用字幕按同一条译文反向显示原词，
// 没有可读译文的行仍显示原文。不能把原词的逐字时间套在译文上。
function miroCaption(line: Line) {
  const alternate = line.alternateTexts?.find(track => track.role === 'translation' && track.text.trim())
  const text = line.sub?.trim() || alternate?.text.trim()
  if (!text || text === line.text.trim() || !/[\p{L}\p{N}]/u.test(text)) return line
  const words = line.subWords ?? line.alternateTexts?.find(track =>
    track.role === 'translation' && track.text.trim() === text && track.syllables?.length)?.syllables
  return { ...line, text, words: words ?? [], sub: line.text, subWords: line.words }
}

// 副轨按同一主唱索引独立传输，只有米偌互换时需把原始译文和字轴交给主画布。
export function stageTimeline(source: Line[], duration: number, display: Choices, options: Options) {
  const swap = options.decoration === 'miroSwap'
  const { lines } = timeline(source, duration, false, false, swap ? 'translation' : 'none')
  if (!display.subtitles || display.content === 'off') return { lines, captions: null }
  const manual = display.rows !== 'auto'
  const order: Track[] = manual ? display.rows.split('+') as Track[] :
    display.content !== 'auto' ? [display.content as Track] :
      [...(options.kana ? ['kana' as const] : []), ...(options.romanization ? ['romanization' as const] : []),
        ...(options.translation ? ['translation' as const] : [])]
  const mainLines = source.filter(l => l.time >= 0)
  const timed = swap ? mainLines.map(miroCaption) : mainLines
  let any = false
  const captions = timed.map((line, i) => {
    const rows: StageCaption[] = []
    const main = lines[i]
    if (line.kind) return rows
    let upcoming = i
    function add(voice: Line, from: number, to: number, harmony: boolean) {
      const before = rows.length
      function push(track: Track, text?: string, words?: Piece[]) {
        if (!text?.trim()) return
        rows.push({ track, text, from, to, harmony, pieces: options.timed ? matching(text, words) : undefined })
        any = true
      }
      function next() {
        while (timed[++upcoming]?.kind) { /* 跳过间奏标记。 */ }
        push('next', timed[upcoming]?.text)
      }
      for (const role of order) {
        if (role === 'current') push(role, voice.text, voice.words)
        if (role === 'next' && !harmony) next()
        if (role === 'translation') push(role, voice.sub, voice.subWords)
        if (role === 'romanization') {
          if (voice.roman) push(role, voice.roman,
            voice.romanWords ?? (voice.roman === voice.providedRoman ? voice.providedRomanWords : undefined))
          else push(role, voice.providedRoman, voice.providedRomanWords)
        }
        if (role === 'kana') {
          const kana = reading(voice)
          push(role, kana.text, kana.words)
        }
      }
      if (display.upcoming && !harmony && rows.length === before && !order.includes('next')) next()
    }
    add(line, main.startTime, main.endTime, false)
    const decoration = options.decoration
    if (decoration && decoration !== 'miroSwap') main[decoration] = rows.find(row => row.track === decoration)?.text
    if (display.harmony) line.backing?.forEach((v, n) => {
      const backing = main.backgroundVocals?.[n]
      if (backing) add(v, backing.startTime, backing.endTime, true)
    })
    return rows
  })
  return { lines, captions: any ? captions : null }
}
