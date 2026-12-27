import { contextBridge, ipcRenderer } from 'electron'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import type { Bridge } from '../../src/shared/model'

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  return {
    contextBridge: { exposeInMainWorld: vi.fn() },
    ipcRenderer: Object.assign(new EventEmitter(), { invoke: vi.fn() })
  }
})

// The preload registers window and document listeners as soon as it loads.
beforeAll(async () => {
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', new EventTarget())
  await import('../../src/preload/index')
})

afterAll(() => vi.unstubAllGlobals())

function bridge(): Bridge {
  const exposed = vi.mocked(contextBridge.exposeInMainWorld).mock.calls.find(([key]) => key === 'light')
  expect(exposed).toBeDefined()
  return exposed![1]
}

it('forwards Bilibili detail requests and returns the host decision unchanged', async () => {
  const api = bridge()
  const invoke = vi.mocked(ipcRenderer.invoke)
  invoke.mockResolvedValueOnce(true).mockResolvedValueOnce(false).mockResolvedValueOnce(false)
  await expect(api.openBiliDetails('BV1234567890_p2', '第二集')).resolves.toBe(true)
  await expect(api.openBiliDetails('av42')).resolves.toBe(false)
  await expect(api.closeBiliDetails()).resolves.toBe(false)
  expect(invoke.mock.calls).toEqual([
    ['bili-window', 'BV1234567890_p2', '第二集'],
    ['bili-window', 'av42', undefined],
    ['bili-window-close']
  ])
})

it('exposes only the details payload and disposes each listener independently', () => {
  const api = bridge()
  const first = vi.fn()
  const second = vi.fn()
  const stopFirst = api.onBiliDetails(first)
  const stopSecond = api.onBiliDetails(second)
  const detail = { term: 'BV1234567890', title: '第一集' }
  ipcRenderer.emit('bili-details', { sender: ipcRenderer }, detail)
  expect(first.mock.calls).toEqual([[detail]])
  stopFirst()
  stopFirst()
  const next = { term: 'av42', title: '' }
  ipcRenderer.emit('bili-details', { sender: ipcRenderer }, next)
  expect(first).toHaveBeenCalledTimes(1)
  ipcRenderer.emit('bili-details', { sender: ipcRenderer }, null)
  expect(second.mock.calls).toEqual([[detail], [next], [null]])
  stopSecond()
  expect(ipcRenderer.listenerCount('bili-details')).toBe(0)
})
