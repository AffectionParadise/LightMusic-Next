import { join, basename } from 'node:path'
import { Worker } from 'node:worker_threads'
import { mediaRuntime } from './mediaRuntime'
import { stat, rename, unlink } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import type { Local, Prefs } from '../../shared/model'

type ScanOptions = {
  pause?: SharedArrayBuffer
  audioOnly?: boolean
  progress?: (data: Pick<import('../../shared/localLibrary').ImportState,'scanned'|'current'|'failed'|'issues'>) => void
  folders?: Record<string, import('../../shared/localLibrary').FolderOptions>
  known?: Record<string, [number, number]>
  report?: (stats: Record<string, import('../../shared/localLibrary').ScanStats>) => void
  signal?: AbortSignal
}
export function scan(roots: string[], prefs: Prefs, dir: string, options: ScanOptions = {}): Promise<Local[]> {
  return new Promise((resolve, reject) => {
    const { folders, known, report, signal } = options
    signal?.throwIfAborted()
    const w = new Worker(new URL('./scan.js', import.meta.url), {
      workerData: { roots, recursive: prefs.recursive, minimum: prefs.minimum, dir, folders, known, detailed: true,
        pause: options.pause, audioOnly: options.audioOnly, progress: !!options.progress }
    })
    const abort = () => {
      void w.terminate()
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', abort, { once: true })
    w.on('message', ({ result, reports, progress }) => {
      if (progress) {
        if (!signal?.aborted) options.progress?.(progress)
        return
      }
      if (!signal?.aborted) report?.(reports)
      resolve(result)
    })
    w.once('error', reject)
    w.once('exit', (code) => {
      signal?.removeEventListener('abort', abort)
      if (code) reject(Error('导入失败'))
    })
  })
}

export async function convert(root: string, cache: string, t: Local) {
  if (!t?.path || t.format === 'M3U8' || !/^[a-f0-9]{64}$/.test(t.id)) throw Error('格式不可用')
  const file = join(cache, t.id + '.wav'),
    tmp = join(cache, crypto.randomUUID() + '.wav')
  const uri=pathToFileURL(t.path).href
  const {gstCommand,ffmpeg,env}=mediaRuntime(root,cache)
  const proc = spawn(
    gstCommand || ffmpeg!,
    !gstCommand
      ? [
          '-nostdin',
          '-v',
          'error',
          '-protocol_whitelist',
          'file,pipe',
          '-i',
          t.path,
          '-vn',
          '-ac',
          '2',
          '-ar',
          '44100',
          '-c:a',
          'pcm_s16le',
          basename(tmp)
        ]
      : [
          '-q',
          'uridecodebin',
          'uri=' + uri,
          '!',
          'audioconvert',
          '!',
          'audioresample',
          '!',
          'audio/x-raw,format=S16LE,layout=interleaved,channels=2,rate=44100',
          '!',
          'wavenc',
          '!',
          'filesink',
          'location=' + basename(tmp)
        ],
    {
      cwd: cache,
      detached: process.platform === 'win32',
      windowsHide: true,
      stdio: 'ignore',
      timeout: 60000,
      env
    }
  )
  const stop = () => proc.kill()
  process.once('exit', stop)
  try {
    await new Promise<void>((ok, fail) => {
      proc.on('error', fail)
      proc.on('exit', (code) => (code === 0 ? ok() : fail(Error('GStreamer 解码失败'))))
    })
    if ((await stat(tmp)).size < 45) throw Error('音频为空')
    await rename(tmp, file)
  } finally {
    process.removeListener('exit', stop)
    await unlink(tmp).catch(() => {})
  }
}
