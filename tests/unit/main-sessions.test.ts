import { beforeEach, expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'
import { empty, type State, type Local } from '../../src/shared/model'
import { NotAvailable } from '../../src/services/media/mediaPolicy'
import { matchesPlaybackRequest } from '../../src/main/playback/requestIdentity'
import { createSongLyrics } from '../../src/main/playback/songLyrics'
import { createVideoProbe } from '../../src/main/playback/videoProbe'
import { windowEffects } from '../../src/main/windows/preferenceEffects'
import type { MemoryRecords } from '../../src/main/preferences/memoryRecords'

const { resolve, render } = vi.hoisted(() => ({
  resolve: vi.fn(),
  render: vi.fn((s: State, _refresh: () => void, _data: unknown) => {
    s.loadingLyrics = false
  })
}))
vi.mock('../../src/main/work', () => ({ displayLyrics: render }))
vi.mock('../../src/services/lyrics/songLyrics', () => ({ resolveLyrics: resolve }))
vi.mock('../../src/services/online', () => ({
  search: vi.fn(),
  lyrics: vi.fn(),
  mediaIssue: () => '当前探测失败',
  serviceError: () => 'offline'
}))
vi.mock('../../src/services/integrations/sourceAccount', () => ({ listener: () => undefined }))

function deferred() {
  let resolve!: (data: unknown) => void
  const promise = new Promise((done) => {
    resolve = done
  })
  return { promise, resolve }
}
const track = { id: 'one', title: '本地样本', artist: '', album: '', format: 'wav', duration: 10 } as Local
beforeEach(() => {
  vi.clearAllMocks()
})

it('旧音质会话的错误不能覆盖同曲重开，接管前已发出的预备轨仍可确认', () => {
  const state = empty()
  state.session = 26
  expect(matchesPlaybackRequest(state, '25')).toBe(false)
  expect(matchesPlaybackRequest(state, 'next-25')).toBe(false)
  expect(matchesPlaybackRequest(state, '26')).toBe(true)
  state.transitionFrom = 25
  expect(matchesPlaybackRequest(state, 'next-25')).toBe(true)
  expect(matchesPlaybackRequest(state, '25')).toBe(false)
  expect(matchesPlaybackRequest(state, 'next-24')).toBe(false)
})

it('同曲探测取消后重试，迟到的回调和旧编号的新范围请求均失效', async () => {
  const s = empty()
  const win = { isDestroyed: () => false, webContents: { isDestroyed: () => false, send: vi.fn() } }
  const probe = createVideoProbe(s, () => win as unknown as BrowserWindow)
  const video = { ...track, video: true }
  const first = probe.prepareVideo(track.id)
  const report = probe.reportFor(track.id, video, '1')
  const second = probe.prepareVideo(track.id)
  await expect(first).resolves.toBeUndefined()
  const reason = new NotAvailable('video-address')
  const fallback = probe.unavailableVideo()
  report(reason)
  probe.reportFor(track.id, video, '1')(reason)
  expect(probe.unavailableVideo()).toBe(fallback)
  probe.complete(1, true)
  expect(probe.pending).toBe(true)
  probe.reportFor(track.id, video, '2')(reason)
  expect(probe.unavailableVideo()).toBe('当前探测失败')
  probe.complete(2, false)
  await expect(second).resolves.toBe(false)
  expect(probe.pending).toBe(false)
})
it('主窗口退出不等待视频探测超时，旧目录请求不能取消新请求', async () => {
  const probe = createVideoProbe(empty(), () => undefined)
  await expect(probe.prepareVideo('gone')).resolves.toBeUndefined()
  expect(probe.pending).toBe(false)
  const a = probe.begin(),
    b = probe.begin()
  expect(a.signal.aborted).toBe(true)
  probe.finish(a)
  expect(b.signal.aborted).toBe(false)
  probe.abortProbe()
  expect(b.signal.aborted).toBe(true)
})
it('音质切换重开同曲时只显示新请求，手选歌词跟随会话，关闭后不再回写', async () => {
  const s = empty()
  s.current = 'first'
  const lyrics = createSongLyrics({ s, refresh: vi.fn(), memoryRecords: {} as MemoryRecords })
  const old = deferred(),
    latest = deferred()
  resolve.mockReturnValueOnce(old.promise).mockReturnValueOnce(latest.promise)
  lyrics.loadSongLyrics(track)
  s.session++
  lyrics.reopen(track)
  expect(resolve.mock.calls[0][2].aborted).toBe(true)
  latest.resolve({ lyric: '新结果' })
  await vi.waitFor(() => expect(s.loadingLyrics).toBe(false))
  old.resolve({ lyric: '旧结果' })
  await new Promise((done) => setImmediate(done))
  expect(render).toHaveBeenCalledTimes(2)
  expect(render.mock.lastCall?.[2]).toMatchObject({ lyric: '新结果' })
  lyrics.useTemporaryLyrics({ lyric: '手动' })
  s.session++
  lyrics.reopen(track)
  lyrics.loadSongLyrics(track, true)
  expect(lyrics.manual(s.session)).toBe(true)
  expect(resolve).toHaveBeenCalledTimes(2)
  const last = deferred()
  resolve.mockReturnValueOnce(last.promise)
  s.session++
  lyrics.loadSongLyrics(track)
  lyrics.cancel()
  last.resolve({ lyric: '已关闭' })
  await new Promise((done) => setImmediate(done))
  expect(render.mock.lastCall?.[2]).toEqual({})
})
it('置顶和桌面同步按实际变化触发，音量、原值回写和无效值不会改变窗口', () => {
  const { prefs } = empty()
  const noChange = windowEffects(prefs, { volume: 0.1, mainTop: prefs.mainTop, miniTop: prefs.miniTop })
  prefs.volume = 0.1
  expect(Object.values(noChange()).some(Boolean)).toBe(false)
  const change = windowEffects(prefs, {
    mainTop: !prefs.mainTop,
    hideTaskbarIcon: !prefs.hideTaskbarIcon,
    miniTop: !prefs.miniTop
  })
  prefs.mainTop = !prefs.mainTop
  prefs.hideTaskbarIcon = !prefs.hideTaskbarIcon
  prefs.miniTop = !prefs.miniTop
  expect(
    Object.entries(change())
      .filter(([, enabled]) => enabled)
      .map(([name]) => name)
  ).toEqual(['desktop', 'miniTop'])
  const corners = windowEffects(prefs, { corners: 'large' })
  prefs.corners = 'large'
  expect(corners()).toMatchObject({ miniCorners: true, dock: false, resize: false })
  expect(windowEffects(prefs, { corners: 'large' })().miniCorners).toBe(false)
  const rejected = windowEffects(prefs, { windowSize: prefs.windowSize })
  expect(rejected().resize).toBe(false)
})
