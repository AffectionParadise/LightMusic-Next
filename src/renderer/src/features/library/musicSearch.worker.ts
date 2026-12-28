import { pinyin } from 'pinyin-pro'
import { simplifyChinese } from '../../../../core/match'
import { cleanMusicText, matchesWords, musicTerms } from '../../../../core/localMusic'

import { historyLookup, type HistoryDictionary } from '../../../../core/historySearch'

// 高开销语言转换均在此可释放工作线程中执行。
let history: ReturnType<typeof historyLookup> | undefined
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
// 按完整词组处理多音字，不同曲号、日期和双语后缀可复用相同汉语词组的读音。
function historyAlias(field: string, latin: boolean) {
  if (!/[\u3400-\u9fff]/.test(field)) return ''
  if (!latin) return cleanMusicText(simplifyChinese(field))
  if (/^[\u3400-\u9fff]+$/.test(field)) return alias(field)
  const numbered = /^([\u3400-\u9fff]+)\s*([0-9]+)$/.exec(field)
  if (numbered) {
    const [simple, full, initials] = alias(numbered[1]).split('\n')
    return simple + numbered[2] + '\n' + full + numbered[2] + '\n' + initials + numbered[2]
  }
  let simple = '',
    full = '',
    initials = ''
  for (const part of field.split(/([\u3400-\u9fff]+)/)) {
    if (!part) continue
    if (/^[\u3400-\u9fff]/.test(part)) {
      const [s, p, i] = alias(part).split('\n')
      simple += s
      full += p
      initials += i
    } else {
      const plain = part.split('\n').map(cleanMusicText).join('\n')
      simple += plain
      full += plain
      initials += plain
    }
  }
  return simple + '\n' + full + '\n' + initials
}

self.onmessage = async ({
  data
}: {
  data: { rows?: string[]; query: string; seq: number; dictionary?: HistoryDictionary }
}) => {
  const { query, seq } = data
  request = seq
  if (data.rows) {
    history = undefined
    rows = data.rows
    aliases = []
  }
  if (data.dictionary) history = historyLookup(data.dictionary, historyAlias)
  if (!query) return
  const simplified = simplifyChinese(query)
  const terms = musicTerms(simplified)
  const match = history?.match(simplified)
  const count = history?.count ?? rows.length
  const hits: number[] = []
  // 首次拼音转换远慢于缓存子串匹配。按耗时让出执行权，使新查询能及时中断，也避免热索引产生大量计时器。
  let lastYield = performance.now()
  for (let i = 0; i < count; i++) {
    if (i % 128 === 0 && performance.now() - lastYield >= 12) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (request !== seq) return
      lastYield = performance.now()
    }
    if (match ? match(i) : matchesWords((aliases[i] ??= rows[i].split('\n').map(alias).join('\n')), terms))
      hits.push(i)
  }
  self.postMessage({ seq, hits })
}
