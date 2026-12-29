import { randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MovieExport } from '../../src/main/playback/movieExport'
import { AlphaMovie } from '../../src/services/media/alphaMovie'

let directory: string
let job: MovieExport
const token = randomUUID()
const start = {
  type: 'start', token, session: 1, audio: 'none',
  format: { width: 1280, height: 720, fps: 24, frames: 1 }
}
const pick = async () => join(directory, 'result.mov')

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'lightmusic-movie-owner-'))
  job = new MovieExport()
})

afterEach(async () => {
  await job.cancel()
  vi.restoreAllMocks()
  rmSync(directory, { recursive: true, force: true, maxRetries: 3 })
})

it('ignores a late picker error after a cancelled export reuses its token and session', async () => {
  let reject!: (error: Error) => void
  const pending = new Promise<string>((_, fail) => { reject = fail })
  const previous = job.handle(start, 1, () => pending)
  await job.cancel()
  expect(await job.handle(start, 1, pick)).toBe('ok')
  reject(Error('旧文件选择器已关闭'))
  expect(await previous).toBe('cancel')
  const frame = { type: 'append', token, index: 0, top: 0, rgba: new Uint8Array(1280 * 4) }
  expect(await job.handle(frame, 1, pick)).toBe('ok')
  expect(await job.handle({ type: 'finish', token }, 1, pick)).toBe('ok')
  expect(readdirSync(directory)).toEqual(['result.mov'])
})

it('releases the movie only once when window cleanup and a cancel command overlap', async () => {
  const cancel = vi.spyOn(AlphaMovie.prototype, 'cancel')
  expect(await job.handle(start, 1, pick)).toBe('ok')
  const request = job.handle({ type: 'cancel', token }, 1, pick)
  await Promise.all([request, job.cancel()])
  expect(await request).toBe('cancel')
  expect(cancel).toHaveBeenCalledTimes(1)
  expect(readdirSync(directory)).toEqual([])
})

it('waits for a pending write before releasing the handles and opening the next export', async () => {
  let finish!: () => void
  const write = new Promise<void>((resolve) => { finish = resolve })
  const release = vi.spyOn(AlphaMovie.prototype, 'cancel')
  vi.spyOn(AlphaMovie.prototype, 'append').mockReturnValueOnce(write)
  expect(await job.handle(start, 1, pick)).toBe('ok')
  const frame = { type: 'append', token, index: 0, top: 0, rgba: new Uint8Array(1280 * 4) }
  const append = job.handle(frame, 1, pick)
  const first = job.cancel()
  const second = job.cancel()
  try {
    expect(await job.handle(start, 1, pick)).toBe('error')
    expect(release).not.toHaveBeenCalled()
  } finally {
    finish()
  }
  expect(await append).toBe('cancel')
  await Promise.all([first, second])
  expect(release).toHaveBeenCalledTimes(1)
  expect(readdirSync(directory)).toEqual([])
  expect(await job.handle(start, 1, pick)).toBe('ok')
})
