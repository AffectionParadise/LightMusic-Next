import { parentPort, workerData } from 'node:worker_threads'
import { Converter } from 'opencc-js'
import { toRomaji } from 'wanakana'
import kuromoji from 'kuromoji'
import type { Line } from '../core/lyrics'
const { lines, script, romaji, traditionalLyric, dict } = workerData as {
  lines: Line[]
  script: string
  romaji: boolean
  traditionalLyric: boolean
  dict: string
}
const convert =
  traditionalLyric || script === 'tw'
    ? Converter({ from: 'cn', to: 'tw' })
    : script === 'cn'
      ? Converter({ from: 'tw', to: 'cn' })
      : (s: string) => s
const parts = lines.flatMap((l) => (l.backing ? [l, ...l.backing] : [l]))
const japanese = romaji && parts.some((l) => !l.roman && /[ぁ-ヿ]/.test(l.text))
const tokenizer = japanese
  ? await new Promise<kuromoji.Tokenizer<kuromoji.IpadicFeatures>>((resolve, reject) =>
      kuromoji.builder({ dicPath: dict }).build((err, t) => (err ? reject(err) : resolve(t)))
    )
  : undefined
for (const line of parts) {
  if (tokenizer && !line.roman && line.text.length < 4096 && /[ぁ-ヿ一-龥]/.test(line.text)) {
    const roman = tokenizer
      .tokenize(line.text)
      .map((token) => toRomaji(token.pronunciation || token.reading || token.surface_form).toLowerCase())
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (roman !== line.text) line.roman = roman
  }
  // Convert whole phrases so ambiguous characters keep the same form during highlighting.
  const original = line.text
  line.text = convert(original)
  const aligned =
    line.text.length === original.length && line.words.map((w) => w.text).join('') === original
  let offset = 0
  for (const w of line.words) {
    const end = offset + w.text.length
    w.text = aligned ? line.text.slice(offset, end) : convert(w.text)
    offset = end
  }
}
parentPort!.postMessage(lines)
