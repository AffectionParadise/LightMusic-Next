import { spawn } from 'node:child_process'
import { mkdtemp, open, rename, rmdir, stat, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { AlphaMovie } from '../../services/media/alphaMovie'
import { mediaRuntime } from './mediaRuntime'

type Runtime = { root: string; cache: string }

// Only literal paths in a private directory reach gst-launch. Never interpolate
// the chosen filename, user folder, track metadata or renderer strings.
const pipeline = [
  'filesrc', 'location=source.mov', '!', 'qtdemux', 'name=src',
  'src.video_0', '!', 'queue', '!', 'avdec_qtrle', '!', 'videoconvert', 'n-threads=3', '!',
  'video/x-raw,format=A444_10LE', '!', 'avenc_prores_ks', 'profile=4444', 'alpha-bits=16', 'threads=auto',
  '!', 'video/x-prores,variant=(string)4444', '!', 'qtmux', 'name=mux', '!', 'filesink', 'location=encoded.mov'
]
// The source MOV stores the entire PCM track before the video samples.
// A shared demuxer can block on a full audio queue while the muxer waits
// for the next video buffer. Independent readers also bound memory on long songs.
const sound = ['filesrc', 'location=source.mov', '!', 'qtdemux', 'name=audio', 'audio.audio_0', '!', 'queue', '!', 'mux.']
const decode = [
  'filesrc', 'location=encoded.mov', '!', 'qtdemux', 'name=src',
  'src.video_0', '!', 'queue', '!', 'avdec_prores', '!', 'videoconvert', '!',
  'video/x-raw,format=RGBA', '!', 'filesink', 'location=sample.rgba'
]

export async function runMovieEncoder(runtime: Runtime, cwd: string, args: string[], signal: AbortSignal,
  progressFile = 'encoded.mov') {
  signal.throwIfAborted()
  const { gstCommand, env } = mediaRuntime(runtime.root, runtime.cache)
  if (!gstCommand) throw Error('encoder')
  const child = spawn(gstCommand, ['-q', ...args], { cwd, env, windowsHide: true, stdio: 'ignore' })
  const stop = () => { child.kill() }
  signal.addEventListener('abort', stop, { once: true })
  let size = 0, running = true
  const timeout = setTimeout(stop, 60000)
  const progress = setInterval(async () => {
    const next = await stat(join(cwd, progressFile)).catch(() => undefined)
    if (running && next && next.size > size && child.exitCode === null && !signal.aborted) {
      size = next.size
      timeout.refresh()
    }
  }, 10000)
  try {
    const result = await new Promise<number | null>(resolve => {
      child.once('error', () => resolve(null))
      child.once('close', code => resolve(code))
    })
    signal.throwIfAborted()
    if (result !== 0) throw Error('encoder')
  } finally {
    running = false
    signal.removeEventListener('abort', stop)
    clearTimeout(timeout)
    clearInterval(progress)
  }
}

async function clean(directory: string) {
  for (const name of ['source.mov','encoded.mov','sample.rgba'])
    await unlink(join(directory,name)).catch(() => undefined)
  await rmdir(directory).catch(() => undefined)
}

export async function proResJob(output: string, runtime: Runtime, audio: boolean) {
  const directory = await mkdtemp(join(dirname(output), '.lightmusic-movie-'))
  const encoded = join(directory,'encoded.mov')
  return {
    path: join(directory,'source.mov'),
    cancel: () => clean(directory),
    async finish(signal: AbortSignal, current: () => boolean) {
      try {
        await runMovieEncoder(runtime,directory,audio ? [...pipeline,...sound] : pipeline,signal)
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

// Advertise the encoder only after the installed stack preserves transparent,
// translucent and opaque pixels, including the decoder and the MOV muxer.
export async function testProRes(runtime: Runtime) {
  let directory: string | undefined, movie: AlphaMovie | undefined
  try {
    const signal = AbortSignal.timeout(15000)
    directory = await mkdtemp(join(runtime.cache,'.movie-test-'))
    const width = 1280
    movie = await AlphaMovie.create(join(directory,'source.mov'),{width,height:720,fps:24,frames:1})
    const strip = Buffer.alloc(width*4*16)
    for (let row=0; row<16; row++) {
      strip.fill(128,(row*width+400)*4,(row*width+800)*4)
      strip.fill(255,(row*width+800)*4,(row+1)*width*4)
    }
    await movie.append(0,strip,0)
    await movie.finish(signal)
    await runMovieEncoder(runtime,directory,pipeline,signal)
    await runMovieEncoder(runtime,directory,decode,signal)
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
