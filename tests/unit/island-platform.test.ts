import { expect, it } from 'vitest'
import { islandWindowPolicy } from '../../src/core/islandPolicy'

it('keeps the island out of macOS full-screen spaces while preserving platform layers', () => {
  expect(islandWindowPolicy('win32')).toEqual({
    level: 'pop-up-menu',
    visibleOnAllWorkspaces: false,
    visibleOnFullScreen: true
  })
  expect(islandWindowPolicy('darwin')).toEqual({
    level: 'floating',
    visibleOnAllWorkspaces: false,
    visibleOnFullScreen: false
  })
  expect(islandWindowPolicy('linux')).toEqual({
    level: 'floating',
    visibleOnAllWorkspaces: false,
    visibleOnFullScreen: true
  })
})
