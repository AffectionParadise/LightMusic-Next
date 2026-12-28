import { expect, it } from 'vitest'
import { mkdtempDisposableSync, writeFileSync, truncateSync, openSync, closeSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { empty } from '../../src/shared/model'
import { ink, receiveInk, watchInk } from '../../src/folia/handwriting'
import { directStemPcm } from '../../src/main/playback/stemPcm'
import { readStrokes } from '../../src/main/playback/strokeFiles'
import { penPaths } from '../../src/core/handwriting'
import { mixBlock, overlap, rate, stemEligibility } from '../../src/core/stemMixer'
import { NativeStemCollector, stemWindow, windowSamples, stemSamples, contextSamples } from '../../src/core/foliaAnalysis'

it.each([11,12,480,481,1200,1201])('checks real PCM boundaries and the last seek at %i s', async seconds => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'light-mixer-long-'))
  try {
    const path = join(dir.path,'stereo.wav')
    const n = seconds * rate
    const wav = Buffer.alloc(44)
    wav.write('RIFF')
    wav.writeUInt32LE(n * 4 + 36,4)
    wav.write('WAVEfmt ',8)
    wav.writeUInt32LE(16,16)
    wav.writeUInt16LE(1,20)
    wav.writeUInt16LE(2,22)
    wav.writeUInt32LE(rate,24)
    wav.writeUInt32LE(rate*4,28)
    wav.writeUInt16LE(4,32)
    wav.writeUInt16LE(16,34)
    wav.write('data',36)
    wav.writeUInt32LE(n*4,40)
    writeFileSync(path,wav)
    truncateSync(path,44+n*4)
    const fd = openSync(path,'r+')
    try {
      writeSync(fd,Buffer.from([23,0,39,0]),0,4,44+(n-1)*4)
    } finally { closeSync(fd) }
    const {signal} = new AbortController()
    const pcm = await directStemPcm(path,signal,true)
    if (seconds < 12 || seconds > 1200) return expect(pcm).toBeUndefined()
    expect(pcm?.length).toBe(n*2)
    if (seconds <= 480) {
      expect(pcm).toBeInstanceOf(Int16Array)
      if (!(pcm instanceof Int16Array)) throw Error('未读取到连续音频')
      expect([...pcm.subarray(-2)]).toEqual([23, 39])
      return
    }
    if (!pcm || pcm instanceof Int16Array) throw Error('Expected bounded window reads')
    const head = await pcm.window(0,signal)
    expect(head.pcm.length).toBe(stemSamples*2)
    const last = await pcm.window(n-1,signal)
    expect(last.samples).toBe(1)
    expect([...last.pcm.slice(contextSamples*2,contextSamples*2+4)]).toEqual([23,39,23,39])
    await expect(pcm.window(n,signal)).rejects.toThrow()
    await expect(pcm.window(0,AbortSignal.abort())).rejects.toThrow()
    truncateSync(path,44)
    await expect(pcm.window(0,signal)).rejects.toThrow('PCM changed')
  } finally { dir.remove() }
})

it('accepts exactly one valid summary per native window, including a partial final frame', () => {
  const collector = new NativeStemCollector(windowSamples + 4411)
  const hit = { time: 0.02, kind: 'hat', strength: 0.45 }
  const first = { start: 0, summary: { drums: [], voice: Array(30).fill(0.1) } }
  const last = { start: windowSamples, summary: { drums: [hit], voice: [0.25, 0.4] } }
  expect(collector.append(last)).toBe(false)
  expect(collector.append(first)).toBe(true)
  expect(collector.append(first)).toBe(false)
  expect(collector.append({ ...last, summary: { drums: [], voice: [0.1] } })).toBe(false)
  expect(collector.append({ ...last, summary: { drums: [], voice: [NaN, 0] } })).toBe(false)
  expect(collector.append({ ...last, summary: { drums: [{ ...hit, time: 0.2 }], voice: [0, 1] } })).toBe(false)
  expect(collector.complete()).toBeUndefined()
  expect(collector.append(last)).toBe(true)
  expect(collector.append(last)).toBe(false)
  expect(collector.complete()).toEqual({
    beatTimes: [], drums: [{ ...hit, time: 3.02 }], vocals: { start: 0, levels: [...first.summary.voice, 0.25, 0.4] }
  })
})

it('reconstructs both original channels at unity, including the overlap and short tail', () => {
  const n = windowSamples + 795
  const pcm = Int16Array.from({ length: n * 2 }, (_, i) => (i * 71) % 60981 - 24000)
  const source = [1, 2, 3].map(i => ({
    left: new Float32Array(stemSamples).fill(i / 10),
    right: new Float32Array(stemSamples).fill(-i / 20)
  }))
  for (const index of [0, 1]) {
    const input = stemWindow(pcm, index * windowSamples)
    const block = mixBlock(index, input.pcm, input.samples, n, source)
    const start = index ? windowSamples - overlap : 0
    expect(block.offset).toBe(start / rate)
    expect(block.channels).toHaveLength(4)
    expect(block.channels[0][0].length).toBe(index ? 795 + overlap : windowSamples)
    for (const channel of [0, 1]) {
      let maxError = 0
      for (let i = 0; i < block.channels[0][0].length; i++) {
        const restored = block.channels.reduce((v, stereo) => v + stereo[channel][i], 0)
        maxError = Math.max(maxError, Math.abs(restored - pcm[(i + start) * 2 + channel] / 32768))
      }
      expect(maxError).toBeLessThan(1e-6)
    }
  }
  source[0].left[contextSamples] = Infinity
  expect(() => mixBlock(0, stemWindow(pcm, 0).pcm, windowSamples, n, source)).toThrow()
})

