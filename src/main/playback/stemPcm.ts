import { open, lstat } from 'node:fs/promises'
import { constants } from 'node:fs'
import { endianness } from 'node:os'
import { maxStemDuration, rate } from '../../core/stemMixer'
import { contextSamples, stemSamples, stemWindow, windowSamples, type StemInput } from '../../core/foliaAnalysis'

export type WindowedPcm = {
  length: number
  window: (start: number, signal: AbortSignal) => Promise<StemInput>
}

// A 44.1 kHz signed PCM WAV is already at the model rate. Avoid starting a
// second decoder, probing plugins and converting through an external pipe.
export function directStemPcm(path: string, signal: AbortSignal, windowed: true): Promise<WindowedPcm | Int16Array | undefined>
export function directStemPcm(path: string, signal: AbortSignal): Promise<Int16Array | undefined>
export async function directStemPcm(path: string, signal: AbortSignal, windowed = false): Promise<WindowedPcm | Int16Array | undefined> {
  if (endianness() !== 'LE' || !/\.wav$/i.test(path)) return
  const stat = await lstat(path)
  if (!stat.isFile() || stat.size > maxStemDuration * rate * 4 + 1024 * 1024 || stat.size < 44) return
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const actual = await file.stat()
    if (!actual.isFile() || stat.size !== actual.size || stat.dev !== actual.dev || stat.ino !== actual.ino) return
    const header = Buffer.alloc(24)
    if ((await file.read(header, 0, 12, 0)).bytesRead !== 12 || header.toString('ascii', 0, 4) !== 'RIFF' ||
        header.readUInt32LE(4) + 8 !== stat.size || header.toString('ascii', 8, 12) !== 'WAVE') return
    let channels = 0, pos = 12
    for (let part = 0; part < 128 && pos + 8 <= stat.size; part++) {
      signal.throwIfAborted()
      if ((await file.read(header, 0, 8, pos)).bytesRead !== 8) return
      const key = header.toString('ascii', 0, 4), size = header.readUInt32LE(4)
      pos += 8
      if (pos + size > stat.size) return
      if (key === 'fmt ') {
        if (channels || size < 16 || (await file.read(header, 0, 16, pos)).bytesRead !== 16) return
        channels = header.readUInt16LE(2)
        if (![1, 2].includes(channels) || header.readUInt16LE(0) !== 1 || header.readUInt32LE(4) !== rate ||
            header.readUInt32LE(8) !== rate * channels * 2 || header.readUInt16LE(12) !== channels * 2 ||
            header.readUInt16LE(14) !== 16) return
      } else if (key === 'data') {
        const frames = size / (channels * 2)
        if (!channels || !Number.isSafeInteger(frames) || frames < rate * 12 || frames > rate * maxStemDuration) return
        // Long PCM is read on demand. Revalidate the same regular file each
        // time, including after a seek or a GPU-to-CPU fallback.
        if (windowed && frames > rate * 480) {
          const from = pos
          return {
            length: frames * 2,
            async window(start: number, signal: AbortSignal) {
              signal.throwIfAborted()
              if (!Number.isInteger(start) || start < 0 || start >= frames) throw Error('Window out of range')
              const first = Math.max(0, Math.min(start - contextSamples, frames - stemSamples))
              const last = Math.min(frames, start + windowSamples + contextSamples)
              const fd = await open(path, constants.O_RDONLY | constants.O_NONBLOCK)
              try {
                const now = await fd.stat()
                if (!now.isFile() || now.dev !== stat.dev || now.ino !== stat.ino ||
                    now.size !== stat.size || now.mtimeMs !== stat.mtimeMs) throw Error('PCM changed')
                const data = new Int16Array((last - first) * 2)
                const n = (last - first) * channels * 2
                if ((await fd.read(Buffer.from(data.buffer), 0, n, from + first * channels * 2)).bytesRead !== n ||
                    (await fd.stat()).mtimeMs !== stat.mtimeMs) throw Error('Incomplete PCM')
                signal.throwIfAborted()
                if (channels === 1) {
                  for (let i = last - first - 1; i >= 0; i--) data[2*i] = data[2*i+1] = data[i]
                }
                return stemWindow(data, start - first)
              } finally {
                await fd.close()
              }
            }
          }
        }
        const output = new Int16Array(frames * 2)
        const bytes = Buffer.from(output.buffer)
        const mono = channels === 1 ? Buffer.alloc(131072) : undefined
        for (let offset = 0; offset < size;) {
          signal.throwIfAborted()
          const n = Math.min(131072, size - offset)
          const target = mono ?? bytes
          if ((await file.read(target, mono ? 0 : offset, n, pos + offset)).bytesRead !== n) return
          if (mono) {
            const src = new Int16Array(mono.buffer, mono.byteOffset, n / 2)
            for (let i = 0; i < n; i += 2) output[offset + i] = output[offset + i + 1] = src[i / 2]
          }
          offset += n
        }
        if ((await file.stat()).mtimeMs !== stat.mtimeMs) return
        return output
      }
      pos += size + (size & 1)
    }
  } finally { await file.close() }
}
