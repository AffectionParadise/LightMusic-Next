import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { verifyDownload } from '../../src/main/downloads/downloadInspection'
import type { Job } from '../../src/shared/model'
import { downloadIdle } from '../helpers/download-idle'

const parse = vi.hoisted(() => vi.fn())
vi.mock('music-metadata', () => ({ parseFile: parse }))
let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lm-verify-'))
  parse.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
  rmSync(dir, { recursive: true, force: true })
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
