// The upstream client normally starts its own analysis service. This sandbox
// only consumes the current host's explicitly loaded, session-scoped models.
import { fontStackOfKey, fontWeightOfKey } from '@/services/fontStrokes/fontStrokesKey'
import { isModelChar } from '@/services/fontStrokes/fontStrokesRaster'
import { strokeResult, watchInk } from './handwriting'

export { fontStrokesKeyOf, normalizeFontStrokesWeight } from '@/services/fontStrokes/fontStrokesKey'
export { isModelChar }
const consumers = new Set()
const listeners = new Set()

export function subscribeFontStrokes(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getFontStrokes(fontKey, ch) {
  const family = fontStackOfKey(fontKey)
  const weight = fontWeightOfKey(fontKey)
  return family && weight ? strokeResult(ch, family, weight)?.glyph : undefined
}

function pump({ family, weight, chars }) {
  let requested = 0
  for (const ch of chars) {
    if (strokeResult(ch, family, weight)) chars.delete(ch)
    else if (++requested >= 24) break
  }
}

export function registerFontStrokesConsumer({ fontKey, chars }) {
  const family = fontStackOfKey(fontKey)
  const weight = fontWeightOfKey(fontKey)
  if (!family || !weight) return () => {}
  const glyphs = new Set()
  for (const ch of chars) {
    if (isModelChar(ch)) glyphs.add(ch)
    if (glyphs.size === 512) break
  }
  const consumer = { fontKey, family, weight, chars: glyphs }
  consumers.add(consumer)
  pump(consumer)
  return () => consumers.delete(consumer)
}

watchInk(() => {
  const keys = new Set()
  for (const consumer of consumers) {
    pump(consumer)
    keys.add(consumer.fontKey)
  }
  for (const key of keys) for (const listener of listeners) listener(key)
})
