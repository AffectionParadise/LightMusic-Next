import { load } from 'cheerio'
import type { Line } from '../../core/lyrics'
import { addLanguageText, kanaLanguage, romanLanguage } from './vocalTrack'

type Verse = { language: string; translit: string; lines: string[] }

export function songbook(raw: string) {
  const $ = load(raw, { xml: true })
  const song = $.root().children('song')
  const lyrics = song.children('lyrics')
  if (!lyrics.length) return
  const lang = song.attr('xml:lang')?.toLowerCase() || ''
  const order = (song.find('verseOrder').first().text() || song.children('presentation').text())
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  const verses = new Map<string, Map<string, Verse>>()
  let size = 0
  function put(name: string, language: string, translit: string, lines: string[], repeat = 1) {
    // 空的 lines 也是一个位置。单独丢弃会让同段剩余的翻译与原文行数不等。
    if (!lines.length) return
    const group = verses.get(name) ?? new Map<string, Verse>()
    const key = language + '/' + translit
    const verse = group.get(key) ?? { language, translit, lines: [] as string[] }
    if (group.size >= 64 && !group.has(key)) return
    if (
      !Number.isSafeInteger(repeat) ||
      repeat < 1 ||
      repeat > 50000 ||
      verse.lines.length + lines.length * repeat > 50000 ||
      (size += lines.reduce((n, l) => n + l.length + 1, 0) * repeat) > 4000000
    )
      throw Error('Oversized verse list')
    for (let i = 0; i < repeat; i++) for (const line of lines) verse.lines.push(line.trim())
    group.set(key, verse)
    verses.set(name, group)
  }
  for (const [i, el] of lyrics.children('verse').toArray().entries()) {
    const verse = $(el)
    const name = verse.attr('name')?.toLowerCase() ?? String(i)
    const language = (verse.attr('lang') || verse.attr('xml:lang') || lang).toLowerCase()
    const translit = verse.attr('translit')?.toLowerCase() || ''
    for (const line of verse.children('lines').toArray()) {
      const group = $(line)
      // 和弦可包住唱词。物理缩进不分行，仅保留显式换行与留空的位置。
      group.find('comment').remove()
      group.find('br').replaceWith('\u0000')
      const lines = group.text().replace(/\s+/g, ' ').split('\u0000')
      put(name, language, translit, lines, Number(group.attr('repeat') ?? 1))
    }
  }
  if (!lyrics.children().length) {
    let section = ''
    const lines: string[] = []
    for (const line of lyrics.text().split(/\r?\n/)) {
      const label = line.match(/^\s*\[([^\]]+)\]\s*$/)
      if (label) {
        put(section, '', '', lines)
        lines.length = 0
        section = label[1].toLowerCase()
      } else if (!/^\s*[.;]/.test(line) && line.trim()) lines.push(line.trim())
    }
    put(section, '', '', lines)
  }
  // 全空版本不参与主轨选择。只在展开反复段之前扫描一次。
  for (const [name, group] of verses) {
    for (const [key, verse] of group) if (!verse.lines.some(Boolean)) group.delete(key)
    if (!group.size) verses.delete(name)
  }
  const instruments = new Set(
    lyrics
      .children('instrument')
      .toArray()
      .map((n) => $(n).attr('name')?.toLowerCase())
  )
  const sequence = order.filter((name) => !instruments.has(name))
  const keys = sequence.length && sequence.every((name) => verses.has(name)) ? sequence : [...verses.keys()]
  const voices: Line[] = []
  let expanded = 0, positions = 0
  for (const name of keys) {
    const variants = [...verses.get(name)!.values()]
    const originals = variants.filter(
      (v) => !v.translit && !kanaLanguage(v.language) && !romanLanguage(v.language)
    )
    const lead = originals.find((v) => v.language === lang) ?? originals[0] ?? variants[0]
    if ((positions += lead.lines.length) > 50000) throw Error('Oversized verse order')
    // 缺少位置标志时只在当前段落内按等行数匹配，防止一段缺字导致后续反复段错位。
    const companions = variants.filter(
      (v) =>
        v !== lead && v.lines.length === lead.lines.length && (!v.translit || v.language === lead.language)
    )
    for (const [i, text] of lead.lines.entries()) {
      if (!text) continue
      const line: Line = { text, time: -1, words: [] }
      expanded += text.length
      for (const v of companions) {
        const value = v.lines[i]
        if (!value) continue
        expanded += value.length
        addLanguageText(line, v.translit || v.language, value, !!v.translit)
      }
      if (expanded > 4000000) throw Error('Oversized verse order')
      voices.push(line)
    }
  }
  if (!voices.length) return
  const track = (key: 'sub' | 'roman' | 'kana') =>
    voices.some((v) => v[key]) ? voices.map((v) => v[key] || '').join('\n') : undefined
  return {
    lyric: voices.map((v) => v.text).join('\n'),
    voices,
    translation: track('sub'),
    roman: track('roman'),
    kana: track('kana')
  }
}
