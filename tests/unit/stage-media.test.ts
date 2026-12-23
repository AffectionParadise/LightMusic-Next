import { afterEach, describe, expect, it, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { BackgroundVideo } from '../../src/main/playback/backgroundVideo'
import { mediaRuntime } from '../../src/main/playback/mediaRuntime'
import { MovieExport } from '../../src/main/playback/movieExport'
import { StageProbe, probePcm } from '../../src/main/playback/stageProbe'
import { runMixTask } from '../../src/main/playback/mixTask'
import { analyzeMix } from '../../src/core/mixAnalysis'
import { AlphaMovie, validFormat } from '../../src/services/media/alphaMovie'
import { videoCue } from '../../src/shared/videoCue'
import { lyricBand } from '../../src/shared/lyricMovie'
import type { State } from '../../src/shared/model'
import { useMovieDecoder } from '../helpers/movieDecoder'

vi.mock('../../src/main/playback/mixTask', () => ({ runMixTask: vi.fn() }))

const directories: string[] = []
function temp() {
  const dir = mkdtempSync(join(tmpdir(), 'light-stage-'))
  directories.push(dir)
  return dir
}
afterEach(() => {
  for (const path of directories.splice(0)) rmSync(path, { recursive: true, force: true })
})

describe('Muted background', () => {
  it('follows seeks without jitter at a loop boundary, corrects smaller errors when paused', () => {
    expect(videoCue(41.99, 6, 0.01, true)).toBeUndefined()
    expect(videoCue(41.95, 6, 0.01, false)).toBeCloseTo(5.95)
    expect(videoCue(175.3, 6, 2, true)).toBeCloseTo(1.3)
    expect(videoCue(0, 6, 5, false)).toBe(0)
    expect(videoCue(5, Infinity, 1, true)).toBeUndefined()
  })

  it('restores only the chosen local video and revokes the opaque reference on replacement', async () => {
    const dir = temp(),
      path = join(dir, 'clip.webm')
    writeFileSync(path, 'fixture')
    const bg = new BackgroundVideo()
    await expect(bg.choose(dir, 'clip.webm')).rejects.toThrow()
    await expect(bg.choose(dir, join(dir, 'notes.txt'))).rejects.toThrow()
    const selected = (await bg.choose(dir, path))!
    expect(selected).toEqual({ name: 'clip.webm', id: expect.any(String) })
    expect(await bg.file(selected.id)).toBe(path)
    const restart = new BackgroundVideo()
    const restored = (await restart.restore(dir))!
    expect(restored.id).not.toBe(selected.id)
    expect(await restart.file(selected.id)).toBeUndefined()
    expect(await restart.file(restored.id)).toBe(path)
    writeFileSync(path, 'new fixture')
    expect(await restart.file(restored.id)).toBeUndefined()
    expect(await new BackgroundVideo().restore(dir)).toEqual({ name: '', id: '' })
    await restart.choose(dir)
    expect(await new BackgroundVideo().restore(dir)).toBeUndefined()
    expect(readFileSync(path, 'utf8')).toBe('new fixture')
  })
})

describe('Offline transparent lyric movie', () => {
  const prepareDecoder = useMovieDecoder()
  const format = { width: 1280, height: 720, fps: 24, frames: 3 }
  it('validates dimensions, frame bounds, session and cancellation before publishing', async () => {
    const dir = temp()
    const job = new MovieExport()
    const output = join(dir, 'preserve.mov')
    writeFileSync(output, 'original')
    const pick = vi.fn(async () => output)
    const token = randomUUID()
    const run = (request: object) => job.handle({ ...request, token }, 12, pick)
    const start = { type: 'start', format, session: 12 }
    expect(await run({ type: 'probe' })).toBe('ok')
    expect(validFormat({ ...format, fps: 25 })).toBe(false)
    expect(validFormat({ ...format, frames: 721 })).toBe(true)
    expect(validFormat({ ...format, frames: 24 * 21600 + 1 })).toBe(false)
    expect(validFormat({ ...format, width:1080,height:1920,frames:60*3600,fps:60 })).toBe(true)
    expect(validFormat({ ...format, width: 1920, height: 1080, frames: 900, fps: 30 })).toBe(true)
    expect(await run({ ...start, session: 11 })).toBe('error')
    expect(await run({ ...start, path: output })).toBe('error')
    expect(pick).not.toHaveBeenCalled()
    expect(await run(start)).toBe('ok')
    expect(await run({ type: 'append', index: 1, rgba: new Uint8Array() })).toBe('error')
    expect(await run(start)).toBe('ok')
    expect(await run({ type: 'finish' })).toBe('error')
    expect(await run(start)).toBe('ok')
    expect(await run({ type: 'cancel' })).toBe('cancel')
    expect(readdirSync(dir)).toEqual(['preserve.mov'])
    expect(readFileSync(output, 'utf8')).toBe('original')
  })
  it('stores one independently decodable ARGB sample for each 1/24 s tick', async () => {
    const dir = temp(),
      path = join(dir, 'test.mov')
    const movie = await AlphaMovie.create(path, format)
    const n = format.width * format.height * 4
    const samples: Buffer[] = []
    for (let i = 0; i < format.frames; i++) {
      const data = Buffer.alloc(n)
      // A glyph edge with literal pixels and a long opaque run near the end of a scanline.
      data.set([23, 163, 88, 50 + 65 * i, 46, 55, 255, 127], n - 1208)
      data.fill(255, n - 1200, n - 4)
      samples.push(data)
      await movie.append(i, i ? data.subarray(n - format.width * 4 * lyricBand(format.height)) : data)
    }
    await movie.finish()
    const file = readFileSync(path)
    expect(file.includes('rle ')).toBe(true)
    expect(file.readUInt32BE(file.indexOf('mdhd') + 16)).toBe(format.fps)
    expect(file.readUInt32BE(file.indexOf('stts') + 12)).toBe(format.frames)
    expect(file.readUInt32BE(file.indexOf('stts') + 16)).toBe(1)
    if (process.platform === 'win32') {
      prepareDecoder(dir)
      const { gstCommand, env } = mediaRuntime(resolve('resources'), dir)
      const result = spawnSync(
        gstCommand!,
        [
          '-q',
          'filesrc',
          'location=test.mov',
          '!',
          'qtdemux',
          '!',
          'avdec_qtrle',
          '!',
          'videoconvert',
          '!',
          'video/x-raw,format=RGBA',
          '!',
          'filesink',
          'location=frames.rgba'
        ],
        { env, cwd: dir, windowsHide: true, timeout: 10000, maxBuffer: n * 4 }
      )
      expect(result.status, result.stderr?.toString().slice(-200)).toBe(0)
      const decoded = readFileSync(join(dir, 'frames.rgba'))
      expect(decoded.length).toBe(n * samples.length)
      expect(decoded.equals(Buffer.concat(samples))).toBe(true)
    }
  })
})

it('runs a fixed analysis sample, suppresses absent models and aborts active work on stop', async () => {
  const token = randomUUID(),
    probe = new StageProbe()
  const pcm = probePcm()
  const sample = new Float32Array(pcm.length / 4)
  for (let i = 0; i < sample.length; i++) sample[i] = (pcm[4 * i] + pcm[4 * i + 1]) / 65536
  const actual = analyzeMix(sample, 22050)
  expect(actual.duration).toBe(12)
  expect(actual.intro.bpm).toBeCloseTo(120, 0)
  const run = vi.mocked(runMixTask)
  run
    .mockResolvedValueOnce(actual)
    .mockImplementationOnce(
      (_, signal) =>
        new Promise((_, reject) => signal.addEventListener('abort', () => reject(Error('cancelled'))))
    )
  const state = { prefs: { mixBeatModel: true }, mixFiles: [1, 0, 0, 0] } as State
  expect(await probe.begin(token, state, temp())).toBe(true)
  expect(run.mock.calls[0][0].models).toEqual([false, false, false])
  expect(probe.stop(randomUUID())).toBeUndefined()
  expect(probe.stop(token)).toEqual({ passes: 1, models: [], failed: false })
  expect(run.mock.calls[1][1].aborted).toBe(true)
})
