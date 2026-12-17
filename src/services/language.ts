import { mergeReadings, furiganaFor, needsFurigana } from '../core/furigana'
import { needsReading, reading, japaneseLine, parseReadings } from '../core/japanese'
import { parentPort, workerData } from 'node:worker_threads'
import { Converter } from 'opencc-js'
import { spacedRomaji } from '../core/mora'
import kuromoji from 'kuromoji'
import type { Line } from '../core/lyrics'
const { lines, script, romaji, furigana, traditionalLyric, dict, allowHan, dictionary } = workerData as {
  lines: Line[]
  script: string
  romaji: boolean
  furigana: boolean
  traditionalLyric: boolean
  dict: string
  allowHan: boolean
  dictionary?: string
}
const convert =
  traditionalLyric || script === 'tw'
    ? Converter({ from: 'cn', to: 'tw' })
    : script === 'cn'
      ? Converter({ from: 'tw', to: 'cn' })
      : (s: string) => s
function* voices(lines: Line[]): Generator<Line> {
  for (const l of lines) {
    yield l
    if (l.backing) yield* voices(l.backing)
  }
}
const japanese = lines.some(
  (l) => (romaji && needsReading(l, allowHan)) || (furigana && needsFurigana(l, allowHan))
)
const user = parseReadings(dictionary)
const tokenizer = japanese
  ? await new Promise<kuromoji.Tokenizer<kuromoji.IpadicFeatures>>((resolve, reject) =>
      kuromoji.builder({ dicPath: dict }).build((err, t) => (err ? reject(err) : resolve(t)))
    )
  : undefined
for (const line of voices(lines)) {
  if (romaji && tokenizer && !line.kind && !line.roman?.trim() && japaneseLine(line.text, allowHan)) {
    const roman = reading(
      line.text,
      (fragment) => {
        const normalized = fragment.normalize('NFKC')
        const whole = user?.get(normalized)
        if (whole) return whole
        const tokens = tokenizer.tokenize(normalized)
        // Unknown Han must not appear as a bogus partial Latin pronunciation.
        const result = tokens
          .map(
            (token) =>
              user?.get(token.surface_form) ??
              spacedRomaji(token.pronunciation || token.reading || token.surface_form)
          )
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim()
        return /\p{Script=Han}/u.test(result) ? '' : result
      },
      allowHan
    )
    if (roman && roman !== line.text) line.roman = roman
  }
  // Convert whole phrases so ambiguous characters keep the same form during highlighting.
  const original = line.text
  line.text = convert(original)
  if (line.text.length !== original.length) line.furigana = undefined
  if (
    furigana &&
    tokenizer &&
    !line.kind &&
    line.text.length === original.length &&
    japaneseLine(original, allowHan)
  ) {
    const spans = furiganaFor(original, (part) => tokenizer.tokenize(part), allowHan)
    if (spans.length) line.furigana = mergeReadings(line.furigana, spans)
  }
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
