import { expect, it, vi } from 'vitest'
import { openStream } from '../../src/main/playback/openStream'

const reset = new Error('fetch failed', { cause: { code: 'ECONNRESET' } })
it('recovers a transient first request before the audio decoder receives a response', async () => {
  const open = vi.fn().mockRejectedValueOnce(reset).mockResolvedValueOnce('audio')
  await expect(openStream(new AbortController().signal, true, open)).resolves.toBe('audio')
  expect(open).toHaveBeenCalledTimes(2)
})
it('bounds protocol recovery even if the origin stays down', async () => {
  const open = vi.fn().mockRejectedValue(new Error('HTTP 502'))
  await expect(openStream(new AbortController().signal, true, open)).rejects.toThrow('HTTP 502')
  expect(open).toHaveBeenCalledTimes(2)
})
it.each(['HTTP 403', 'HTTP 429', 'protected', 'format', 'HTTP 404'])('leaves %s alone', async (message) => {
  const open = vi.fn().mockRejectedValue(new Error(message))
  await expect(openStream(new AbortController().signal, true, open)).rejects.toThrow(message)
  expect(open).toHaveBeenCalledTimes(1)
})
it('respects disabled reconnect and cancels superseded requests', async () => {
  const ac = new AbortController()
  const open = vi.fn().mockRejectedValue(reset)
  await expect(openStream(ac.signal, false, open)).rejects.toBe(reset)
  const task = openStream(ac.signal, true, open)
  await Promise.resolve()
  ac.abort()
  await expect(task).rejects.toMatchObject({ name: 'AbortError' })
  expect(open).toHaveBeenCalledTimes(2)
})
