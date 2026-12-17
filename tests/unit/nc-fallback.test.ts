import { afterEach, expect, it, vi } from 'vitest'
import { ncSearch, setDesktopSearchTransport } from '../../src/services/search/searchApi'
import { decodeSongs } from '../../src/services/online'

afterEach(() => {
  setDesktopSearchTransport()
  vi.unstubAllGlobals()
})
const failure = (code: string) => new TypeError('fetch failed', { cause: { code } })
it.each(['ENOTFOUND', 'ECONNRESET', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'])(
  'uses the official NC web search on %s',
  async (code) => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(failure(code)))
    const transport = vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toBe('https://music.163.com/api/search/get/web')
      expect(init.credentials).toBe('omit')
      expect(init.redirect).toBe('error')
      expect(Object.fromEntries(new URLSearchParams(String(init.body)))).toEqual({
        s: '微风 & 日光',
        type: '1',
        limit: '30',
        offset: '60',
        total: 'true'
      })
      return Response.json({
        code: 200,
        result: {
          songs: [
            {
              id: 42,
              name: '测试',
              artists: [{ id: 8, name: '歌手' }],
              album: { name: '唱片', id: 20 },
              duration: 128000
            }
          ]
        }
      })
    })
    setDesktopSearchTransport(transport)
    const result = await ncSearch('微风 & 日光', 1, 3, new AbortController().signal)
    expect(transport).toHaveBeenCalledTimes(1)
    expect(decodeSongs('NC', { result })[0]).toMatchObject({
      title: '测试',
      artist: '歌手',
      album: '唱片',
      duration: 128
    })
  }
)
it('preserves valid empty pages and blocks retries on denial, limits and TLS errors', async () => {
  const retry = vi.fn()
  setDesktopSearchTransport(retry)
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const run = () => ncSearch('hello', 10, 1, new AbortController().signal)
  request.mockResolvedValueOnce(Response.json({ code: 200, result: { albums: [] } }))
  expect(await run()).toEqual({ albums: [] })
  for (const code of [301, 403, 429, -352]) {
    request.mockResolvedValueOnce(Response.json({ code }))
    await expect(run()).rejects.toThrow()
  }
  request.mockRejectedValueOnce(failure('CERT_HAS_EXPIRED'))
  await expect(run()).rejects.toThrow()
  expect(retry).not.toHaveBeenCalled()
})
it('does not retry a cancelled search or change the video API', async () => {
  const retry = vi.fn().mockResolvedValue(Response.json({ code: 200, result: { videos: [] } }))
  setDesktopSearchTransport(retry)
  const control = new AbortController()
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockImplementationOnce(() => {
        control.abort()
        throw failure('ECONNRESET')
      })
      .mockRejectedValue(failure('ENETUNREACH'))
  )
  await expect(ncSearch('hello', 1, 1, control.signal)).rejects.toThrow()
  expect(retry).not.toHaveBeenCalled()
  expect(await ncSearch('hello', 1014, 1, new AbortController().signal)).toEqual({ videos: [] })
  expect(retry.mock.calls[0][0]).toBe('https://interface.music.163.com/eapi/cloudsearch/pc')
})
