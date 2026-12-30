import { deferred } from '../helpers/deferred'
import { beforeEach, expect, it, vi } from 'vitest'
import { empty, type Local } from '../../src/shared/model'
import { createCommandRouter } from '../../src/main/actions/router'
import { createVideoProbe } from '../../src/main/playback/videoProbe'

const { scan, resolveVideo, ask } = vi.hoisted(() => ({
  scan: vi.fn(),
  resolveVideo: vi.fn(),
  ask: vi.fn()
}))
vi.mock('electron', () => ({ dialog: {}, shell: {} }))
vi.mock('../../src/main/integrations/lx', () => ({}))
vi.mock('../../src/main/decision', () => ({ ask }))
vi.mock('../../src/main/playback/localConversion', () => ({ scan }))
vi.mock('../../src/services/media/mvDetails', () => ({ linkedVideo: resolveVideo }))

beforeEach(() => { vi.resetAllMocks() })

function fixture() {
  const s = empty()
  const song = { id: 'one', source: 'QQ' } as Local
  const lib = { s, data: { one: song }, published: { job: 'one.flac' }, add: vi.fn() }
  const command = vi.fn(async () => '')
  const putSongs = vi.fn()
  const refresh = vi.fn()
  const downloads = { completed: vi.fn(async () => 'one.flac'), batch: vi.fn(), hold: vi.fn() }
  const playback = { video: createVideoProbe(s, () => undefined), handle: vi.fn(async () => '') }
  let exiting = false
  const router = createCommandRouter({
    lib, command, putSongs, refresh, downloads, playback, queueEdits: {}, mainWindow: () => undefined,
    isExiting: () => exiting
  } as unknown as Parameters<typeof createCommandRouter>[0])
  return { ...router, s, lib, downloads, putSongs, command, refresh, exit: () => { exiting = true } }
}

it.each(['playMv', 'downloadMv'] as const)('退出后不再登记或分派迟到的 %s', async type => {
  const f = fixture()
  const pending = deferred<Local>()
  resolveVideo.mockReturnValue(pending.promise)
  const result = f.dispatch({ type, id: 'one' })
  f.exit()
  pending.resolve({ id: 'video' } as Local)
  expect(await result).toBe('')
  expect(f.putSongs).not.toHaveBeenCalled()
  expect(f.command).not.toHaveBeenCalled()
})

it('新请求先完成时，旧 MV 不能覆盖，下载 MV 不打断播放请求', async () => {
  const f = fixture()
  const first = deferred<Local>()
  const second = deferred<Local>()
  resolveVideo.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise).mockResolvedValueOnce({ id: 'clip' })
  const stale = f.dispatch({ type: 'playMv', id: 'one' })
  const latest = f.dispatch({ type: 'playMv', id: 'one' })
  await f.dispatch({ type: 'downloadMv', id: 'one' })
  second.resolve({ id: 'new' } as Local)
  await latest
  first.resolve({ id: 'old' } as Local)
  await stale
  expect(f.command.mock.calls).toEqual([
    [{ type: 'download', id: 'clip' }],
    [{ type: 'play', ids: ['new'], session: f.s.session }]
  ])
})

it.each(['stop', 'exit'] as const)('读取已下载文件后遇到 %s 不再入库播放', async action => {
  const f = fixture()
  const pending = deferred<Local[]>()
  scan.mockReturnValue(pending.promise)
  const result = f.dispatch({ type: 'playDownload', id: 'job' })
  await Promise.resolve()
  expect(scan).toHaveBeenCalledTimes(1)
  if (action === 'exit') f.exit()
  else await f.dispatch({ type: 'stop' })
  pending.resolve([{ id: 'local', path: 'one.flac' } as Local])
  expect(await result).toBe('')
  expect(f.lib.add).not.toHaveBeenCalled()
  expect(f.command).not.toHaveBeenCalled()
})

it('确认期间失效的下载任务不会对同编号的新任务发起重试', async () => {
  const f = fixture()
  const job = { id: 'one', state: '失败', title: '第一首' } as typeof f.s.jobs[number]
  f.s.jobs = [job]
  const pending = deferred<string>()
  ask.mockReturnValue(pending.promise)
  const result = f.dispatch({ type: 'retryJobs' })
  f.s.jobs = [{ ...job }]
  pending.resolve('confirm')
  await result
  expect(f.downloads.batch).not.toHaveBeenCalled()
})

it.each(['cancel', 'retry'] as const)('确认前后仍符合 %s 条件时只操作原任务', async action => {
  const f = fixture()
  const job = { id: 'one', state: action === 'retry' ? '失败' : '等待中' } as typeof f.s.jobs[number]
  f.s.jobs = [job]
  ask.mockResolvedValue('confirm')
  await f.dispatch({ type: 'manageJobs', action })
  if (action === 'retry') expect(f.downloads.batch).toHaveBeenCalledWith('retry', [job])
  else expect(f.downloads.hold).toHaveBeenCalledWith([job], true)
})

it('确认期间同编号的新下载不会被旧确认取消', async () => {
  const f = fixture()
  const job = { id: 'one', state: '等待中' } as typeof f.s.jobs[number]
  f.s.jobs = [job]
  const pending = deferred<string>()
  ask.mockReturnValue(pending.promise)
  const result = f.dispatch({ type: 'manageJobs', action: 'cancel' })
  f.s.jobs = [{ ...job }]
  pending.resolve('confirm')
  await result
  expect(f.downloads.hold).not.toHaveBeenCalled()
})

it('同会话中选择其他播放目标，目录迟到后不再写入曲库', async () => {
  const f = fixture()
  const pending = deferred<{ songs: Local[]; source: 'QQ'; name: string; missing: number }>()
  const result = f.playDirectory('folder', { readDirectory: async () => pending.promise })
  await f.dispatch({ type: 'stop' })
  pending.resolve({ songs: [f.lib.data.one], name: '目录', source: 'QQ', missing: 0 })
  expect(await result).toBe('')
  expect(f.putSongs).not.toHaveBeenCalled()
})

it('检查已下载文件期间发布路径被替换，不导入旧路径', async () => {
  const f = fixture()
  scan.mockImplementationOnce(async () => {
    f.lib.published.job = 'new.flac'
    return [{ id: 'local', path: 'one.flac' }]
  })
  expect(await f.dispatch({ type: 'playDownload', id: 'job' })).not.toBe('')
  expect(f.lib.add).not.toHaveBeenCalled()
  expect(f.command).not.toHaveBeenCalled()
})
