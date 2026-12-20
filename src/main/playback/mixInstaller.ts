import { createHash, randomUUID } from 'node:crypto'
import { mkdir, lstat, open, link, unlink, writeFile, rename } from 'node:fs/promises'
import { basename, isAbsolute, join } from 'node:path'
import { readFileSync } from 'node:fs'
import type { State, Prefs } from '../../shared/model'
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
  private folder = ''
  constructor(
    private profile: string,
    private report: (s: State['mixInstall']) => void,
    private request: typeof fetch = fetch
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
  cancel() {
    this.job?.abort()
  }
  async install(p: Prefs, mirror: boolean) {
    if (this.job) return
    const indexes = [p.mixBeatModel, p.mixKeyModel, p.mixVocalModel, p.mixBeatModel].flatMap(
      (enabled, i) => (enabled ? [i] : [])
    )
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
        const signal = AbortSignal.any([job.signal, AbortSignal.timeout(600000)])
        const response = await this.request(
          'https://' +
            (mirror ? 'hf-mirror.com' : 'huggingface.co') +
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
          let last = 0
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
                this.report({ ...status })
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
