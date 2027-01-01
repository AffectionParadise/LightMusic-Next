import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { MixInstaller } from '../../src/main/playback/mixInstaller'
import { defaults, type State } from '../../src/shared/model'
import { files } from '../../src/services/analysis/mixCatalog'

vi.mock('../../src/services/analysis/mixCatalog', async (original) => {
  const api = await original<typeof import('../../src/services/analysis/mixCatalog')>()
  const bytes = Buffer.alloc(4 * 1024 * 1024 + 3, 85)
  bytes[bytes.length - 1] = 77
  return {
    ...api,
    files: [
      ...api.files.slice(0, 4),
      [api.files[4][0], bytes.length, createHash('sha256').update(bytes).digest('hex')]
    ]
  }
})

const [name, size] = files[4]
const bytes = Buffer.alloc(size, 85)
bytes[size - 1] = 77
const settings = {
  ...defaults,
  transition: 'automix',
  mixStems: true,
  mixNeural: true,
  mixNeuralAuto: true,
  mixBeatModel: false,
  mixVocalModel: false,
  mixKeyModel: false
}
const dirs: string[] = []
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true })
})
async function fixture(request: typeof fetch) {
  const dir = await mkdtemp(join(tmpdir(), 'mix-transfer-'))
  dirs.push(dir)
  const statuses: State['mixInstall'][] = []
  const inst = new MixInstaller(dir, (x) => statuses.push(x), request)
  return { inst, statuses, target: join(inst.dir, name) }
}

async function ensureOnce(inst: MixInstaller, missing: number[]) {
  // 自动入口不返回任务。等待 install 完成，避免轮询漏掉截止前的清理和状态回报。
  const install = vi.spyOn(inst, 'install')
  inst.ensureNeural(settings, missing)
  const began = performance.now()
  const deadline = setTimeout(() => inst.cancel(), 1000)
  try {
    inst.ensureNeural(settings, missing)
    expect(install).toHaveBeenCalledTimes(1)
    await install.mock.results[0].value
    expect(performance.now() - began).toBeLessThanOrEqual(1000)
    return install
  } finally {
    clearTimeout(deadline)
  }
}

it('opts in once, resumes the exact missing range and validates the reassembled model', async () => {
  const ranges: string[] = []
  const { inst, statuses, target } = await fixture(async (url, init) => {
    expect(String(url)).toBe(
      'https://github.com/chthollyphile/folia-major/releases/download/models-v1/' + name
    )
    expect(init?.credentials).toBe('omit')
    const range = new Headers(init?.headers).get('range')!
    ranges.push(range)
    const [start, end] = range.slice(6).split('-').map(Number)
    const data = bytes.subarray(start, start === 0 ? 111 : end + 1)
    return new Response(data, {
      status: 206,
      headers: { 'content-range': 'bytes ' + start + '-' + end + '/' + size }
    })
  })
  const missing = await inst.inventory()
  for (const patch of [
    { mixNeuralAuto: false },
    { mixNeural: false },
    { transition: 'gapless' },
    { mixSuspend: true },
    { mixStems: false }
  ])
    inst.ensureNeural({ ...settings, ...patch }, missing)
  inst.ensureNeural(settings, [0, 0, 0, 0, -1])
  expect(statuses).toHaveLength(0)
  inst.ensureNeural({ ...settings, mixNeuralAuto: false }, missing)
  await ensureOnce(inst, missing)
  expect(statuses.at(-1)?.state).toBe('done')
  expect(ranges.sort()).toEqual([
    'bytes=0-2097151',
    'bytes=111-2097151',
    'bytes=2097152-4194303',
    'bytes=4194304-4194306'
  ])
  expect((await readFile(target)).equals(bytes)).toBe(true)
  expect(await readdir(inst.dir)).toEqual([name])
})

it('uses the official release API if the default download host fails', async () => {
  let calls = 0
  const { inst, statuses } = await fixture(async (url, init) => {
    if (!calls++) throw Error('timeout')
    const endpoint = new URL(String(url))
    expect(endpoint.origin).toBe('https://api.github.com')
    expect(endpoint.pathname).toBe('/repos/chthollyphile/folia-major/releases/assets/650988943')
    expect(new Headers(init?.headers).get('accept')).toBe('application/octet-stream')
    return new Response(bytes)
  })
  await inst.install(settings, true, 4)
  expect(calls).toBe(2)
  expect(statuses.at(-1)?.state).toBe('done')
})

it('supports full responses on custom mirrors and includes stems in the batch', async () => {
  const { inst, statuses } = await fixture(async (url) => {
    expect(String(url)).toBe('https://models.example.org/HUAI4236/folia-models/resolve/main/' + name)
    return new Response(bytes)
  })
  await inst.install(settings, 'https://models.example.org')
  expect(statuses.at(-1)).toMatchObject({ state: 'done', received: size })
  expect((await inst.inventory())[4]).toBe(size)
})

it.each(['wrong hash', 'overflow', 'wrong range', 'network'])(
  'rejects %s, cleans up and avoids a retry loop',
  async (reason) => {
    const request = vi.fn(async () => {
      if (reason === 'network') throw Error('offline')
      if (reason === 'wrong range')
        return new Response(bytes, { status: 206, headers: { 'content-range': 'bytes 1-3/4' } })
      return new Response(Buffer.alloc(size + Number(reason === 'overflow')))
    })
    const { inst, statuses } = await fixture(request)
    const missing = await inst.inventory()
    const install = await ensureOnce(inst, missing)
    expect(statuses.at(-1)?.state).toBe('error')
    const attempts = request.mock.calls.length
    inst.ensureNeural(settings, missing)
    expect(install).toHaveBeenCalledTimes(1)
    expect(statuses.at(-1)?.state).toBe('error')
    expect(request.mock.calls.length).toBe(attempts)
    expect(await readdir(inst.dir)).toEqual([])
  }
)

it('cancels a pending request, and never replaces a user file', async () => {
  let start!: () => void
  const started = new Promise<void>((ok) => {
    start = ok
  })
  const { inst, statuses, target } = await fixture(
    (_url, init) =>
      new Promise((_, fail) => {
        init?.signal?.addEventListener('abort', () => fail(Error('cancelled')))
        start()
      })
  )
  const job = inst.install(settings, false, 4)
  await started
  inst.cancel()
  await job
  expect(statuses.at(-1)).toBeUndefined()
  expect(await readdir(inst.dir)).toEqual([])
  await writeFile(target, 'kept')
  await inst.install(settings, false, 4)
  expect(statuses.at(-1)?.state).toBe('invalid')
  expect(await readFile(target, 'utf8')).toBe('kept')
})
