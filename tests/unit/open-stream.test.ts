import { expect, it, vi } from 'vitest'
import { openStream } from '../../src/main/playback/openStream'
import { PlaybackHttpError } from '../../src/services/media/mediaResponse'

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
it.each([408, 500, 502, 503, 504])('recovers one temporary media HTTP %i before handing off the decoder', async (status) => {
  const error = new PlaybackHttpError(new Response(null, { status }))
  const open = vi.fn().mockRejectedValueOnce(error).mockResolvedValueOnce('audio')
  await expect(openStream(new AbortController().signal, true, open)).resolves.toBe('audio')
  expect(open).toHaveBeenCalledTimes(2)
})
it.each([429, 502, 503, 504])('does not override a server cooldown on HTTP %i', async (status) => {
  const error = new PlaybackHttpError(new Response(null, { status, headers: { 'Retry-After': '30' } }))
  const open = vi.fn().mockRejectedValueOnce(error)
  await expect(openStream(new AbortController().signal, true, open)).rejects.toBe(error)
  expect(open).toHaveBeenCalledOnce()
})
it('does not treat a provider RPC failure as a media 503', async () => {
  const open = vi.fn().mockRejectedValueOnce(new Error('HTTP 503'))
  await expect(openStream(new AbortController().signal, true, open)).rejects.toThrow('HTTP 503')
  expect(open).toHaveBeenCalledOnce()
})
it('does not reopen an authenticated stream under a different account or as a guest', async () => {
  const error = new PlaybackHttpError(new Response(null, { status: 503 }))
  const open = vi.fn().mockRejectedValueOnce(error)
  const owner = {}
  let current: object | undefined = owner
  const pending = openStream(new AbortController().signal, true, open, () => current === owner)
  await Promise.resolve()
  current = undefined
  await expect(pending).rejects.toBe(error)
  expect(open).toHaveBeenCalledOnce()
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
