import { type ReadingMode } from '../shared/lyricLine'
import type { Line } from './lyrics'

const kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u
const han = /\p{Script=Han}/u
const other = /(?![\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}\p{Script=Latin}ー々])\p{L}/u
const credits =
  /^(?:作詞|作词|作曲|编曲|編曲|演唱|歌手|翻译|翻譯|词|曲|制作|製作|混音|和声|監製|监制|出品|发行|版权所有|配唱|鸣谢|特別感謝)(?:[ ：:]|$)/u
// 双语歌曲中明确的中文特征也会阻止自动推断，避开愛、空、夢、我等中日共用字。
const chinese =
  /[你妳们們这這吗嗎呢吧啦啊啥哪咱她个还没让爱说听见风梦时过为对无]|\S的[人心夢愛你我天海夜光路话話]|\S了[嗎吗吧我你他]|(?:我們|我们|我的|他的|她的|你的|不會|無法忘記|沒有|我在|我想|今天|昨天|明天|一起去|天空中|因為|所以我|只要|如果|是我|就是|還是|曾經|這個|不是|怎麼|什麼|不想|再見了)/u
const split = /(?:[|｜\/／\t　]|\s{2,}|[（()）【】])+|(?<=[。！？!?；;])/u
// 文件中的假名可能按发音写出助词。只允许从原文到读音的对应，不改变原文字形。
export function matchesKana(spelling: string, reading: string) {
  if (spelling === reading) return true
  const fold = (value: string) =>
    value.normalize('NFKC').replace(/[ァ-ヶ]/gu, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
  const a = fold(spelling), b = fold(reading)
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i] || (a[i] === 'は' && b[i] === 'わ') ||
        (a[i] === 'を' && b[i] === 'お') || (a[i] === 'へ' && b[i] === 'え')) continue
    return false
  }
  return true
}

function pureHan(text: string) {
  return han.test(text) && !/[^\p{Script=Han}\p{P}\p{Z}\p{N}\p{S}々\s]/u.test(text)
}
export function japaneseLine(text: string, allowHan = false) {
  if (!text || text.length >= 4096) return false
  const line = text.normalize('NFKC').trim()
  if (credits.test(line) || other.test(line)) return false
  if (kana.test(line)) return true
  return allowHan && pureHan(line) && !chinese.test(line)
}

// 只统计不同的主歌词行，排除译文、罗马音、艺人标签及重复副歌。少量日语不改变中文判定，
// 已有注音也不排除原文。
export function inferJapanese(lines: Line[]) {
  let kanaLines = 0,
    chineseLines = 0,
    ambiguous = 0,
    letters = 0
  const seen = new Set<string>()
  for (const line of lines) {
    if (line.kind === 'instrumental' || line.text.length >= 4096) continue
    const text = line.text.normalize('NFKC').trim()
    if (!text || seen.has(text) || credits.test(text)) continue
    seen.add(text)
    if (japaneseLine(text)) {
      kanaLines++
      letters += text.match(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu)?.length || 0
    } else if (han.test(text)) {
      if (chinese.test(text)) chineseLines++
      else ambiguous++
    }
  }
  return (
    kanaLines > chineseLines &&
    kanaLines * 2 >= ambiguous &&
    ((kanaLines >= 2 && letters >= 2) ||
      (kanaLines === 1 && letters >= 4 && !chineseLines && ambiguous <= 1))
  )
}
export function needsReading(line: Line, allowHan = false): boolean {
  return (
    (!line.roman?.trim() && !line.kind && japaneseLine(line.text, allowHan)) ||
    !!line.backing?.some((l) => needsReading(l, allowHan))
  )
}
export function reading(text: string, convert: (fragment: string) => string, allowHan = false) {
  return text
    .split(split)
    .filter((part) => japaneseLine(part, allowHan))
    .map((part) => convert(part.trim()))
    .filter(Boolean)
    .join(' ')
    .trim()
}

// 仅按字面映射，语言识别后才查个人词典。歧义文本只接受针对该曲的精确整行覆盖。
export function parseReadings(input: unknown) {
  if (typeof input !== 'string' || input.length > 4096) return
  const map = new Map<string, string>()
  for (const line of input.split(/\r?\n/)) {
    if (!line.trim()) continue
    const match = line
      .trim()
      .match(/^([^=\r\n]{1,160})\s*=\s*([\p{Script=Latin}\p{M}0-9 '\u2019.,!?-]{1,320})$/u)
    if (!match || !match[1].trim() || !/\p{Script=Latin}/u.test(match[2])) return
    const key = match[1].trim().normalize('NFKC')
    if (!han.test(key) && !kana.test(key)) return
    map.set(key, match[2].trim())
  }
  return map
}
export function allowHanReadings(lines: Line[], mode: ReadingMode) {
  return mode === 'japanese' || (mode === 'auto' && inferJapanese(lines))
}

export { type ReadingMode, type SongReadings } from '../shared/lyricLine'
