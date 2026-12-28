import { mkdtemp, open, rename, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { AlphaMovie } from '../../services/media/alphaMovie'
import {
  runMovieEncoder,
  alphaProbeStrip,
  removeMovieFiles,
  type MovieRuntime as Runtime
} from './movieEncoder'

// 仅将私有目录的固定路径交给 gst-launch，禁止插入所选文件名、用户目录、曲目元数据或渲染端字符串。
const pipeline = [
  'filesrc', 'location=source.mov', '!', 'qtdemux', 'name=src',
  'src.video_0', '!', 'queue', '!', 'avdec_qtrle', '!', 'videoconvert', 'n-threads=3', '!',
  'video/x-raw,format=A444_10LE', '!', 'avenc_prores_ks', 'profile=4444', 'alpha-bits=16', 'threads=auto',
  '!', 'video/x-prores,variant=(string)4444', '!', 'qtmux', 'name=mux', '!', 'filesink', 'location=encoded.mov'
]
// 源 MOV 的完整 PCM 轨位于视频采样前。共用解封装器可能在音频队列满时阻塞，而封装器仍在等待视频缓冲。
// 独立读取也能限制长曲内存。
const sound = ['filesrc', 'location=source.mov', '!', 'qtdemux', 'name=audio', 'audio.audio_0', '!', 'queue', '!', 'mux.']
const decode = [
  'filesrc', 'location=encoded.mov', '!', 'qtdemux', 'name=src',
  'src.video_0', '!', 'queue', '!', 'avdec_prores', '!', 'videoconvert', '!',
  'video/x-raw,format=RGBA', '!', 'filesink', 'location=sample.rgba'
]

const clean = (dir: string) => removeMovieFiles(dir, ['source.mov','encoded.mov','sample.rgba'])

export async function proResJob(output: string, runtime: Runtime, audio: boolean) {
  const directory = await mkdtemp(join(dirname(output), '.lightmusic-movie-'))
  const encoded = join(directory,'encoded.mov')
  return {
    path: join(directory,'source.mov'),
    cancel: () => clean(directory),
    async finish(signal: AbortSignal, current: () => boolean) {
      try {
        await runMovieEncoder(runtime,directory,audio ? [...pipeline,...sound] : pipeline,signal,'encoded.mov')
        if ((await stat(encoded)).size < 128) throw Error('encoder')
        signal.throwIfAborted()
        if (!current()) throw Error('changed')
        await rename(encoded,output)
      } finally {
        await clean(directory)
      }
    }
  }
}

// 确认已装链路（含解码器及 MOV 封装器）完整保留透明、半透明和不透明像素后，才将编码器标为可用。
export async function testProRes(runtime: Runtime) {
  let directory: string | undefined, movie: AlphaMovie | undefined
  try {
    const signal = AbortSignal.timeout(15000)
    directory = await mkdtemp(join(runtime.cache,'.movie-test-'))
    const width = 1280
    movie = await AlphaMovie.create(join(directory,'source.mov'),{width,height:720,fps:24,frames:1})
    const strip = alphaProbeStrip(width)
    await movie.append(0,strip,0)
    await movie.finish(signal)
    await runMovieEncoder(runtime,directory,pipeline,signal,'encoded.mov')
    await runMovieEncoder(runtime,directory,decode,signal,'sample.rgba')
    const file = await open(join(directory,'sample.rgba'),'r')
    try {
      const pixels = Buffer.alloc(width*4)
      const { bytesRead } = await file.read(pixels)
      return bytesRead === pixels.length && pixels[3] === 0 &&
        Math.abs(pixels[600*4+3]-128) <= 1 && pixels[1000*4+3] === 255
    } finally {
      await file.close()
    }
  } catch {
    return false
  } finally {
    await movie?.cancel()
    if (directory) await clean(directory)
  }
}
