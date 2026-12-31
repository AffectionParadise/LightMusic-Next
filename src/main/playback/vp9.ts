import { mkdtemp, open, rename } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { AlphaMovie } from '../../services/media/alphaMovie'
import { muxAlphaWebm } from '../../services/media/alphaWebm'
import type { MovieFormat } from '../../shared/lyricMovie'
import {
  runMovieEncoder,
  alphaProbeStrip,
  removeMovieFiles,
  type MovieRuntime as Runtime
} from './movieEncoder'

// 仅向启动器传内部名称和已验证帧率。各路独立读取并落盘，防止长片段的音频与视频相互等待。
function encode(mask: boolean, fps: number, probe = false) {
  // 探测时从同一编码流分出解码支路，避免为一帧透明度校验再次启动运行时。
  // 两个队列隔离解码与封装的预滚，正常导出仍只写 IVF。
  const check = mask && probe ? [
    '!', 'tee', 'name=verify', '!', 'queue', '!', 'vp9dec', 'threads=1', '!', 'video/x-raw,format=I420',
    '!', 'filesink', 'location=check.i420', 'verify.', '!', 'queue'
  ] : []
  const name = mask ? 'mask' : 'color'
  return ['filesrc', mask ? 'location=mask.mov' : 'location=source.mov', '!', 'qtdemux', 'name=' + name,
    name + '.video_0', '!', 'avdec_qtrle', '!', 'videoconvert', '!',
    mask ? 'video/x-raw,format=I420,colorimetry=1:4:5:1' : 'video/x-raw,format=I420', '!',
    'vp9enc', 'deadline=1', 'cpu-used=5', 'threads=4', 'row-mt=true', 'lag-in-frames=0',
    'keyframe-mode=disabled', 'keyframe-max-dist=' + (fps * 2),
    mask ? 'min-quantizer=0' : 'min-quantizer=8', mask ? 'max-quantizer=0' : 'max-quantizer=28',
    ...check, '!', 'avmux_ivf', '!', 'filesink', mask ? 'location=alpha.ivf' : 'location=color.ivf']
}

const sound = ['filesrc', 'location=source.mov', '!', 'qtdemux', 'name=src', 'src.audio_0', '!',
  'audioconvert', '!', 'opusenc', 'bitrate=192000', 'frame-size=20', '!', 'oggmux', '!', 'filesink', 'location=sound.ogg']

const clean = (dir: string) => removeMovieFiles(dir,
  ['source.mov', 'mask.mov', 'color.ivf', 'alpha.ivf', 'sound.ogg', 'encoded.webm', 'check.i420'])

async function verifyMask(dir: string) {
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

// 同一帧的两路写入都结束后才能清理句柄。保留两路结果，创建中途失败时也能关闭另一侧。
async function both<T>(left: Promise<T>, right: Promise<T>) {
  const [a, b] = await Promise.allSettled([left, right])
  if (a.status === 'rejected') throw a.reason
  if (b.status === 'rejected') throw b.reason
  return [a.value, b.value] as const
}

export async function vp9Movie(output: string, runtime: Runtime, format: MovieFormat, audio: boolean,
  current: () => boolean, probe = false) {
  const dir = await mkdtemp(join(dirname(output), '.lightmusic-vp9-'))
  const opened: AlphaMovie[] = []
  const plane = async (name: 'source.mov' | 'mask.mov') => {
    const movie = await AlphaMovie.plane(dir, name, format)
    opened.push(movie)
    return movie
  }
  try {
    const [color, mask] = await both(plane('source.mov'), plane('mask.mov'))
    return {
      audio: color.audio.bind(color),
      async append(index: number, rgba: Uint8Array, top?: number, repeat?: number) {
        // 每个颜色通道写入准确的透明度，上方全范围亮度转换保持 0 全透明、255 完全不透明。
        const gray = new Uint8Array(rgba.length)
        for (let p = 0; p < rgba.length; p += 4) {
          gray[p] = gray[p + 1] = gray[p + 2] = rgba[p + 3]
          gray[p + 3] = 255
        }
        await both(color.append(index, rgba, top, repeat), mask.append(index, gray, top, repeat))
      },
      async finish(signal: AbortSignal) {
        await both(color.finish(signal), mask.finish(signal))
        // 各分支使用不同的解封装器和文件接收器，共享一次插件装载。封装和发布仍需等待全部分支成功。
        signal.throwIfAborted()
        if (!current()) throw Error('changed')
        const args = [...encode(false, format.fps), ...encode(true, format.fps, probe)]
        if (audio) args.push(...sound)
        const outputs: [string, string, ...string[]] = ['color.ivf', 'alpha.ivf']
        if (audio) outputs.push('sound.ogg')
        if (probe) outputs.push('check.i420')
        await runMovieEncoder(runtime, dir, args, signal, ...outputs)
        await muxAlphaWebm(dir, format, audio, signal)
        if (probe) await verifyMask(dir)
        signal.throwIfAborted()
        if (!current()) throw Error('changed')
        await rename(join(dir, 'encoded.webm'), output)
        await clean(dir)
      },
      async cancel() {
        await Promise.all([color.cancel(), mask.cancel()])
        await clean(dir)
      }
    }
  } catch (err) {
    await Promise.all(opened.map(movie => movie.cancel()))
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
    const strip = alphaProbeStrip(width)
    await movie.append(0, strip, 0)
    await movie.finish(signal)
    // 成功时内层临时平面已经清理。外层探测目录仅持有发布的样片。
    movie = undefined
    return true
  } catch {
    return false
  } finally {
    await movie?.cancel()
    if (directory) await removeMovieFiles(directory, ['encoded.webm'])
  }
}
