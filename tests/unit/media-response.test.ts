import { afterEach, it, expect, vi } from 'vitest'
import { remoteTrack } from '../../src/services/media/remote'
import { stream } from '../../src/services/online'
import { NotAvailable } from '../../src/services/media/mediaSources'
import { validMediaRange } from '../../src/services/media/mediaResponse'
const [track] = remoteTrack('FA', '5', '示例', '样本')
track.remote!.url = 'https://www.chatcyf.com/audio.mp3'
afterEach(() => vi.unstubAllGlobals())
const sig = () => AbortSignal.timeout(3000)
function partial(span: string, n?: number) {
  const headers = new Headers({ 'content-type': 'audio/mpeg' })
  if (span) headers.set('content-range', span)
  if (n !== undefined) headers.set('content-length', String(n))
  return new Response(null, { headers, status: 206 })
}
it.each([
  ['bytes=0-8191', 'bytes 0-4095/124000', 4096, true],
  ['bytes=8-', 'bytes 8-12/*', 5, true],
  ['bytes=-3', 'bytes 10-12/13', 3, true],
  ['bytes=-32', 'bytes 0-12/13', 13, true],
  ['bytes=0-9', 'bytes 0-9/9', 10, false],
  ['bytes=1-10', 'bytes 0-9/100', 10, false],
  ['bytes=0-9', 'bytes 0-10/100', 11, false],
  ['bytes=0-9', 'bytes 0-9/100', 9, false],
  ['bytes=0-9', 'bytes 0-9/9007199254740992', 10, false],
  ['bytes=0-', '', 12, false],
  ['bytes=-3', 'bytes 11-12/13', 2, false],
  ['bytes=9-', 'bytes 9-8/100', 0, false]
] as const)('validates %s against %s and length %d', (range, span, n, ok) => {
  expect(validMediaRange(partial(span, n), range)).toBe(ok)
})
it.each(['<html>please sign in', ' \uFEFF{"error":1}', '#EXTM3U\n', '[{"error":"trial"}]'])(
  'declines misleading audio MIME with a split %s prefix',
  async (payload) => {
    const bytes = Buffer.from(payload)
    const cancel = vi.fn()
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(bytes.subarray(0, 2))
              c.enqueue(bytes.subarray(2))
              c.close()
            },
            cancel
          }),
          { headers: { 'content-type': 'audio/mpeg; charset=UTF-8' } }
        )
    )
    await expect(stream(track, 'bytes=0-1023', sig())).rejects.toBeInstanceOf(NotAvailable)
  }
)
it('does not discard bytes across chunks, and cancels the underlying reader on a seek', async () => {
  const cancel = vi.fn()
  const text = 'ID3-audio-sample'
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(Buffer.from(text.slice(0, 2)))
            c.enqueue(Buffer.from(text.slice(2)))
          },
          cancel
        }),
        { headers: { 'content-type': 'audio/mpeg' } }
      )
  )
  const r = await stream(track, null, sig())
  const reader = r.body!.getReader()
  const bytes = Buffer.concat([(await reader.read()).value!, (await reader.read()).value!])
  expect(bytes.toString()).toBe(text)
  await reader.cancel()
  expect(cancel).toHaveBeenCalledOnce()
})
it('rejects a stale range without reading or caching it, and never sniffs a mid-file fragment', async () => {
  const cancel = vi.fn()
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(new ReadableStream({ cancel }), {
        status: 206,
        headers: partial('bytes 0-7/20').headers
      })
    )
    .mockResolvedValueOnce(
      new Response('<payload', { status: 206, headers: partial('bytes 9-16/20').headers })
    )
  vi.stubGlobal('fetch', request)
  await expect(stream(track, 'bytes=9-16', sig())).rejects.toThrow('incomplete')
  expect(cancel).toHaveBeenCalledOnce()
  const r = await stream(track, 'bytes=9-16', sig())
  expect(await r.text()).toEqual('<payload')
})
