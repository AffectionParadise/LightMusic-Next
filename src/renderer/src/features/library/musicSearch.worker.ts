import { pinyin } from 'pinyin-pro'
import { simplifyChinese } from '../../../../core/match'
import { cleanMusicText, matchesWords, musicTerms } from '../../../../core/localMusic'

// All expensive language conversion stays in this disposable worker.
let rows: string[] = [],
  aliases: string[] = [],
  request = 0
const labels = new Map<string, string>()
function alias(text: string) {
  if (!/[\u3400-\u9fff]/.test(text)) return cleanMusicText(text)
  const hit = labels.get(text)
  if (hit) return hit
  const simplified = simplifyChinese(text)
  const syllables = pinyin(simplified, { toneType: 'none', type: 'array' })
  const value = [simplified, syllables.join(''), syllables.map((s) => s[0]).join('')]
    .map(cleanMusicText)
    .join('\n')
  if (labels.size >= 32000) labels.clear()
  labels.set(text, value)
  return value
}
self.onmessage = async ({ data }: { data: { rows?: string[]; query: string; seq: number } }) => {
  const { query, seq } = data
  request = seq
  if (data.rows) {
    rows = data.rows
    aliases = []
  }
  if (!query) return
  const terms = musicTerms(simplifyChinese(query))
  const hits: number[] = []
  for (let i = 0; i < rows.length; i++) {
    if (i % 250 === 0 && i) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (request !== seq) return
    }
    const key = (aliases[i] ??= rows[i].split('\n').map(alias).join('\n'))
    if (matchesWords(key, terms)) hits.push(i)
  }
  self.postMessage({ seq, hits })
}
