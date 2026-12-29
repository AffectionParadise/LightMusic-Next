import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { dialog } from 'electron'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Library } from '../../src/main/library/library'
import { Downloads } from '../../src/main/downloads/downloads'
import { verifyFile } from '../../src/main/downloads/downloadRecords'
import * as policy from '../../src/main/downloads/transferPolicy'
import type { Job } from '../../src/shared/model'

vi.mock('electron', () => ({ dialog: { showOpenDialog: vi.fn() }, shell: {} }))
let lib: Library, queue: Downloads, dir: string, job: Job
const refresh = vi.fn()
const answer = (name: string) => ({ canceled: false, filePaths: [join(dir, name)] })
function pending<T>() {
  let release!: (value: T) => void
  const result = new Promise<T>((resolve) => { release = resolve })
  return { result, release }
}

beforeEach(() => {
  dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'lm-record-')))
  for (const name of ['first.mp3', 'second.mp3']) writeFileSync(join(dir, name), 'ID3-aaa')
  lib = new Library(dir)
  queue = new Downloads(lib, refresh)
  job = { id: 'x', title: 'x', state: '已完成', kind: 'music', bytes: 7, total: 7, fileName: 'first.mp3' }
  lib.s.jobs = [job]
  refresh.mockClear()
})
afterEach(() => {
  queue.shutdown()
  vi.restoreAllMocks()
  vi.mocked(dialog.showOpenDialog).mockReset()
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
})

it('只让后打开的重新关联窗口发布结果', async () => {
  const first = pending<ReturnType<typeof answer>>()
  vi.mocked(dialog.showOpenDialog).mockReturnValueOnce(first.result).mockResolvedValueOnce(answer('second.mp3'))
  const request = queue.relink(job.id)
  await queue.relink(job.id)
  first.release(answer('first.mp3'))
  await request
  expect(lib.published.x).toBe(join(dir, 'second.mp3'))
  expect(refresh).toHaveBeenCalledTimes(1)
})

it('退出后文件选择器迟到不能恢复文件关联', async () => {
  vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce(answer('first.mp3'))
  const request = queue.relink(job.id)
  queue.shutdown()
  await request
  expect(lib.published.x).toBeUndefined()
  expect(refresh).not.toHaveBeenCalled()
})

it('摘要完成前文件关联被替换时不泄露上一份文件的测量值', async () => {
  const digest = pending<string>()
  const started = pending<void>()
  vi.spyOn(policy, 'checksum').mockImplementationOnce(() => {
    started.release()
    return digest.result
  })
  lib.published.x = join(dir, 'first.mp3')
  const check = verifyFile(lib, job)
  await started.result
  lib.published.x = join(dir, 'second.mp3')
  job.fileName = 'second.mp3'
  digest.release('a'.repeat(64))
  expect(await check).toBe(false)
  expect(job.digest).toBeUndefined()
})

it('关闭后拒绝新的队列请求', async () => {
  lib.data.a = { id: 'a', title: 'a', artist: '', album: '', duration: 1, format: 'NC', source: 'NC', remote: { id: 1 } }
  queue.shutdown()
  expect(queue.add('a')).toBeUndefined()
  expect(lib.s.jobs).toEqual([job])
})
