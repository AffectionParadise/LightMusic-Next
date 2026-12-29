import type { Line } from '../../shared/lyricLine'

export const kanaLanguage = (tag: string) => /^ja-(?:hira|kana|hrkt)(?:-|$)/i.test(tag)
export const romanLanguage = (tag: string) => /^(?:ja|zh|ko|ru|ar|th|hi|und)-latn(?:-|$)/i.test(tag)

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

export const languageTag = /^(?:[a-z]{2}|und)(?:-[a-z]{4})?(?:-[a-z]{2})?$/i

// 先认明确的角色，再区分书写系统。仅凭 ja 或 zh 不能断定是音译；显式 trans.en 也不是读音。
export function roleTag(tag: string): [CompanionRole, number] | undefined {
  const normalized = tag.toLowerCase().replaceAll('_', '-')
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

// 播放默认使用首份译文，中文优先。保留其他语言给工程和切换轨道使用。
// 文本和逐字时钟必须来自同一条记录，避免语言切换后沿用另一种文字的字数与时钟。
export function addVocalTrack(voice: Line, key: 'sub' | 'roman' | 'kana', track: Line, language = '') {
  const role = key === 'sub' ? 'translation' : key === 'roman' ? 'romanization' : 'kana'
  const clocks = key === 'sub' ? 'subWords' : key === 'roman' ? 'romanWords' : 'kanaWords'
  const { text, words } = track
  if (!text.trim()) return
  const alternatives = (voice.alternateTexts ??= [])
  const lang = language.slice(0, 64) || undefined
  const existing = alternatives.find((t) => t.role === role && t.text === text && t.language === lang)
  if (existing) {
    if (words.length && !existing.syllables?.length) existing.syllables = words
  } else if (alternatives.length < 64) {
    alternatives.push({ role, language: lang, text, ...(words.length && { syllables: words }) })
  }
  if (voice[key] === text) {
    if (words.length && !voice[clocks]?.length) voice[clocks] = words
  } else if (!voice[key] || (key === 'sub' && /^zh(?:-|$)/i.test(language))) {
    voice[key] = text
    if (words.length) voice[clocks] = words
    else delete voice[clocks]
  }
}
