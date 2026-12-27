import { expect, it } from 'vitest'
import { playbackRendererOptions } from '../../src/main/windows/displaySession'
import { empty } from '../../src/shared/model'

const runtime = { platform: 'win32', arch: 'x64', v8: '15.6.75.95-electron', disabled: false }
const defaults = { hasSwitch: () => false }

it('applies the memory policy only to the tested Windows playback renderer', () => {
  expect(playbackRendererOptions(empty(), defaults, runtime)).toEqual({
    additionalArguments: ['--js-flags=--memory-saver-mode --max-semi-space-size=2']
  })
  expect(playbackRendererOptions(undefined, defaults, runtime)).toEqual({})
  for (const change of [
    { platform: 'linux' }, { platform: 'darwin' }, { arch: 'arm64' },
    { v8: '15.60.0' }, { v8: '15.7.0' }, { disabled: true }
  ]) expect(playbackRendererOptions(empty(), defaults, { ...runtime, ...change })).toEqual({})
})

it('leaves explicit Chromium V8 switches untouched', () => {
  const command = { hasSwitch: (name: string) => name === 'js-flags' }
  expect(playbackRendererOptions(empty(), command, runtime)).toEqual({})
})

it('keeps the default heap policy at each paged catalog boundary', () => {
  const state = empty()
  const options = () => playbackRendererOptions(state, defaults, runtime)
  state.queue = Array.from({ length: 8191 }, (_, i) => ({ key: String(i), id: 'a' }))
  expect(options().additionalArguments).toHaveLength(1)
  state.queue.push({ key: 'last', id: 'a' })
  expect(options()).toEqual({})
  state.queue = []
  state.lists[0].ids = Array(4096).fill('a')
  state.lists[1].ids = Array(4095).fill('b')
  expect(options().additionalArguments).toHaveLength(1)
  state.lists[1].ids.push('b')
  expect(options()).toEqual({})
  state.lists = []
  for (let i = 0; i < 8192; i++) {
    state.tracks[i] = { id: String(i), title: 'v', artist: '', album: '', duration: 3, format: 'WAV' }
  }
  expect(options()).toEqual({})
  delete state.tracks[0]
  expect(options().additionalArguments).toHaveLength(1)
})
