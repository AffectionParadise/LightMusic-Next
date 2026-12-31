import { createHash } from 'node:crypto'
import { createReadStream, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { verifyDownload } from '../../src/main/downloads/downloadInspection'
import type { Job } from '../../src/shared/model'
import { downloadIdle } from '../helpers/download-idle'

const { parse, memory } = vi.hoisted(() => ({ parse: vi.fn(), memory: vi.fn() }))
vi.mock('music-metadata', () => ({ parseFile: parse, parseBuffer: memory }))
vi.mock('node:fs', async original => {
  const fs = await original<typeof import('node:fs')>()
  return { ...fs, createReadStream: vi.fn(fs.createReadStream) }
})
let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lm-verify-'))
  parse.mockReset()
  memory.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
  rmSync(dir, { recursive: true, force: true })
})

it.each([
  { bytes: 5, expected: 5, buffered: true },
  { bytes: 1048576, expected: 1048576, buffered: true },
  { bytes: 1048577, expected: 1048577, buffered: false },
  { bytes: 1048577, expected: 1048576, buffered: false },
  { bytes: 5, expected: 6, buffered: false }
])('只复用完整摘要块，实际 $bytes 字节，预期 $expected 字节', async ({ bytes, expected, buffered }) => {
  const path = join(dir, 'audio.part')
  const data = Buffer.alloc(bytes, 42)
  writeFileSync(path, data)
  const job = { kind: 'music', bytes: expected } as Job
  memory.mockResolvedValue({ format: { sampleRate: 44100 } })
  parse.mockResolvedValue({ format: { sampleRate: 48000 } })
  await verifyDownload(job, path, false, new AbortController().signal)
  expect(job.digest).toBe(createHash('sha256').update(data).digest('hex'))
  expect(job.sampleRate).toBe(buffered ? 44100 : 48000)
  expect(parse).toHaveBeenCalledTimes(buffered ? 0 : 1)
  expect(memory).toHaveBeenCalledTimes(buffered ? 1 : 0)
  if (buffered) {
    const [contents, info, options] = memory.mock.calls[0]
    expect(contents.equals(data)).toBe(true)
    expect(info).toEqual({ path, size: bytes })
    expect(options).toEqual({ skipCovers: true, duration: true })
  }
})

it('连续短读不能把末块当成整份音频，摘要仍覆盖全部字节', async () => {
  const fs = await vi.importActual<typeof import('node:fs')>('node:fs')
  vi.mocked(createReadStream).mockImplementationOnce(path => fs.createReadStream(path, { highWaterMark: 3 }))
  const path = join(dir, 'short.part')
  writeFileSync(path, 'abcdef')
  const job = { kind: 'music', bytes: 6 } as Job
  parse.mockResolvedValue({ format: { sampleRate: 48000 } })
  await verifyDownload(job, path, false, new AbortController().signal)
  expect(parse).toHaveBeenCalledOnce()
  expect(memory).not.toHaveBeenCalled()
  expect(job.digest).toBe(createHash('sha256').update('abcdef').digest('hex'))
})

it('从摘要块解析期间取消，不能写回格式或摘要', async () => {
  const path = join(dir, 'cancel.part')
  writeFileSync(path, 'abc')
  const job = { kind: 'music', bytes: 3 } as Job
  const control = new AbortController()
  memory.mockImplementationOnce(() => {
    control.abort()
    return { format: { sampleRate: 44100 } }
  })
  await expect(verifyDownload(job, path, false, control.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(job.sampleRate).toBeUndefined()
  expect(job.digest).toBeUndefined()
  expect(job.integrity).toBeUndefined()
})

it('只复用同一次测量，文件变动后重新取格式和整份摘要', async () => {
  const path = join(dir, 'audio.part')
  const job = { kind: 'music', sampleRate: 48000 } as Job
  writeFileSync(path, 'abc')
  await verifyDownload(job, path, true, new AbortController().signal)
  expect(parse).not.toHaveBeenCalled()
  expect(job.digest).toBe(createHash('sha256').update('abc').digest('hex'))
  writeFileSync(path, 'def')
  parse.mockResolvedValue({ format: { sampleRate: 44100 } })
  await verifyDownload(job, path, false, new AbortController().signal)
  expect(job.sampleRate).toBe(44100)
  expect(job.digest).toBe(createHash('sha256').update('def').digest('hex'))
})

it('不支持的容器仍有摘要，缺失文件和取消不发布部分测量结果', async () => {
  const path = join(dir, 'sample.part')
  const signal = new AbortController()
  const job = { kind: 'music' } as Job
  parse.mockResolvedValue({ format: { sampleRate: 48000 } })
  await expect(verifyDownload(job, path, false, signal.signal)).rejects.toMatchObject({ code: 'ENOENT' })
  expect(job.sampleRate).toBeUndefined()
  writeFileSync(path, 'data')
  parse.mockImplementationOnce(() => {
    signal.abort()
    return { format: { sampleRate: 44100 } }
  })
  await expect(verifyDownload(job, path, false, signal.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(job.integrity).toBeUndefined()
  expect(job.sampleRate).toBeUndefined()
  parse.mockRejectedValue(Error('unsupported'))
  await verifyDownload(job, path, false, new AbortController().signal)
  expect(job.integrity).toBe('ok')
})

it('按实际交还槽位的通知计时，后续微任务不占用下载时限', async () => {
  vi.useFakeTimers()
  const idle = downloadIdle()
  const queue = { running: new Map([['a', new AbortController()]]), shutdown: vi.fn() }
  const waiting = idle.wait(queue, () => '已完成')
  vi.advanceTimersByTime(999)
  queue.running.clear()
  idle.refresh()
  vi.advanceTimersByTime(2)
  await waiting
  expect(queue.shutdown).not.toHaveBeenCalled()
})

it('定时器尚未触发也拒绝超过一秒的完成通知', async () => {
  vi.useFakeTimers()
  const idle = downloadIdle()
  const queue = { running: new Map([['a', new AbortController()]]), shutdown: vi.fn() }
  const waiting = idle.wait(queue, () => '迟到的通知', performance.now() - 1001)
  queue.running.clear()
  idle.refresh()
  await expect(waiting).rejects.toThrow('迟到的通知')
})

it('超时仍报告原阶段，并立即停止本用例的任务', async () => {
  vi.useFakeTimers()
  const control = new AbortController()
  const queue = { running: new Map([['a', control]]), shutdown: () => control.abort() }
  const failed = expect(downloadIdle().wait(queue, () => control.signal.aborted ? '已取消' : 'verify'))
    .rejects.toThrow('下载等待超时 verify')
  vi.advanceTimersByTime(1000)
  await failed
  expect(control.signal.aborted).toBe(true)
})
