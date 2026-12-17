import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream, lstatSync } from 'node:fs'
import { mkdir, statfs, lstat, link, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { totalmem } from 'node:os'

// Pinned LFS SHA-256 values, not Xet object hashes.
const catalog = [
  { name: 'tiny', mb: 78, hash: 'be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21' },
  { name: 'small', mb: 488, hash: '1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b' }
]
export class SpeechModels {
  private dir: string
  constructor(profile: string) {
    this.dir = join(profile, 'speech-models')
  }
  private item(name: string) {
    const item = catalog.find((m) => m.name === name)
    if (!item) throw Error('Unknown model')
    return { ...item, file: join(this.dir, 'ggml-' + item.name + '.bin') }
  }
  list() {
    return catalog.map(({ name, mb }) => {
      let installed = false
      try {
        installed = lstatSync(this.dir).isDirectory() && lstatSync(this.item(name).file).isFile()
      } catch {
        /* optional model */
      }
      return { name, mb, installed }
    })
  }
  async verify(name: string, signal: AbortSignal) {
    const { file, hash, mb } = this.item(name)
    const stat = await lstat(file)
    if (!stat.isFile() || stat.size > mb * 1.05e6 || !(await lstat(this.dir)).isDirectory())
      throw Error('Invalid model')
    const digest = createHash('sha256')
    for await (const block of createReadStream(file, { signal })) digest.update(block)
    if (digest.digest('hex') !== hash) throw Error('Checksum')
    return file
  }
  async install(name: string, signal: AbortSignal, progress: (mb: number) => void) {
    const item = this.item(name)
    await mkdir(this.dir, { recursive: true })
    if (!(await lstat(this.dir)).isDirectory()) throw Error()
    const { bavail, bsize } = await statfs(this.dir)
    if (bavail * bsize < (item.mb + 100) * 1e6 || totalmem() < item.mb * 3e6)
      throw Error('Insufficient resources')
    const tmp = item.file + '.' + randomUUID() + '.part'
    const abort = AbortSignal.any([signal, AbortSignal.timeout(1800000)])
    let url = new URL('https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-' + name + '.bin')
    for (let i = 0; i < 5; i++) {
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.port ||
        !/(^|\.)(huggingface\.co|hf\.co)$/i.test(url.hostname)
      )
        throw Error('Invalid host')
      const res = await fetch(url, { signal: abort, credentials: 'omit', redirect: 'manual' })
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        await res.body?.cancel()
        url = new URL(res.headers.get('location') || '', url)
        continue
      }
      if (res.status !== 200 || !res.body) {
        await res.body?.cancel()
        throw Error('Download')
      }
      const reader = res.body.getReader()
      const digest = createHash('sha256')
      let bytes = 0,
        last = -1
      try {
        await pipeline(
          async function* () {
            for (;;) {
              const { done, value } = await reader.read()
              if (done) break
              if ((bytes += value.length) > item.mb * 1.05e6) throw Error('Size')
              digest.update(value)
              const mb = Math.floor(bytes / 1e6)
              if (mb !== last && mb % 4 === 0) {
                last = mb
                progress(mb)
              }
              yield value
            }
          },
          createWriteStream(tmp, { flags: 'wx', mode: 0o600 }),
          { signal: abort }
        )
        if (digest.digest('hex') !== item.hash) throw Error('Checksum')
        abort.throwIfAborted()
        await link(tmp, item.file)
      } finally {
        await reader.cancel().catch(() => {})
        await unlink(tmp).catch(() => {})
      }
      return
    }
    throw Error('Redirects')
  }
}
