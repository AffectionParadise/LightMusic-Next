import { it, expect } from 'vitest'
import { defaults } from '../src/shared/model'
import { explanations } from '../src/renderer/src/settingHelp'

it('documents each application preference and sound parameter in both interface languages', () => {
  for (const key of Object.keys(defaults) as (keyof typeof defaults)[]) {
    expect(explanations[key], key).toEqual([
      expect.stringMatching(/[一-龥]/),
      expect.stringMatching(/[A-Za-z]/)
    ])
  }
})
