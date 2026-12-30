import type { BrowserWindow } from 'electron'
import { expect, it, vi } from 'vitest'
import { empty } from '../../src/shared/model'
import { isPlayerWindowAction } from '../../src/main/commandGroups'
import { createPlayerWindowActions } from '../../src/main/windows/playerWindowActions'
import { deferred } from '../helpers/deferred'

function fixture() {
  const s = empty()
  const webContents = { send: vi.fn(), isDestroyed: vi.fn(() => false) }
  const main = { webContents, isDestroyed: () => false } as unknown as BrowserWindow
  const floatingVideo = { prepare: vi.fn(() => true), control: vi.fn(() => false) }
  const owner = { toggleWallpaper: vi.fn(async () => true), floatingVideo }
  const deps = {
    s,
    mainWindow: vi.fn(() => main),
    binding: vi.fn(() => owner),
    desktopSettings: { minimize: vi.fn(), fullscreen: vi.fn(), toggleMaximize: vi.fn() },
    pointerLock: { stop: vi.fn(), start: vi.fn(() => false) },
    panel: vi.fn(),
    isExiting: vi.fn(() => false),
    bring: vi.fn(),
    refresh: vi.fn(),
    trayActions: vi.fn(),
    command: vi.fn(async () => '')
  }
  return { ...createPlayerWindowActions(deps), ...deps, main, webContents, owner }
}

it('窗口分组排除播放命令，画中画授权和显示沿用原窗口绑定', async () => {
  const { handle, main, owner, webContents } = fixture()
  expect(isPlayerWindowAction({ type: 'play', ids: ['a'] })).toBe(false)
  expect(isPlayerWindowAction({ type: 'main' })).toBe(true)
  const prepare = { type: 'videoPip', action: 'prepare', id: 'v', session: 9, aspect: 2 } as const
  expect(isPlayerWindowAction(prepare)).toBe(true)
  expect(await handle(prepare, main)).toBe('')
  expect(owner.floatingVideo.prepare).toHaveBeenCalledWith('v', 9, 2)
  expect(await handle({ type: 'videoPip', action: 'show', session: 9 }, main)).toBe('Video window unavailable')
  webContents.isDestroyed.mockReturnValue(true)
  expect(await handle(prepare, main)).toBe('不可用')
  expect(owner.floatingVideo.prepare).toHaveBeenCalledOnce()
})

it('迷你工具和署名拒绝空曲目、旧队列键和旧会话，唤起途中切歌也不发送', async () => {
  const { handle, main, s, bring, webContents } = fixture()
  s.mini = true
  const action = { type: 'miniAction', action: 'info' } as const
  expect(await handle(action, main)).toBe('不可用')
  s.tracks.a = { id: 'a', title: '测试', artist: '署名', album: '', duration: 60, format: 'wav', source: 'NC' }
  s.queue = [{ key: 'one', id: 'a' }]
  s.current = 'one'
  const credit = { type: 'trackCredit', session: s.session, id: 'a', entry: 'one', slot: 0 } as const
  expect(await handle({ ...credit, entry: 'old' }, main)).toBe('不可用')
  expect(await handle({ ...credit, session: s.session + 1 }, main)).toBe('不可用')
  expect(await handle(credit, main)).toBe('')
  expect(webContents.send).toHaveBeenCalledWith('track-credit', expect.objectContaining({ name: '署名' }))
  bring.mockImplementationOnce(() => { s.session++ })
  await handle(action, main)
  expect(webContents.send).toHaveBeenCalledOnce()
  await handle(action, main)
  expect(webContents.send).toHaveBeenLastCalledWith('track-tool', 'info')
})

it('呼出设置期间若主窗口被替换，不向新旧窗口发送工具指令', async () => {
  const { handle, main, mainWindow, bring, webContents } = fixture()
  const next = fixture()
  bring.mockImplementationOnce(() => mainWindow.mockReturnValue(next.main))
  await handle({ type: 'musicAccounts' }, main)
  expect(webContents.send).not.toHaveBeenCalled()
  expect(next.webContents.send).not.toHaveBeenCalled()
})

it.each(['窗口', '绑定', '退出', '拒绝', '有效'])('壁纸确认返回时复查%s', async (change) => {
  const f = fixture()
  const gate = deferred<boolean>()
  f.owner.toggleWallpaper.mockReturnValueOnce(gate.promise)
  const pending = f.handle({ type: 'wallpaperMode' }, f.main)
  if (change === '窗口') f.mainWindow.mockReturnValue(fixture().main)
  if (change === '绑定') f.binding.mockReturnValue(fixture().owner)
  if (change === '退出') f.isExiting.mockReturnValue(true)
  gate.resolve(change !== '拒绝')
  await pending
  expect(f.trayActions).toHaveBeenCalledTimes(change === '有效' ? 1 : 0)
  expect(f.refresh).toHaveBeenCalledTimes(change === '有效' ? 1 : 0)
})
