import { describe, it, expect, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { vp9Movie } from '../../src/main/playback/vp9'
import { MovieExport } from '../../src/main/playback/movieExport'
import { movieTrack, usableAudio } from '../../src/main/playback/movieAudio'
import { mediaRuntime } from '../../src/main/playback/mediaRuntime'
import { rgbaFrame } from '../../src/services/media/alphaMovie'
import { bothPlanes, muxAlphaWebm } from '../../src/services/media/alphaWebm'
import { movieTimeline } from '../../src/shared/lyricMovie'
import type { Local } from '../../src/shared/model'
import { useMovieDecoder } from '../helpers/movieDecoder'
import { deferred } from '../helpers/deferred'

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
    for (const codec of ['vp8','vp9 ! filesink','prores ! filesink',null,42,{}])
      expect(await job.handle({...start,token,codec},12,pick)).toBe('error')
    expect(await job.handle({type:'probeProRes',token,output:'x'},12,pick)).toBe('error')
    expect(await job.handle({type:'probeProRes',token},12,pick)).toBe('unavailable')
    expect(await job.handle({...start,token,codec:'prores'},12,pick)).toBe('encoder')
    expect(await job.handle({type:'probeVp9',token,output:'x'},12,pick)).toBe('error')
    expect(await job.handle({type:'probeVp9',token},12,pick)).toBe('unavailable')
    expect(await job.handle({...start,token,codec:'vp9'},12,pick)).toBe('encoder')
    expect(pick).not.toHaveBeenCalled()
  })
  it.runIf(process.platform === 'win32')('verifies VP9, the output extension, exact audio length and cancellation', async () => {
    const {run, ctx, cache, track, pick, clean} = setup()
    const file = join(cache, 'result.webm')
    let last = performance.now()
    const mark = (stage: string) => {
      const now = performance.now()
      if (process.env.LIGHTMUSIC_MOVIE_TIMINGS === '1')
        console.log('VP9 分段', stage, Math.round(now - last))
      last = now
    }
    try {
      prepareDecoder(cache)
      writeFileSync(track, sample())
      const params = { ...start, codec: 'vp9', format: { ...format, frames: 5 } }
      mark('准备')
      expect(await run({type:'probeVp9'})).toBe('ok')
      mark('探测')
      expect(await run(params)).toBe('error')
      pick.mockResolvedValue(file)
      writeFileSync(file, 'keep')
      const strip = new Uint8Array(720 * 4 * 6).fill(128)
      const frame = {type:'append', index:0, rgba:strip, top:200, repeat:5}
      for (const op of ['cancel','changed','ok']) {
        ctx.current = () => true
        expect(await run(params)).toBe('ok')
        expect(await run(frame)).toBe('ok')
        ctx.current = () => op !== 'changed'
        expect(await run({type:op === 'cancel' ? op : 'finish'})).toBe(op)
        if (op !== 'ok') expect(readFileSync(file,'utf8')).toBe('keep')
        expect(readdirSync(cache).some(n => n.startsWith('.lightmusic-'))).toBe(false)
        mark(op)
      }
      const {gstCommand,env} = mediaRuntime(root, cache)
      const decoded = spawnSync(gstCommand!, ['-q','filesrc','location=result.webm','!','matroskademux','name=d',
        'd.audio_0','!','queue','!','opusdec','!','filesink','location=decoded.pcm',
        'd.video_0','!','queue','!','vp9dec','threads=1','!','filesink','location=decoded.i420'],
        {env,cwd:cache,windowsHide:true,timeout:10000})
      expect(decoded.status,decoded.stderr?.toString().slice(-180)).toBe(0)
      expect(readFileSync(join(cache,'decoded.i420'))).toHaveLength(720 * 1280 * 1.5 * 5)
      expect(readFileSync(join(cache,'decoded.pcm'))).toHaveLength(5 * (48000 / 30) * 4)
      mark('解码核验')
    } finally {
      await clean()
      mark('清理')
    }
  })
  it.each([true, false])('一侧平面失败仍等待另一侧完成后再清理，颜色先失败 %s', async colorFirst => {
    const late = deferred<number>()
    const failed = Promise.reject<number>(Error('缺失平面'))
    const planes = colorFirst ? bothPlanes(failed, late.promise) : bothPlanes(late.promise, failed)
    const cleanup = vi.fn()
    const checked = expect(planes.finally(cleanup)).rejects.toThrow('缺失平面')
    await new Promise<void>(resolve => setImmediate(resolve))
    expect(cleanup).not.toHaveBeenCalled()
    late.resolve(1)
    await checked
    expect(cleanup).toHaveBeenCalledOnce()
  })
  it.runIf(process.platform === 'win32')('会话在编码前或封装后失效时都保留旧文件并清理临时平面', async () => {
    const { cache, clean } = setup()
    try {
      prepareDecoder(cache)
      const file = join(cache, 'remain.webm')
      writeFileSync(file, 'keep')
      for (const staleAt of [1, 2]) {
        let checks = 0
        // 不存在的运行时能证明失效检查确实发生在启动编码器之前。
        const runtime = { root: staleAt === 1 ? join(cache, 'missing') : root, cache }
        const movie = await vp9Movie(file, runtime, { ...format, frames: 1 }, false, () => ++checks < staleAt)
        try {
          await movie.append(0, new Uint8Array(720 * 4).fill(255), 100)
          await expect(movie.finish(new AbortController().signal)).rejects.toThrow('changed')
          expect(checks).toBe(staleAt)
          expect(readFileSync(file, 'utf8')).toBe('keep')
        } finally {
          await movie.cancel()
        }
        expect(readdirSync(cache).some(name => name.startsWith('.lightmusic-'))).toBe(false)
      }
    } finally {
      await clean()
    }
  })
  it('rejects gaps, missing planes, mismatched keys, trailing frames and invalid rates before publishing', async () => {
    const {cache, clean} = setup()
    const format = {width:1280,height:720,frames:2,fps:24}
    const ivf = Buffer.alloc(58)
    ivf.write('DKIF')
    ivf.writeUInt16LE(32,6)
    ivf.write('VP90',8)
    ivf.writeUInt16LE(1280,12)
    ivf.writeUInt16LE(720,14)
    ivf.writeUInt32LE(24,16)
    ivf.writeUInt32LE(1,20)
    ivf.writeUInt32LE(2,24)
    ivf.writeUInt32LE(1,32)
    ivf[44] = 0x82
    ivf.writeUInt32LE(1,45)
    ivf.writeUInt32LE(1,49)
    ivf[57] = 0x86
    try {
      const signal = new AbortController().signal
      const cases = [ivf.subarray(0,55), Buffer.from(ivf), Buffer.from(ivf), Buffer.from(ivf), Buffer.concat([ivf,ivf])]
      cases[1][49] = 2
      cases[2][57] = 0x82
      cases[3][16] = 25
      for (const alpha of cases) {
        const dir = mkdtempSync(join(cache, 'case-'))
        writeFileSync(join(dir,'color.ivf'),ivf)
        writeFileSync(join(dir,'alpha.ivf'),alpha)
        await expect(muxAlphaWebm(dir, format, false, signal)).rejects.toThrow('encoder')
      }
    } finally {
      await clean()
    }
  })
  it.runIf(process.platform === 'win32')('exports a silent 60 FPS WebM without adding a silent audio track', async () => {
    const {run, cache, pick, clean} = setup()
    try {
      prepareDecoder(cache)
      const file = join(cache,'silent.webm')
      pick.mockResolvedValue(file)
      expect(await run({...start,audio:'none',codec:'vp9',format:{...format,frames:6,fps:60}})).toBe('ok')
      expect(await run({type:'append',index:0,rgba:new Uint8Array(720*4).fill(255),top:100,repeat:6})).toBe('ok')
      expect(await run({type:'finish'})).toBe('ok')
      const webm = readFileSync(file)
      expect(webm.includes('V_VP9')).toBe(true)
      expect(webm.includes('A_OPUS')).toBe(false)
    } finally {
      await clean()
    }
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
