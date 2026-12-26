import { createHash, randomUUID } from 'node:crypto'
import { readFile, mkdir, lstat, open, link, unlink, writeFile, rename } from 'node:fs/promises'
import { basename, isAbsolute, join } from 'node:path'
import { readFileSync } from 'node:fs'
import type { State, Prefs } from '../../shared/model'
import { validMixMirror } from '../../core/autoMix'
import { downloadStems } from './downloadStems'
import { files, verified } from '../../services/mixCatalog'

const sources = [
  'musetric/beat-this-onnx',
  'aaatmy/skey-onnx',
  'Blane187/all_public_uvr_models',
  'musetric/beat-this-onnx'
]

// Only fixed, user-selected assets. Never overwrite a manually installed model.
export class MixInstaller {
  private job?: AbortController
  private triedNeural = false

  // One opt-in attempt per enabled session. Cancel, failure and manual
  // removal must not be undone by the next track or inventory refresh.
  ensureNeural(p: Prefs, inventory?: number[]) {
    if (p.transition !== 'automix' || !p.mixStems || !p.mixNeural || !p.mixNeuralAuto) {
      this.triedNeural = false
      return
    }
    if (this.triedNeural || p.mixSuspend || this.job || !inventory) return
    this.triedNeural = true
    if (inventory[4] === 0) void this.install(p, p.mixMirror, 4)
  }
  private folder = ''
  constructor(
    private profile: string,
    private report: (s: State['mixInstall']) => void,
    private request: typeof fetch = fetch,
    private native = false
  ) {
    try {
      const dir = JSON.parse(readFileSync(join(profile, 'automix-folder.json'), 'utf8'))
      if (
        typeof dir === 'string' &&
        dir &&
        isAbsolute(dir) &&
        !dir.startsWith('\\') &&
        !dir.startsWith('//')
      )
        this.folder = dir
    } catch {
      /* First run or unavailable preference. */
    }
  }
  get dir() {
    return this.folder || join(this.profile, 'AutoMix')
  }
  get name() {
    return this.folder ? basename(this.folder) : undefined
  }
  async choose(path: string) {
    if (
      this.job ||
      (path &&
        (!isAbsolute(path) ||
          path.startsWith('\\') ||
          path.startsWith('//') ||
          !(await lstat(path)).isDirectory()))
    )
      return false
    const tmp = join(this.profile, randomUUID() + '.part')
    await writeFile(tmp, JSON.stringify(path), { flag: 'wx' })
    try {
      await rename(tmp, join(this.profile, 'automix-folder.json'))
    } catch (e) {
      await unlink(tmp).catch(() => {})
      throw e
    }
    this.folder = path
    this.report(undefined)
    return true
  }
  async inventory() {
    const dir = this.dir
    return Promise.all(
      files.slice(0, this.native ? 6 : 5).map(async ([name, size]) => {
        const stat = await lstat(join(dir, name)).catch(() => undefined)
        return !stat ? 0 : stat.isFile() && stat.size === size ? size : -1
      })
    )
  }
  async present() {
    const sizes = await this.inventory()
    return files.flatMap(([name], index) => (sizes[index] > 0 ? [join(this.dir, name)] : []))
  }
  async remove(index: 0 | 1 | 2 | 4 | 5, dir: string, trash: (path: string) => Promise<void>) {
    if (this.job || dir !== this.dir || (index === 5 && !this.native)) return false
    const job = (this.job = new AbortController())
    try {
      if (!(await lstat(dir)).isDirectory()) return false
      const sizes = await this.inventory()
      // The filter bank belongs to both beat backends. Keep it while either model remains.
      const bank = (index === 0 && !sizes[5]) || (index === 5 && !sizes[0])
      const indexes = (bank ? [index, 3] : [index]).filter((i) => sizes[i])
      // Refuse to trash unrelated or edited files, even after confirmation.
      for (const i of indexes) await verified(dir, i)
      for (const i of indexes) {
        job.signal.throwIfAborted()
        await trash(join(dir, files[i][0]))
      }
      this.report(undefined)
      return true
    } catch {
      return false
    } finally {
      this.job = undefined
    }
  }
  async importFiles(paths: string[]) {
    if (this.job || !paths.length) return
    const job = (this.job = new AbortController())
    const dir = this.dir
    const status: NonNullable<State['mixInstall']> = {
      state: 'downloading',
      file: '',
      received: 0,
      total: 1
    }
    try {
      await mkdir(dir, { recursive: true })
      for (const path of paths) {
        job.signal.throwIfAborted()
        // Match by size and digest so the user's filename is never a destination.
        const info = await lstat(path)
        const entry = files.find(([, size]) => size === info.size)
        if (!info.isFile() || !entry || (!this.native && entry === files[5])) throw Error('Unknown model')
        const [name, size, sha] = entry
        status.file = name
        status.total = size
        this.report({ ...status })
        const data = await readFile(path, { signal: job.signal })
        if (data.length !== size || createHash('sha256').update(data).digest('hex') !== sha)
          throw Error('Bad model')
        const target = join(dir, name)
        if (await lstat(target).catch(() => undefined)) {
          await verified(dir, files.indexOf(entry))
          continue
        }
        const tmp = join(dir, randomUUID() + '.part')
        try {
          await writeFile(tmp, data, { flag: 'wx', signal: job.signal })
          job.signal.throwIfAborted()
          await link(tmp, target)
        } finally {
          await unlink(tmp).catch(() => {})
        }
      }
      this.report({ ...status, received: status.total, state: 'done' })
    } catch {
      this.report(job.signal.aborted ? undefined : { ...status, state: 'invalid' })
    } finally {
      this.job = undefined
    }
  }
  cancel() {
    this.job?.abort()
  }
  async install(p: Prefs, mirror: boolean | string, model?: 0 | 1 | 2 | 4 | 5) {
    if (this.job || (model === 5 && !this.native)) return
    if (typeof mirror === 'string' && !validMixMirror(mirror)) return
    const indexes =
      model != null
        ? model === 0 || model === 5
          ? [model, 3]
          : [model]
        : [
            p.mixBeatModel,
            p.mixKeyModel,
            p.mixVocalModel,
            p.mixBeatModel,
            p.mixStems && p.mixNeural
          ].flatMap((enabled, i) => (enabled ? [i] : []))
    if (!indexes.length) return
    this.report(undefined)
    const job = (this.job = new AbortController())
    const dir = this.dir
    let status: NonNullable<State['mixInstall']> = { state: 'downloading', received: 0, total: 0, file: '' }
    try {
      await mkdir(dir, { recursive: true })
      if (!(await lstat(dir)).isDirectory()) throw Error('Directory')
      for (const i of indexes) {
        job.signal.throwIfAborted()
        const [name, size, sha] = files[i]
        const target = join(dir, name)
        status = { state: 'downloading', received: 0, total: size, file: name }
        this.report(status)
        if (await lstat(target).catch(() => undefined)) {
          try {
            await verified(dir, i)
          } catch {
            this.report({ ...status, state: 'invalid' })
            return
          }
          continue
        }
        const tmp = join(dir, randomUUID() + '.part')
        const signal = AbortSignal.any([job.signal, AbortSignal.timeout(i >= 4 ? 3600000 : 600000)])
        if (i === 4 || i === 5) {
          const start = Date.now()
          let last = start
          try {
            await downloadStems(tmp, mirror, this.request, signal, (received) => {
              status.received = received
              if (Date.now() - last > 500) {
                last = Date.now()
                this.report({ ...status, speed: (received * 1000) / (last - start) })
              }
            }, i)
            signal.throwIfAborted()
            await link(tmp, target)
          } finally {
            await unlink(tmp).catch(() => {})
          }
          continue
        }
        const response = await this.request(
          (typeof mirror === 'string'
            ? mirror
            : mirror
              ? 'https://hf-mirror.com'
              : 'https://huggingface.co') +
            '/' +
            sources[i] +
            '/resolve/main/' +
            name,
          { signal, credentials: 'omit' }
        )
        if (
          response.status !== 200 ||
          !response.body ||
          (response.url && new URL(response.url).protocol !== 'https:')
        )
          throw Error('Model download')
        const file = await open(tmp, 'wx')
        try {
          const hash = createHash('sha256')
          const start = Date.now()
          let last = start
          try {
            const reader = response.body.getReader()
            for (;;) {
              const { done, value } = await reader.read()
              if (done) break
              signal.throwIfAborted()
              status.received += value.byteLength
              if (status.received > size) throw Error('Length')
              hash.update(value)
              await file.writeFile(value)
              if (Date.now() - last > 500) {
                last = Date.now()
                this.report({ ...status, speed: (status.received * 1000) / (last - start) })
              }
            }
          } finally {
            await file.close()
          }
          signal.throwIfAborted()
          if (status.received !== size || hash.digest('hex') !== sha) throw Error('Integrity')
          await link(tmp, target)
        } finally {
          await unlink(tmp).catch(() => {})
        }
      }
      this.report({ ...status, state: 'done' })
    } catch {
      const aborted = job.signal.aborted
      job.abort()
      this.report(aborted ? undefined : { ...status, state: 'error' })
    } finally {
      this.job = undefined
    }
  }
}
