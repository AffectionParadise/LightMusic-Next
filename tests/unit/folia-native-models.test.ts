import { createHash } from 'node:crypto'
import { mkdtempDisposableSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { MixInstaller } from '../../src/main/playback/mixInstaller'
import { defaults } from '../../src/shared/model'
import { files } from '../../src/services/analysis/mixCatalog'

vi.mock('../../src/services/analysis/mixCatalog', async original => {
  const real = await original<typeof import('../../src/services/analysis/mixCatalog')>()
  const files = real.files.map(([name], i) => {
    const bytes = Buffer.alloc(i + 1, i)
    return [name, bytes.length, createHash('sha256').update(bytes).digest('hex')] as const
  })
  return { files, verified: async (dir: string, index: number) => {
    const [name, , hash] = files[index]
    const bytes = readFileSync(join(dir, name))
    if (createHash('sha256').update(bytes).digest('hex') !== hash) throw Error('Modified file')
    return bytes
  } }
})

it('only exposes native beat weights in a native build and retries the correct official asset', async () => {
  const tmp = mkdtempDisposableSync(join(tmpdir(), 'lm-beats-'))
  try {
    const urls: string[] = []
    const request: typeof fetch = async (url, options) => {
      expect(options?.credentials).toBe('omit')
      urls.push(String(url))
      if (urls.length === 1) throw Error('Release redirect failed')
      if (urls.length === 2) return new Response(Buffer.alloc(6, 5))
      return new Response(Buffer.alloc(4, 3))
    }
    const standard = new MixInstaller(tmp.path, () => {}, request)
    expect(await standard.inventory()).toHaveLength(5)
    await standard.install(defaults, true, 5)
    expect(urls).toEqual([])
    const native = new MixInstaller(tmp.path, () => {}, request, true)
    await native.install(defaults, true, 5)
    expect(urls[0]).toMatch(/models-v1\/beat_this-wgsl\.bin$/)
    expect(urls[1]).toMatch(/releases\/assets\/650988936$/)
    expect(urls[2]).toMatch(/mel-filterbank\.bin$/)
    expect(await native.inventory()).toEqual([0, 0, 0, 4, 0, 6])
  } finally { tmp.remove() }
})

it.each([0, 5] as const)('removing beat model %i preserves the filter bank needed by the other backend', async first => {
  const tmp = mkdtempDisposableSync(join(tmpdir(), 'lm-beats-'))
  try {
    const native = new MixInstaller(tmp.path, () => {}, fetch, true)
    const paths = [0, 3, 5].map(i => {
      const file = join(tmp.path, 'input-' + i)
      writeFileSync(file, Buffer.alloc(i + 1, i))
      return file
    })
    await native.importFiles(paths)
    const removed: string[] = []
    const trash = async (path: string) => { removed.push(basename(path)); rmSync(path) }
    const last = first === 0 ? 5 : 0
    expect(await native.remove(first, native.dir, trash)).toBe(true)
    expect(removed).toEqual([files[first][0]])
    expect((await native.inventory())[3]).toBe(4)
    const bank = join(native.dir, files[3][0])
    writeFileSync(bank, Buffer.alloc(4, 7))
    expect(await native.remove(last, native.dir, trash)).toBe(false)
    expect(removed).toHaveLength(1)
    writeFileSync(bank, Buffer.alloc(4, 3))
    expect(await native.remove(last, native.dir, trash)).toBe(true)
    expect(readdirSync(native.dir)).toEqual([])
  } finally { tmp.remove() }
})
