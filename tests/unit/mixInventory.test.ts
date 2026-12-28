import { expect, it, vi } from 'vitest'
import { empty } from '../../src/shared/model'
import { mixInventory } from '../../src/main/playback/mixInventory'

function pendingScan() {
  let resolve!: (sizes: number[]) => void
  const promise = new Promise<number[]>(done => { resolve = done })
  return { promise, resolve }
}

it('discards an older inventory after a folder round trip, a later scan or shutdown', async () => {
  const state = empty()
  const first = pendingScan()
  const last = pendingScan()
  const installer = {
    dir: 'a',
    inventory: vi.fn().mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce([2]).mockResolvedValueOnce([3, 0, 0, 0, 5]).mockReturnValueOnce(last.promise)
  }
  let stopped = false
  const changed = vi.fn(), notify = vi.fn()
  const refresh = mixInventory(installer, () => state, () => stopped, changed, notify)
  const startup = refresh(true)
  installer.dir = 'b'
  await refresh(true)
  expect(state.mixFiles).toEqual([2])
  installer.dir = 'a'
  await refresh()
  first.resolve([1])
  await startup
  const pending = refresh()
  stopped = true
  last.resolve([4])
  await pending
  expect(state.mixFiles).toEqual([3, 0, 0, 0, 5])
  expect(changed).toHaveBeenCalledOnce()
  expect(notify).not.toHaveBeenCalled()
})
