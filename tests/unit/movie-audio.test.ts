import { describe, it, expect, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { MovieExport } from '../../src/main/playback/movieExport'
import { movieTrack, usableAudio } from '../../src/main/playback/movieAudio'
import { mediaRuntime } from '../../src/main/playback/mediaRuntime'
import { rgbaFrame } from '../../src/services/media/alphaMovie'
import { movieTimeline } from '../../src/shared/lyricMovie'
import type { Local } from '../../src/shared/model'
import { useMovieDecoder } from '../helpers/movieDecoder'

const root = resolve('resources')
const format = { width: 720, height: 1280, fps: 30, frames: 30 }
function sample() {
  const b = Buffer.alloc(44 + 48000 * 4 * 2)
  b.write('RIFF')
  b.writeUInt32LE(b.length - 8, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(2, 22)
  b.writeUInt32LE(48000, 24)
  b.writeUInt32LE(48000 * 4, 28)
  b.writeUInt16LE(4, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(b.length - 44, 40)
  for (let n = 0; n < 96000; n++) {
    const v = n < 48000 ? 900 : Math.round(3000 * Math.sin(n / 10))
    b.writeInt16LE(v, 44 + 4 * n)
    b.writeInt16LE(-v, 46 + 4 * n)
  }
  return b
}
function setup() {
  const cache = mkdtempSync(join(tmpdir(), 'lm-movie-check-')),
    track = join(cache, '音频 sample #1.wav')
  const output = join(cache, 'result.mov')
  const ctx = {
    root,
    cache,
    track,
    current: () => true,
    choose: vi.fn(async (): Promise<string | undefined> => track)
  }
  const job = new MovieExport(),
    token = randomUUID()
  const pick = vi.fn(async () => output)
  const run = (params: object, session = 12) => job.handle({ token, ...params }, session, pick, ctx)
  return {
    ctx,
    run,
    output,
    track,
    cache,
    pick,
    job,
    clean: async () => {
      await job.cancel()
      rmSync(cache, { recursive: true, force: true, maxRetries: 3 })
    }
  }
}
const start = { type: 'start', audio: 'track', start: 1, session: 12, format }
describe('Alpha video with local PCM', () => {
  const prepareDecoder = useMovieDecoder()
  it('rejects unknown encoders and extra arguments before opening dialogs or starting processes', async () => {
    const job = new MovieExport()
    const pick = vi.fn()
    const token = randomUUID()
    for (const codec of ['vp9','prores ! filesink',null,42,{}])
      expect(await job.handle({...start,token,codec},12,pick)).toBe('error')
    expect(await job.handle({type:'probeProRes',token,output:'x'},12,pick)).toBe('error')
    expect(await job.handle({type:'probeProRes',token},12,pick)).toBe('unavailable')
    expect(await job.handle({...start,token,codec:'prores'},12,pick)).toBe('encoder')
    expect(pick).not.toHaveBeenCalled()
  })
  it('distinguishes a known recording from a caption-only timeline and preserves the offset sign', () => {
    const words = [{ text: '雪', startTime: 20, endTime: 21.75 }]
    const lines = [{ time: 20, words, text: '雪' }]
    expect(movieTimeline(180, lines, 0.5)).toEqual({ duration: 180, estimated: false })
    expect(movieTimeline(0, lines, 0.5)).toEqual({ duration: 23.25, estimated: true })
    expect(movieTimeline(NaN, [{ ...lines[0], endTime: 22 }], -0.5).duration).toBe(24.5)
    expect(movieTimeline(0, [{ ...lines[0], time: -1 }], 0).duration).toBe(0)
  })
  it('excludes unavailable and online media, invalid timelines and untrusted paths', async () => {
    const { run, track, pick, clean } = setup()
    try {
      expect(usableAudio('https://example.org/song.mp3')).toBe(false)
      for (const extra of [
        { missing: true },
        { video: true },
        { restricted: true },
        { noDownload: true },
        { remote: {} }
      ])
        expect(movieTrack({ path: track, ...extra } as Local)).toBeUndefined()
      for (const patch of [
        { audio: 'url' },
        { path: track },
        { start: -1 },
        { start: NaN },
        { start: Infinity },
        { start: 21600 },
        { audio: [] }
      ]) {
        expect(await run({ ...start, ...patch })).toBe('error')
      }
      expect(pick).not.toHaveBeenCalled()
      expect(() => rgbaFrame(new Uint8Array(4), 1, 2, 2)).toThrow()
      expect(() => rgbaFrame(new Uint8Array(3), 1, 2, 0)).toThrow()
    } finally {
      await clean()
    }
  })
  it('cancels on session change and preserves an existing file when the input dialog is closed', async () => {
    const { ctx, run, output, cache, pick, clean } = setup()
    try {
      writeFileSync(output, 'keep')
      ctx.choose.mockResolvedValueOnce(undefined)
      const status = await run({ type: 'audio', session: 12 })
      if (status === 'local') {
        expect(await run({ ...start, audio: 'file' })).toBe('cancel')
        expect(pick).not.toHaveBeenCalled()
      }
      expect(await run({ ...start, audio: 'none' })).toBe('ok')
      expect(await run({ type: 'append', index: 0, rgba: new Uint8Array(), top: 0, repeat: 30 }, 13)).toBe(
        'changed'
      )
      expect(readFileSync(output, 'utf8')).toBe('keep')
      expect(readdirSync(cache)).toEqual(['result.mov'])
    } finally {
      await clean()
    }
  })
  it.runIf(process.platform === 'win32')(
    'trims a stereo clip at the precise sample, validates both tracks and rolls back short input',
    async () => {
      const { run, output, track, cache, clean } = setup()
      const data = sample()
      try {
        prepareDecoder(cache)
        writeFileSync(track, data)
        expect(await run({ type: 'audio', session: 12 })).toBe('local')
        expect(await run(start)).toBe('ok')
        const strip = new Uint8Array(720 * 4)
        strip.set([20, 120, 80, 128], 4)
        expect(await run({ type: 'append', index: 0, rgba: strip, top: 320, repeat: 30 })).toBe('ok')
        expect(await run({ type: 'finish' })).toBe('ok')
        const movie = readFileSync(output)
        expect(movie.includes('sowt')).toBe(true)
        const { gstCommand, env } = mediaRuntime(root, cache)
        const decode = spawnSync(
          gstCommand!,
          [
            '-q',
            'filesrc',
            'location=result.mov',
            '!',
            'qtdemux',
            'name=demux',
            'demux.audio_0',
            '!',
            'queue',
            '!',
            'filesink',
            'location=out.pcm',
            'demux.video_0',
            '!',
            'queue',
            '!',
            'avdec_qtrle',
            '!',
            'videoconvert',
            '!',
            'video/x-raw,format=RGBA',
            '!',
            'filesink',
            'location=out.rgba'
          ],
          { env, cwd: cache, windowsHide: true, timeout: 10000 }
        )
        expect(decode.status, decode.stderr?.toString().slice(-240)).toBe(0)
        const pcm = readFileSync(join(cache, 'out.pcm'))
        expect(pcm.length).toBe(48000 * 4)
        expect(pcm.equals(data.subarray(44 + 48000 * 4))).toBe(true)
        const rgba = readFileSync(join(cache, 'out.rgba'))
        expect(rgba.length).toBe(30 * 720 * 1280 * 4)
        const offset = (320 * 720 + 1) * 4
        expect([...rgba.subarray(offset, offset + 4)]).toEqual([20, 120, 80, 128])
        expect(rgba[rgba.length - 1]).toBe(0)
        expect(await run({ ...start, start: 1.5 })).toBe('short')
        expect(readFileSync(output).equals(movie)).toBe(true)
        expect(readdirSync(cache).some((n) => n.endsWith('.part'))).toBe(false)
      } finally {
        await clean()
      }
    }
  )
})
