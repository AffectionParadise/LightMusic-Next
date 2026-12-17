import { projectJson } from '../projectJson'
import { execFile } from 'node:child_process'
import { constants, statSync } from 'node:fs'
import { copyFile, lstat, mkdtemp, readFile, rm, statfs, writeFile } from 'node:fs/promises'
import { extname, join, isAbsolute } from 'node:path'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'
import type { SubtitleRow } from '../../shared/playbackTools'
import { subtitles } from '../../core/subtitles'

const execute = promisify(execFile)
const run = async (bin: string, args: string[], cwd: string, signal: AbortSignal) => {
  signal.throwIfAborted()
  await execute(bin, args, {
    cwd,
    signal,
    timeout: 3600000,
    windowsHide: true,
    maxBuffer: 4 * 1024 * 1024,
    env: { ...process.env, HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1', OMP_THREAD_LIMIT: '2' }
  })
}
export function configuration(env: NodeJS.ProcessEnv = process.env) {
  function path(key: string, dir = false) {
    const p = env['LIGHTMUSIC_' + key] || ''
    if (!isAbsolute(p) || /^[/\\]{2}/.test(p)) return ''
    try {
      const st = statSync(p)
      return (dir ? st.isDirectory() : st.isFile()) ? p : ''
    } catch {
      return ''
    }
  }
  const lang = env.LIGHTMUSIC_OCR_LANG || 'eng'
  return {
    ffmpeg: path('FFMPEG'),
    speech: path('WHISPER'),
    model: path('WHISPER_MODEL'),
    speakers:
      env.LIGHTMUSIC_WHISPER_SPEAKERS === 'stereo'
        ? 'stereo'
        : env.LIGHTMUSIC_WHISPER_SPEAKERS === 'turns'
          ? 'turns'
          : '',
    ocr: path('TESSERACT'),
    lang: /^[a-z0-9_+]{1,64}$/i.test(lang) ? lang : 'eng',
    demucs: path('DEMUCS'),
    repo: path('DEMUCS_MODELS', true)
  }
}
export const offline = configuration()
export function capabilities() {
  const o = offline
  return {
    speech: !!(o.speech && o.model && o.ffmpeg),
    ocr: !!o.ocr,
    stems: !!(o.demucs && o.repo && o.ffmpeg)
  }
}
async function isolated<T>(task: (dir: string) => Promise<T>) {
  const dir = await mkdtemp(join(tmpdir(), 'light-local-'))
  try {
    return await task(dir)
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
  }
}
async function read(path: string, max: number) {
  const st = await lstat(path)
  if (!st.isFile() || st.size > max) throw Error('Output limit')
  return readFile(path, 'utf8')
}
async function checkSpace(dir: string, bytes: number) {
  const { bavail, bsize } = await statfs(dir)
  if (bavail * bsize < bytes + 64 * 1024 * 1024) throw Error('Low disk space')
}
export async function speechJob(
  input: string,
  duration: number,
  signal: AbortSignal,
  output?: string,
  config = offline,
  invoke = run
) {
  if (
    !config.ffmpeg ||
    !isAbsolute(input) ||
    /^[/\\]{2}/.test(input) ||
    !(await lstat(input)).isFile() ||
    !/^\.(?:mp3|flac|wav|ogg|opus|m4a|mp4|mkv|webm|mov|m4v|aac|wma|aiff|ape)$/i.test(extname(input)) ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    duration > (output ? 900 : 7200)
  )
    throw Error('Unsupported input')
  return isolated(async (dir) => {
    const stereo = !output && config.speakers === 'stereo'
    await checkSpace(dir, duration * (output ? 1250000 : stereo ? 80000 : 40000))
    if (output) await checkSpace(output, duration * 710000)
    const wav = join(dir, 'audio.wav')
    await invoke(
      config.ffmpeg,
      [
        '-nostdin',
        '-v',
        'error',
        '-n',
        '-protocol_whitelist',
        'file,pipe',
        '-format_whitelist',
        'wav,mp3,flac,ogg,mov,matroska,webm,aac,asf,aiff,ape',
        '-i',
        input,
        '-vn',
        '-map',
        '0:a:0',
        '-map_metadata',
        '-1',
        '-t',
        String(Math.ceil(duration) + 1),
        '-ar',
        output ? '44100' : '16000',
        '-ac',
        output || stereo ? '2' : '1',
        '-c:a',
        'pcm_s16le',
        wav
      ],
      dir,
      signal
    )
    signal.throwIfAborted()
    if (output) {
      await invoke(
        config.demucs,
        ['--repo', config.repo, '-n', 'htdemucs', '--two-stems', 'vocals', '-o', dir, wav],
        dir,
        signal
      )
      const names = ['vocals.wav', 'no_vocals.wav']
      const files = names.map((n) => join(dir, 'htdemucs', 'audio', n))
      for (const file of files) {
        const info = await lstat(file)
        if (!info.isFile() || info.size <= 44 || info.size > 700 * 1024 * 1024) throw Error('Invalid stems')
      }
      signal.throwIfAborted()
      const target = await mkdtemp(join(output, 'LightMusic-'))
      try {
        for (const [i, file] of files.entries()) {
          signal.throwIfAborted()
          await copyFile(file, join(target, names[i]), constants.COPYFILE_EXCL)
        }
      } catch (e) {
        await rm(target, { recursive: true, force: true }).catch(() => {})
        throw e
      }
      return { target }
    }
    const prefix = join(dir, 'result')
    await invoke(
      config.speech,
      [
        '-m',
        config.model,
        '-f',
        wav,
        '-l',
        'auto',
        '-osrt',
        '-ojf',
        ...(stereo ? ['-di'] : config.speakers === 'turns' ? ['-tdrz'] : []),
        '-of',
        prefix
      ],
      dir,
      signal
    )
    signal.throwIfAborted()
    try {
      const cues = projectJson(JSON.parse(await read(prefix + '.json', 8388608)))
      if (cues.length) return { cues }
    } catch {
      /* SRT remains available when full JSON is missing or invalid. */
    }
    return { cues: subtitles(await read(prefix + '.srt', 4194304)) }
  })
}
export async function recognize(
  rows: SubtitleRow[],
  signal: AbortSignal,
  progress: (i: number, n: number) => void,
  config = offline,
  invoke = run
) {
  const images = rows.filter((c) => c.image?.startsWith('data:image/png;base64,'))
  if (!images.length || images.length > 5000) throw Error('Image count')
  return isolated(async (dir) => {
    const cues: SubtitleRow[] = []
    const file = join(dir, 'image.png')
    const start = Date.now()
    for (const [i, c] of images.entries()) {
      signal.throwIfAborted()
      if (Date.now() - start > 3600000) throw Error('OCR timeout')
      const prefix = join(dir, String(i))
      await writeFile(file, Buffer.from(c.image!.split(',')[1], 'base64'))
      await invoke(config.ocr, [file, prefix, '-l', config.lang, '--psm', '6'], dir, signal)
      const text = (await read(prefix + '.txt', 8192)).trim()
      if (text) cues.push({ start: c.start, end: c.end, text })
      if (i % 10 === 0 || i + 1 === images.length) progress(i + 1, images.length)
    }
    if (!cues.length) throw Error('No words')
    return cues
  })
}
