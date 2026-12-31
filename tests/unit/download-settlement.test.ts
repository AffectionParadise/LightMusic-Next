import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { link, lstat, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DownloadFile } from '../../src/main/downloads/downloadFiles'
import { Downloads } from '../../src/main/downloads/downloads'
import { TransferCheckpoint } from '../../src/main/downloads/transferCheckpoint'
import { Library } from '../../src/main/library/library'
import { deferred } from '../helpers/deferred'
import { downloadIdle } from '../helpers/download-idle'

vi.mock('electron', () => ({ dialog: {}, shell: {} }))
vi.mock('node:fs/promises', async original => {
  const fs = await original<typeof import('node:fs/promises')>()
  return { ...fs, link: vi.fn(fs.link), lstat: vi.fn(fs.lstat), unlink: vi.fn(fs.unlink) }
})
let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lm-download-settle-'))
  vi.clearAllMocks()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  rmSync(dir, { recursive: true, force: true })
})

it('同一任务只清理一次空断点，新保存的前缀仍要重新读盘核验', async () => {
  const checkpoint = new TransferCheckpoint(dir, 'x')
  expect(await checkpoint.range()).toBeNull()
  expect(await checkpoint.range()).toBeNull()
  expect(lstat).toHaveBeenCalledTimes(1)
  expect(unlink).toHaveBeenCalledTimes(1)
  const temp = join(dir, 'recording')
  writeFileSync(temp, 'abc')
  const response = new Response(null, { headers: { etag: '"recording"' } })
  expect(await checkpoint.save(temp, response, 'KW', 9)).toBe(3)
  expect(await checkpoint.range()).toBe('bytes=3-')
  expect(checkpoint.matches('KW')).toBe(true)
  expect(checkpoint.matches('NC')).toBe(false)
  await checkpoint.clear()
  expect(await checkpoint.range()).toBeNull()
  expect(checkpoint.matches('KW')).toBe(false)
})

it.each([true, false])('硬链接不可用时，复制发布前再次核对取消状态 %s', async cancel => {
  const file = new DownloadFile(dir)
  const target = join(dir, 'track.mp3')
  const control = new AbortController()
  await file.write(Buffer.from('abc'), control.signal)
  vi.mocked(link).mockImplementationOnce(async () => {
    if (cancel) control.abort()
    throw Object.assign(Error('unsupported'), { code: 'ENOTSUP' })
  })
  const publish = file.publish(target, control.signal)
  if (cancel) {
    await expect(publish).rejects.toMatchObject({ name: 'AbortError' })
    await expect(lstat(target)).rejects.toMatchObject({ code: 'ENOENT' })
  } else {
    await publish
    expect(readFileSync(target, 'utf8')).toBe('abc')
    await expect(file.publish(target, control.signal)).rejects.toMatchObject({ code: 'EEXIST' })
  }
  await file.clear()
  await expect(lstat(file.path)).rejects.toMatchObject({ code: 'ENOENT' })
})

it('关闭时立即取消，等最后一个任务清理完才交还目录，重复关闭不重启任务', async () => {
  const lib = new Library(dir)
  lib.folder = dir
  lib.data.a = { id: 'a', title: 'a', artist: '', album: '', duration: 1, format: 'NC', source: 'NC', remote: { id: 1 } }
  const queue = new Downloads(lib, vi.fn())
  const started = deferred<void>(), release = deferred<void>()
  vi.spyOn(DownloadFile.prototype, 'clear').mockImplementationOnce(() => {
    started.resolve()
    return release.promise
  })
  queue.add('a')
  const signal = queue.running.get('a')!.signal
  const complete = vi.fn()
  const first = Promise.resolve(queue.shutdown()).then(complete)
  const second = Promise.resolve(queue.shutdown()).then(complete)
  try {
    expect(signal.aborted).toBe(true)
    await started.promise
    expect(complete).not.toHaveBeenCalled()
    expect(queue.running.size).toBe(1)
  } finally {
    release.resolve()
    await Promise.all([first, second])
    await lib.finish()
  }
  expect(queue.running.size).toBe(0)
  expect(complete).toHaveBeenCalledTimes(2)
})

it('一秒到期即取消并记下原阶段，清理期间的迟到完成不能改判成功', async () => {
  vi.useFakeTimers()
  const release = deferred<void>()
  const idle = downloadIdle()
  const queue = { running: new Map([['x', new AbortController()]]), shutdown: vi.fn(() => release.promise) }
  const failed = vi.fn()
  const done = idle.wait(queue, () => 'publish').catch(failed)
  await vi.advanceTimersByTimeAsync(999)
  expect(queue.shutdown).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(queue.shutdown).toHaveBeenCalledOnce()
  expect(failed).not.toHaveBeenCalled()
  queue.running.clear()
  idle.refresh()
  release.resolve()
  await done
  expect(failed).toHaveBeenCalledWith(Error('下载等待超时 publish'))
})
