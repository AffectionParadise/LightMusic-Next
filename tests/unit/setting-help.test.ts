import { it, expect } from 'vitest'
import { defaults } from '../../src/shared/model'
import { explanations } from '../../src/renderer/src/features/settings/settingHelp'

it('documents preferences, sound parameters and action help in both interface languages', () => {
  for (const key of Object.keys(defaults)) expect(explanations).toHaveProperty(key)
  for (const [key, copy] of Object.entries(explanations)) {
    expect(copy, key).toEqual([expect.stringMatching(/[一-龥]/), expect.stringMatching(/[A-Za-z]/)])
  }
})
