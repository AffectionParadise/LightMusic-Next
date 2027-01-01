import { afterEach, expect, it, vi } from 'vitest'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaults } from '../../src/shared/model'
import { interactionOptions } from '../../src/shared/interactionOptions'
import { pageGroups } from '../../src/shared/settingsDefaults'
import { commandSchema } from '../../src/main/commands'
import { restorePreferences } from '../../src/main/preferences/preferences'
import { HomeLibrary } from '../../src/main/library/homeLibrary'
import type { HomeCommand } from '../../src/shared/home'
import type { BrowserWindow } from 'electron'

vi.mock('electron', () => ({ dialog: {}, safeStorage: {} }))
afterEach(() => vi.unstubAllGlobals())

it('每个交互偏好只归一个页面，越界或错误类型不能借设置命令和旧资料写入', () => {
  const all = Object.values(pageGroups).flatMap(groups => groups.flatMap(group => group.keys))
  for (const [key, initial] of Object.entries(interactionOptions)) {
    expect(all.filter(k => k === key), key).toHaveLength(1)
    const patch = { [key]: typeof initial === 'number' ? 99999 : typeof initial === 'boolean' ? 'false' : 'invalid' }
    expect(commandSchema.safeParse({ type: 'settings', patch }).success, key).toBe(false)
    const prefs = { ...defaults }
    restorePreferences(prefs, patch)
    expect(Reflect.get(prefs, key), key).toBe(initial)
  }
})

it('家庭设备自动刷新只读且不重叠，断开、手动刷新与旧面板关闭不能互相覆盖', async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'lm-home-poll-'))
  const home = new HomeLibrary(dir.path)
  const user = 'a'.repeat(32)
  const pending: ((value: Response) => void)[] = []
  const list = (name: string) => Response.json([{ Id: 'c'.repeat(32), UserId: user, DeviceName: name, SupportsRemoteControl: true }])
  vi.stubGlobal('fetch', vi.fn(async (url: URL) => {
    if (url.pathname.endsWith('Users/Me')) return Response.json({ Id: user })
    if (url.pathname.endsWith('/Items')) return Response.json({ Items: [], TotalRecordCount: 0 })
    if (url.pathname.endsWith('/Sessions')) return new Promise<Response>(resolve => pending.push(resolve))
    throw Error('意外请求')
  }))
  const send = (action: HomeCommand['action'], value = '') => home.run({
    type: 'home', action, value, address: 'https://my.test/jellyfin', protocol: 'jellyfin', token: 'test-token'
  }, {} as BrowserWindow, {}, vi.fn(), vi.fn(), false, vi.fn())
  expect(await send('connect')).toBe('')
  const first = send('pollSessions', 'first')
  await send('pollSessions', 'overlap')
  expect(pending).toHaveLength(1)
  const manual = send('sessions')
  expect(pending).toHaveLength(2)
  pending[1](list('new'))
  await manual
  pending[0](list('old'))
  await first
  expect(home.view.sessions[0]?.device).toBe('new')
  const next = send('pollSessions', 'next')
  await send('stopSessionPoll', 'first')
  pending[2](list('second'))
  await next
  expect(home.view.sessions[0]?.device).toBe('second')
  const last = send('pollSessions', 'last')
  await send('disconnect')
  pending[3](list('stale'))
  await last
  expect(home.view.sessions).toEqual([])
})
