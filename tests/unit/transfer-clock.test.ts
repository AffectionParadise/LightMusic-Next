import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { transfer } from '../../src/main/downloads/downloadTransfer'
import { TransferCheckpoint } from '../../src/main/downloads/transferCheckpoint'
import { DownloadFile } from '../../src/main/downloads/downloadFiles'
import { LivePauses } from '../../src/main/downloads/livePauses'
import { Bandwidth } from '../../src/main/downloads/transferPolicy'
import { empty, type Job, type Local } from '../../src/shared/model'

const clock = vi.hoisted(() => ({ stage: '', control: new AbortController() }))
const delay = () => vi.advanceTimersByTime(1100)
vi.mock('../../src/services/media/onlineStream', () => ({
  stream: async (_track: Local, _range: string | null, signal: AbortSignal) => {
    if (clock.stage === 'network') delay()
    signal.throwIfAborted()
    return new Response('ID3-fixture', { headers: { 'content-type': 'audio/mpeg', 'content-length': '11' } })
  }
}))
vi.mock('../../src/services/media/responseStream', () => ({
  deliveredSource: () => 'KW',
  expectedDuration: () => 10
}))
vi.mock('../../src/services/media/mediaInspection', async original => ({
  ...(await original<typeof import('../../src/services/media/mediaInspection')>()),
  qualityLabel: () => 'MP3'
}))
vi.mock('music-metadata', () => ({
  parseFile: async () => {
    if (clock.stage === 'measure') delay()
    if (clock.stage === 'cancel') clock.control.abort()
    return { format: { duration: clock.stage === 'short' ? 2 : 10 } }
  }
}))

let dir: string
beforeEach(() => {
  dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'lm-transfer-clock-')))
  clock.control = new AbortController()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
})

it.each(['prefix', 'measure', 'write', 'network', 'cancel', 'short'])(
  '下载空闲计时区分实际网络与本地阶段 %s',
  async stage => {
    clock.stage = stage
    const job: Job = { id: 'a', kind: 'music', state: '下载中', title: 'a', bytes: 0, total: 0 }
    const track: Local = { id: 'a', source: 'KW', title: 'a', artist: '', album: '', format: 'KW', duration: 10, remote: { id: '1' } }
    const file = new DownloadFile(dir)
    const bandwidth = new Bandwidth(() => 0)
    if (stage === 'prefix') vi.spyOn(TransferCheckpoint.prototype, 'range').mockImplementationOnce(async () => {
      delay()
      return null
    })
    if (stage === 'write') vi.spyOn(bandwidth, 'take').mockImplementationOnce(async () => { delay() })
    const pending = transfer(track, {
      job, file, prefs: { ...empty().prefs, mediaTimeout: 1 }, signal: clock.control.signal,
      refresh: () => {}, bandwidth, live: new LivePauses(() => {}, () => {}), checkpoint: new TransferCheckpoint(dir, job.id)
    })
    if (stage === 'network') await expect(pending).rejects.toMatchObject({ name: 'TimeoutError' })
    else if (stage === 'cancel') await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    else if (stage === 'short') await expect(pending).rejects.toMatchObject({ detail: 'audio-download' })
    else {
      await expect(pending).resolves.toMatchObject({ ext: '.mp3', format: { duration: 10 } })
      expect(readFileSync(file.path, 'utf8')).toBe('ID3-fixture')
    }
    expect(vi.getTimerCount()).toBe(0)
  }
)
