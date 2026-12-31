import type { Line } from '../../shared/lyricLine'

export const kanaLanguage = (tag: string) => /^(?:ja|jpn)[-_](?:hira|kana|hrkt)(?:[-_]|$)/i.test(tag)
export const chineseLanguage = (tag: string) => /^(?:zh|zho|cmn)(?:[-_]|$)/i.test(tag)
export const languageKey = (tag: string) => tag.toLowerCase().replaceAll('_', '-')
export const romanLanguage = (tag: string) =>
  /^(?:ja|jpn|zh|zho|cmn|yue|ko|kor|ru|ar|th|hi|und)[-_]latn(?:[-_]|$)/i.test(tag)

const roles = {
  translation: ['trans', 'translation', 'translated', 't', 'tlyric', 'ts', '翻译', '译文', '翻譯', '譯文'],
  roman: [
    'roma',
    'roman',
    'romaji',
    'romanization',
    'romalrc',
    'rlyric',
    'transliteration',
    'pinyin',
    '罗马音',
    '羅馬音',
    '拼音',
    'ローマ字'
  ],
  kana: ['kana', 'furigana', 'hiragana', 'katakana', 'ruby', '假名', '仮名', 'ふりがな', '注音']
}
export type CompanionRole = keyof typeof roles
export const companionRoles = Object.keys(roles) as CompanionRole[]

export const languageTag =
  /^(?:[a-z]{2}|und|jpn|zho|cmn|yue|kor|eng)(?:[-_][a-z]{4})?(?:[-_][a-z]{2})?(?:[-_](?:hepburn|pinyin|alalc97))?$/i

// 先认明确的角色，再区分书写系统。仅凭 ja 或 zh 不能断定是音译；显式 trans.en 也不是读音。
export function roleTag(tag: string): [CompanionRole, number] | undefined {
  const normalized = languageKey(tag)
  const parts = normalized.split('.')
  if (parts.length > 2) return
  for (const key of companionRoles) {
    const order = roles[key].findIndex((role) => parts.includes(role))
    if (order === -1) continue
    // “曲名.Live.trans” 属于另一份录音。只接受角色与语言的明确组合。
    if (parts.length === 1 || parts.some((p) => p !== roles[key][order] && languageTag.test(p)))
      return [key, order]
  }
  if (!languageTag.test(normalized)) return
  if (kanaLanguage(normalized)) return ['kana', 20]
  if (romanLanguage(normalized)) return ['roman', 20]
}

// 整行和逐字数据由不同工具写入时，允许大小写和空白差异。正文不完整或时钟倒序时
// 保留可读的整行，不让短一截的高亮文本取代它。
export function fitVocalWords<T extends Line['words'][number]>(text: string, words?: T[]) {
  if (
    !words?.length ||
    words.some((w, i) => w.endTime < w.startTime || (i && w.startTime < words[i - 1].startTime))
  )
    return
  const spelling = words.map((w) => w.text).join('')
  if (spelling === text) return words
  const compact = (s: string) => s.replace(/\s/g, '')
  const a = compact(spelling),
    b = compact(text)
  if (!a || a.length !== b.length || a.toLowerCase() !== b.toLowerCase()) return
  let cursor = 0
  const result: T[] = []
  for (const word of words) {
    const start = cursor
    let count = compact(word.text).length
    if (!count) continue
    while (count && cursor < text.length) if (!/\s/.test(text[cursor++])) count--
    result.push({ ...word, text: text.slice(start, cursor) })
  }
  result.at(-1)!.text += text.slice(cursor)
  return result
}

// 仅在明确的副轨或转写属性里用文字子标签区分角色，不能按字符形状猜语种。
export function addLanguageText(voice: Line, language: string, text: string, translit = false) {
  const key = kanaLanguage(language) ? 'kana' : translit || romanLanguage(language) ? 'roman' : 'sub'
  addVocalTrack(voice, key, { text, time: voice.time, words: [] }, language)
}

// 播放默认使用首份译文，中文优先。保留其他语言给工程和切换轨道使用。
// 文本和逐字时钟必须来自同一条记录，避免语言切换后沿用另一种文字的字数与时钟。
export function addVocalTrack(voice: Line, key: 'sub' | 'roman' | 'kana', track: Line, language = '') {
  const role = key === 'sub' ? 'translation' : key === 'roman' ? 'romanization' : 'kana'
  const clocks = key === 'sub' ? 'subWords' : key === 'roman' ? 'romanWords' : 'kanaWords'
  const { text, words } = track
  if (!text.trim()) return
  const alternatives = (voice.alternateTexts ??= [])
  const lang = language.slice(0, 64) || undefined
  const existing = alternatives.find((t) =>
    t.role === role && t.text === text && languageKey(t.language ?? '') === languageKey(lang ?? ''))
  if (existing) {
    if (words.length && !existing.syllables?.length) existing.syllables = words
  } else if (alternatives.length < 64) {
    alternatives.push({ role, language: lang, text, ...(words.length && { syllables: words }) })
  }
  if (voice[key] === text) {
    if (words.length && !voice[clocks]?.length) voice[clocks] = words
  } else if (!voice[key] || (key === 'sub' && chineseLanguage(language))) {
    voice[key] = text
    if (words.length) voice[clocks] = words
    else delete voice[clocks]
  }
}
