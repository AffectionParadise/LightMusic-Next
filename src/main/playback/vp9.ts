import { mkdtemp, open, rename, rmdir, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { AlphaMovie } from '../../services/media/alphaMovie'
import { muxAlphaWebm } from '../../services/media/alphaWebm'
import type { MovieFormat } from '../../shared/lyricMovie'
import { runMovieEncoder } from './proRes'

type Runtime = { root: string; cache: string }

// 仅向启动器传内部名称和已验证帧率。分开存文件，避免长片段中两个编码器互相阻塞。
function encode(mask: boolean, fps: number) {
  return ['filesrc', mask ? 'location=mask.mov' : 'location=source.mov', '!', 'qtdemux', 'name=src',
    'src.video_0', '!', 'avdec_qtrle', '!', 'videoconvert', '!',
    mask ? 'video/x-raw,format=I420,colorimetry=1:4:5:1' : 'video/x-raw,format=I420', '!',
    'vp9enc', 'deadline=1', 'cpu-used=5', 'threads=4', 'row-mt=true', 'lag-in-frames=0',
    'keyframe-mode=disabled', 'keyframe-max-dist=' + (fps * 2),
    mask ? 'min-quantizer=0' : 'min-quantizer=8', mask ? 'max-quantizer=0' : 'max-quantizer=28',
    '!', 'avmux_ivf', '!', 'filesink', mask ? 'location=alpha.ivf' : 'location=color.ivf']
}

const sound = ['filesrc', 'location=source.mov', '!', 'qtdemux', 'name=src', 'src.audio_0', '!',
  'audioconvert', '!', 'opusenc', 'bitrate=192000', 'frame-size=20', '!', 'oggmux', '!', 'filesink', 'location=sound.ogg']

async function clean(dir: string) {
  for (const name of ['source.mov', 'mask.mov', 'color.ivf', 'alpha.ivf', 'sound.ogg', 'encoded.webm', 'check.i420'])
    await unlink(join(dir, name)).catch(() => undefined)
  await rmdir(dir).catch(() => undefined)
}

async function verifyMask(runtime: Runtime, dir: string, signal: AbortSignal) {
  await runMovieEncoder(runtime, dir, ['filesrc', 'location=alpha.ivf', '!', 'avdemux_ivf', '!', 'vp9dec',
    '!', 'video/x-raw,format=I420', '!', 'filesink', 'location=check.i420'], signal, 'check.i420')
  const f = await open(join(dir, 'check.i420'), 'r')
  try {
    const b = Buffer.alloc(1280)
    const { bytesRead } = await f.read(b)
    if (bytesRead !== b.length || b[0] !== 0 || Math.abs(b[600] - 128) > 1 || b[1000] !== 255)
      throw Error('encoder')
  } finally {
    await f.close()
  }
}

export async function vp9Movie(output: string, runtime: Runtime, format: MovieFormat, audio: boolean,
  current: () => boolean, probe = false) {
  const dir = await mkdtemp(join(dirname(output), '.lightmusic-vp9-'))
  let picture: AlphaMovie | undefined
  try {
    const color = picture = await AlphaMovie.create(join(dir, 'source.mov'), format)
    const mask = await AlphaMovie.create(join(dir, 'mask.mov'), format)
    return {
      audio: color.audio.bind(color),
      async append(index: number, rgba: Uint8Array, top?: number, repeat?: number) {
        await color.append(index, rgba, top, repeat)
        // 每个颜色通道写入准确的透明度，上方全范围亮度转换保持 0 全透明、255 完全不透明。
        const gray = new Uint8Array(rgba.length)
        for (let p = 0; p < rgba.length; p += 4) {
          gray[p] = gray[p + 1] = gray[p + 2] = rgba[p + 3]
          gray[p + 3] = 255
        }
        await mask.append(index, gray, top, repeat)
      },
      async finish(signal: AbortSignal) {
        await color.finish(signal)
        await mask.finish(signal)
        if (audio) await runMovieEncoder(runtime, dir, sound, signal, 'sound.ogg')
        await runMovieEncoder(runtime, dir, encode(false, format.fps), signal, 'color.ivf')
        await runMovieEncoder(runtime, dir, encode(true, format.fps), signal, 'alpha.ivf')
        await muxAlphaWebm(dir, format, audio, signal)
        if (probe) await verifyMask(runtime, dir, signal)
        signal.throwIfAborted()
        if (!current()) throw Error('changed')
        await rename(join(dir, 'encoded.webm'), output)
        await clean(dir)
      },
      async cancel() {
        await color.cancel()
        await mask.cancel()
        await clean(dir)
      }
    }
  } catch (err) {
    await picture?.cancel()
    await clean(dir)
    throw err
  }
}

export async function testVp9(runtime: Runtime) {
  let directory: string | undefined, movie: Awaited<ReturnType<typeof vp9Movie>> | undefined
  try {
    const signal = AbortSignal.timeout(15000)
    directory = await mkdtemp(join(runtime.cache, '.movie-check-'))
    const width = 1280
    movie = await vp9Movie(join(directory, 'encoded.webm'), runtime, { width, height: 720, fps: 24, frames: 1 },
      true, () => true, true)
    async function* silence() { yield Buffer.alloc(48000 / 24 * 4) }
    await movie.audio(silence(), signal)
    const strip = new Uint8Array(width * 4 * 16)
    for (let row = 0; row < 16; row++) {
      strip.fill(128, (row * width + 400) * 4, (row * width + 800) * 4)
      strip.fill(255, (row * width + 800) * 4, (row + 1) * width * 4)
    }
    await movie.append(0, strip, 0)
    await movie.finish(signal)
    return true
  } catch {
    return false
  } finally {
    await movie?.cancel()
    if (directory) await clean(directory)
  }
}