it('excludes remote, private and restricted audio, AutoMix, alternate outputs and time stretching', () => {
  const s = empty()
  s.mixFiles = [0, 0, 0, 0, 91838176]
  const track = { duration: 60 }
  expect(stemEligibility(s, track)).toBeUndefined()
  for (const duration of [12,480,481,1200]) expect(stemEligibility(s,{...track,duration})).toBeUndefined()
  for (const detail of [{ video: true }, { noDownload: true }, { restricted: true }, { duration: 11 }, { duration: 1201 }, { duration: NaN }]) {
    expect(stemEligibility(s, { ...track, ...detail })).toBe('local')
  }
  expect(stemEligibility({ ...s, privateSession: true }, track)).toBe('local')
  expect(stemEligibility({ ...s, mixFiles: [] }, track)).toBe('model')
  for (const prefs of [{ speed: 2 }, { output: 'exclusive' }, { transition: 'automix' }]) {
    expect(stemEligibility({ ...s, prefs: Object.assign({}, s.prefs, prefs) }, track)).toBe('route')
  }
})

it('rejects wrong file count, missing data and a forged model with the right size', async () => {
  const temp = mkdtempDisposableSync(join(tmpdir(), 'lm-strokes-'))
  try {
    const path = join(temp.path, 'own2-folia.bin')
    expect(await readStrokes([path])).toBeUndefined()
    writeFileSync(path, 'wrong')
    expect(await readStrokes([path, path])).toBeUndefined()
    writeFileSync(path, new Uint8Array(4009690))
    expect(await readStrokes([path, path])).toBeUndefined()
  } finally { temp.remove() }
})

it('copies PCM WAV channels across read boundaries and defers unsupported or corrupt files', async () => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'stem-wav-'))
  try {
    const file = join(dir.path, 'sample.wav')
    const signal = new AbortController().signal
    for (const channels of [1, 2]) {
      const n = rate * 12
      const wav = Buffer.alloc(54 + n * 2 * channels)
      wav.write('RIFF')
      wav.writeUInt32LE(wav.length - 8, 4)
      wav.write('WAVEJUNK', 8)
      wav.writeUInt32LE(1, 16)
      wav.write('fmt ', 22)
      wav.writeUInt32LE(16, 26)
      wav.writeUInt16LE(1, 30)
      wav.writeUInt16LE(channels, 32)
      wav.writeUInt32LE(rate, 34)
      wav.writeUInt32LE(rate * 2 * channels, 38)
      wav.writeUInt16LE(2 * channels, 42)
      wav.writeUInt16LE(16, 44)
      wav.write('data', 46)
      wav.writeUInt32LE(wav.length - 54, 50)
      wav.writeInt16LE(512, 54)
      wav.writeInt16LE(-5000, 54 + 131072)
      wav.writeInt16LE(-124, wav.length - 2)
      writeFileSync(file, wav)
      const result = await directStemPcm(file, signal)
      expect(result?.length).toBe(n * 2)
      expect(result?.[0]).toEqual(512)
      expect(result?.[1]).toEqual(channels === 1 ? 512 : 0)
      expect(result?.[131072 / channels]).toEqual(-5000)
      expect(result?.at(-1)).toEqual(-124)
      await expect(directStemPcm(file, AbortSignal.abort())).rejects.toThrow()
      wav.writeUInt32LE(48000, 34)
      writeFileSync(file, wav)
      expect(await directStemPcm(file, signal)).toBeUndefined()
      wav.writeUInt32LE(rate, 34)
      wav.writeUInt32LE(0xffffffff, 50)
      writeFileSync(file, wav)
      expect(await directStemPcm(file, signal)).toBeUndefined()
    }
  } finally { dir.remove() }
})

it('maps owned full6 trajectories to font coordinates and drops empty or nonfinite output', () => {
  const owner = new Int8Array(65536).fill(-1)
  const canon = { a: 256, bx: 0, by: 0 }
  const pen = Float32Array.of(-1, -1, 0, 1)
  expect(penPaths([pen], owner, canon)).toEqual([])
  owner[1] = 0
  expect(penPaths([pen], owner, canon)).toEqual([[[0, 0], [0.5, 1]]])
  pen[0] = NaN
  expect(penPaths([pen], owner, canon)).toEqual([])
})

it('keeps glyphs separate by font and weight, ignores stale ports and clears on unload', () => {
  const requests: string[] = []
  const port = { postMessage: ({ strokeChar }: { strokeChar: unknown }) => requests.push(JSON.stringify(strokeChar)) } as unknown as MessagePort
  let updates = 0
  const stop = watchInk(() => updates++)
  try {
    receiveInk(port, { strokeMode: true })
    expect(ink('十', 'serif', 600)).toBeUndefined()
    ink('十', 'serif', 600)
    ink('十', 'sans', 600)
    ink('十', 'serif', 400)
    expect(requests).toHaveLength(3)
    receiveInk({} as MessagePort, { strokes: [{ key: requests[0], paths: [] }] })
    expect(updates).toBe(1)
    receiveInk(port, { strokes: [{ key: requests[0], paths: [[[0, 0], [1, 1]]] }] })
    expect(ink('十', 'serif', 600)).toHaveLength(1)
    expect(ink('十', 'sans', 600)).toBeUndefined()
  } finally {
    receiveInk(port, { strokeMode: false })
    stop()
  }
  expect(ink('十', 'serif', 600)).toBeUndefined()
})
