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
  script === 'tw'
    ? Converter({ from: 'cn', to: 'tw' })
    : script === 'cn'
      ? Converter({ from: 'tw', to: 'cn' })
      : (s: string) => s
const traditional = traditionalLyric ? Converter({ from: 'cn', to: 'tw' }) : undefined
const japanese = romaji && lines.some((l) => !l.roman && /[ぁ-ヿ]/.test(l.text))
const tokenizer = japanese
  ? await new Promise<kuromoji.Tokenizer<kuromoji.IpadicFeatures>>((resolve, reject) =>
      kuromoji.builder({ dicPath: dict }).build((err, t) => (err ? reject(err) : resolve(t)))
    )
  : undefined
for (const line of lines) {
  if (tokenizer && !line.roman && line.text.length < 4096 && /[ぁ-ヿ一-龥]/.test(line.text)) {
    const roman = tokenizer
      .tokenize(line.text)
      .map((token) => toRomaji(token.pronunciation || token.reading || token.surface_form).toLowerCase())
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (roman !== line.text) line.roman = roman
  }
  const subtitle = traditional?.(line.text)
  line.text = convert(line.text)
  if (subtitle && subtitle !== line.text) line.sub = subtitle
  else if (line.sub) line.sub = convert(line.sub)
  for (const w of line.words) w.text = convert(w.text)
}
parentPort!.postMessage(lines)
