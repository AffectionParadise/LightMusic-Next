import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { stat, readFile, lstat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, extname, resolve } from 'node:path'
import { assTrack } from './ass'
import type { Caption } from './extraText'
import { containers } from '../../shared/lyricFiles'

export type CaptionTrack = { label: string; cues: Caption[]; ass?: import('./ass').AssDocument }
const execute = promisify(execFile)
const name = process.platform === 'win32' ? 'Captions.exe' : 'Captions'
const root = process.resourcesPath && join(process.resourcesPath, 'captions', name)
const engine = root && !process.defaultApp ? root : resolve('.scratch/build/media-engine', name)
// Encoded control words can resemble a list of readable timestamped
// hexadecimal strings. Decode these before considering a generic transcript.
export function encodedCaptions(ext: string, bytes: Buffer) {
  if (['mcc', 'scc', 'dvbttx'].includes(ext)) return true
  if (ext === 'cin' && bytes.toString('latin1', 0, 8) === 'Captions') return true
  if ((ext === 'ult' || ext === 'uld') && bytes.toString('latin1', 0, 7) === 'ULTECH\0') return true
  return ext === 'stl' && /^\d{3}STL(?:25|30)\.01/.test(bytes.toString('ascii', 0, 11))
}
export const available = () => existsSync(engine)
export async function convert(file: string, fps = 25, signal?: AbortSignal): Promise<CaptionTrack[]> {
  signal?.throwIfAborted()
  if (!available()) throw Error('Caption engine unavailable')
  const ext = extname(file).slice(1).toLowerCase()
  const info = await stat(file)
  const container = containers.includes(ext)
  if (
    !info.isFile() ||
    !info.size ||
    (!container && info.size > (['sup', 'sub'].includes(ext) ? 128 : 16) * 1024 * 1024)
  )
    throw Error('Invalid subtitle size')
  if (ext === 'idx' || ext === 'sub') {
    const peer = file.slice(0, -3) + (ext === 'idx' ? 'sub' : 'idx')
    if (existsSync(peer)) {
      const other = await lstat(peer)
      if (!other.isFile() || other.size > 128 * 1024 * 1024) throw Error('Invalid companion file')
    }
  }
  if (!container && info.size <= 16000000) {
    const data = await readFile(file)
    if (/<!DOCTYPE|<!ENTITY/i.test(data.toString('latin1').replace(/\0/g, '')))
      throw Error('Unsupported XML declaration')
  }
  const { stdout } = await execute(engine, [resolve(file), String(fps)], {
    signal,
    windowsHide: true,
    timeout: container ? 45000 : 12000,
    maxBuffer: 44 * 1024 * 1024,
    encoding: 'utf8',
    env: { ...process.env, DOTNET_GCHeapHardLimit: '18000000', DOTNET_EnableDiagnostics: '0' }
  })
  const tracks: (CaptionTrack & { assSource?: string })[] = JSON.parse(stdout)
  return tracks
    .slice(0, 16)
    .map(
      ({ label, cues, assSource }) =>
        (assSource ? assTrack(assSource, label.trim().slice(0, 96)) : undefined) ?? {
          label: label.trim().slice(0, 96),
          cues: cues
            .filter(
              (c) =>
                Number.isFinite(c.start) &&
                c.end > c.start &&
                (c.text || c.image?.startsWith('data:image/png;base64,'))
            )
            .sort((a, b) => a.start - b.start)
        }
    )
    .filter((t) => t.cues.length)
}
