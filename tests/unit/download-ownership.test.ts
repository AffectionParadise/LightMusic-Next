import { deferred } from '../helpers/deferred'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { dialog } from 'electron'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Library } from '../../src/main/library/library'
import { Downloads } from '../../src/main/downloads/downloads'
import { verifyFile } from '../../src/main/downloads/downloadRecords'
import * as policy from '../../src/main/downloads/downloadInspection'
import type { Job } from '../../src/shared/model'

vi.mock('electron', () => ({ dialog: { showOpenDialog: vi.fn() }, shell: {} }))
let lib: Library, queue: Downloads, dir: string, job: Job
const refresh = vi.fn()
const answer = (name: string) => ({ canceled: false, filePaths: [join(dir, name)] })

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
  const first = deferred<ReturnType<typeof answer>>()
  vi.mocked(dialog.showOpenDialog).mockReturnValueOnce(first.promise).mockResolvedValueOnce(answer('second.mp3'))
  const request = queue.relink(job.id)
  await queue.relink(job.id)
  first.resolve(answer('first.mp3'))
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
  const digest = deferred<string>()
  const started = deferred<void>()
  vi.spyOn(policy, 'checksum').mockImplementationOnce(() => {
    started.resolve()
    return digest.promise
  })
  lib.published.x = join(dir, 'first.mp3')
  const check = verifyFile(lib, job)
  await started.promise
  lib.published.x = join(dir, 'second.mp3')
  job.fileName = 'second.mp3'
  digest.resolve('a'.repeat(64))
  expect(await check).toBe(false)
  expect(job.digest).toBeUndefined()
})

it('关闭后拒绝新的队列请求', async () => {
  lib.data.a = { id: 'a', title: 'a', artist: '', album: '', duration: 1, format: 'NC', source: 'NC', remote: { id: 1 } }
  queue.shutdown()
  expect(queue.add('a')).toBeUndefined()
  expect(lib.s.jobs).toEqual([job])
})

it('旧选区不能中止或更改同编号的后发下载', () => {
  const previous: Job = { ...job, fileName: undefined, state: '下载中' }
  const current = { ...previous }
  const control = new AbortController()
  lib.s.jobs = [current]
  queue.running.set(current.id, control)
  queue.hold([previous], true)
  expect(control.signal.aborted).toBe(false)
  expect(previous.busy).toBeUndefined()
  expect(current.state).toBe('下载中')
})

it('关闭后的清理或暂停命令不再修改保留的任务', () => {
  queue.shutdown()
  queue.clearFinished()
  expect(lib.s.jobs).toEqual([job])
  job.fileName = undefined
  job.state = '等待中'
  queue.hold([job])
  expect(job.state).toBe('等待中')
})

it('从等待队列改为定时下载时，不能在写入计划前先启动', async () => {
  const at = Date.now() + 60000
  job.state = '等待中'
  delete job.fileName
  const calls = vi.spyOn(queue, 'pump')
  await queue.operations({ type: 'downloadCenter', operation: 'schedule', at, jobIds: [job.id] })
  expect(calls).toHaveBeenCalledOnce()
  expect(queue.running.size).toBe(0)
  expect(job).toMatchObject({ state: '等待中', startAt: at })
  expect(job.attempts).toBeUndefined()
})
