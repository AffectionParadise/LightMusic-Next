import { expect, it } from 'vitest'
import { nextFoliaStyle, supportsFolia } from '../../src/shared/folia'
import catalog from '../../src/shared/catalog.json'
import { defaults } from '../../src/shared/model'
import { restorePreferences, update } from '../../src/main/preferences/preferences'

it('keeps shuffle dormant for standard lyrics and reaches every other Folia style without a repeat', () => {
  expect(nextFoliaStyle('normal')).toBe('normal')
  for (const { id } of catalog.styles.slice(1)) {
    const choices = catalog.styles.map((s) => s.id).filter((x) => x !== id && x !== 'normal')
    expect(choices.map((_, i) => nextFoliaStyle(id, () => (i + 0.5) / choices.length))).toEqual(choices)
  }
})

it('reserves mixed text for reading and allows only audio visualizers without a timeline', () => {
  const line = { time: 0, text: '晚风', words: [] }
  expect(supportsFolia('sonnet', [line])).toBe(true)
  expect(supportsFolia('normal', [line])).toBe(false)
  expect(supportsFolia('sonnet', [])).toBe(false)
  expect(supportsFolia('mod:visualizer52hz:rings', [])).toBe(true)
  expect(supportsFolia('sonnet', [{ ...line, time: -1 }])).toBe(false)
  expect(supportsFolia('sonnet', [line, { ...line, before: ['间奏'] }])).toBe(false)
  expect(supportsFolia('sonnet', [{ ...line, after: ['尾声'] }])).toBe(false)
})

it('defaults both options off and rejects non-boolean preferences', () => {
  const prefs = structuredClone(defaults)
  restorePreferences(prefs, { style: 'tune' })
  expect([prefs.foliaRandom, prefs.foliaAutoHide]).toEqual([false, false])
  update(prefs, { foliaRandom: 'true', foliaAutoHide: 1 })
  expect([prefs.foliaRandom, prefs.foliaAutoHide]).toEqual([false, false])
  restorePreferences(prefs, { foliaRandom: true, foliaAutoHide: true })
  expect([prefs.foliaRandom, prefs.foliaAutoHide]).toEqual([true, true])
})
