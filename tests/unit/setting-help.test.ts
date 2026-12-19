import { it, expect } from 'vitest'
import { defaults } from '../../src/shared/model'
import { explanations } from '../../src/renderer/src/features/settings/settingHelp'

it('describes only the remaining song markers in both interface languages', () => {
  for (const key of ['showSongSections', 'showChorus'] as const) {
    const [zh, en] = explanations[key]
    expect(zh).toMatch(/高潮.*开唱/)
    expect(en).toMatch(/highlights.*vocal entries/i)
    expect(zh + en).not.toMatch(/试听|preview|audition|trial/i)
  }
})

it('documents preferences, sound parameters and action help in both interface languages', () => {
  for (const key of Object.keys(defaults)) expect(explanations).toHaveProperty(key)
  for (const [key, copy] of Object.entries(explanations)) {
    expect(copy, key).toEqual([expect.stringMatching(/[一-龥]/), expect.stringMatching(/[A-Za-z]/)])
  }
})
