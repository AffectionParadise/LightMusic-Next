import { expect, it, vi } from 'vitest'
import { attachSpectrum, connectSpectrum } from '../../src/renderer/src/audio/spectrumBus'

it('isolates spectrum frames across audio graphs and closes each connection once', () => {
  const source = {
    context: {
      sampleRate: 48000,
      createAnalyser: () => ({
        frequencyBinCount: 2,
        getByteFrequencyData: (bins: Uint8Array) => bins.set([8, 9])
      })
    },
    connect: vi.fn(), disconnect: vi.fn()
  }
  const graph = source as unknown as AnalyserNode
  const removeFirst = attachSpectrum(graph, token => token === 1)
  const first = connectSpectrum(1)!
  expect(first.read()).toEqual(Uint8Array.of(8, 9))
  const removeSecond = attachSpectrum(graph, token => token === 2)
  const current = connectSpectrum(2)!
  const old = connectSpectrum(1)!
  try {
    removeFirst()
    expect(first.read()).toBeUndefined()
    expect(old.read()).toBeUndefined()
    expect(current.read()).toEqual(Uint8Array.of(8, 9))
    current.close()
    expect(current.read()).toBeUndefined()
  } finally {
    removeSecond()
    current.close()
    first.close()
    old.close()
  }
  expect(source.disconnect).toHaveBeenCalledTimes(3)
  expect(connectSpectrum(2)).toBeUndefined()
})
