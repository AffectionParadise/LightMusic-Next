import { afterEach, expect, it, vi } from 'vitest'
import { Agent, type buildConnector, getGlobalDispatcher, ProxyAgent, setGlobalDispatcher } from 'undici'
import { commonsHandshake, commonsMedia } from '../../src/services/media/commonsTransport'

const url = new URL('https://upload.wikimedia.org/wikipedia/commons/a/ab/Recording.flac')
const signal = new AbortController().signal
const opaque = 'a'.repeat(32)
const strong = '"revision"'
function reply(start: number, end: number, data: string | ReadableStream, tag = strong, total = 12) {
  return new Response(data, {
    status: 206,
    headers: {
      etag: tag,
      'last-modified': 'Sun, 06 Oct 2013 07:09:46 GMT',
      'content-type': 'audio/x-flac',
      'content-length': String(end - start + 1),
      'content-range': 'bytes ' + start + '-' + end + '/' + total
    }
  })
}
const open = (range = 'bytes=0-', abort = signal) => commonsMedia(url, new Headers({ range }), abort, 12)
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it.each([opaque, strong])(
  'resumes exactly at the first missing byte under backpressure with tag %s',
  async (tag) => {
    const ranges: string[] = []
    vi.stubGlobal('fetch', async (_: URL, init: RequestInit) => {
      const headers = new Headers(init.headers)
      ranges.push(headers.get('range')!)
      if (ranges.length === 1) return reply(2, 9, 'cd', tag)
      expect(headers.get('if-range')).toBe(tag === strong ? tag : null)
      return reply(4, 9, 'efghij', tag)
    })
    const response = await open('bytes=2-9')
    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 2-9/12')
    expect(await response.text()).toBe('cdefghij')
    expect(ranges).toEqual(['bytes=2-9', 'bytes=4-9'])
  }
)

it('recovers a stalled read, but never consumes an idle paused response in a loop', async () => {
  vi.useFakeTimers()
  const stalled = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('fLaC'))
    }
  })
  const request = vi
    .fn()
    .mockResolvedValueOnce(reply(0, 11, stalled))
    .mockResolvedValueOnce(reply(4, 11, '12345678'))
  vi.stubGlobal('fetch', request)
  const response = await open()
  await vi.advanceTimersByTimeAsync(30000)
  expect(request).toHaveBeenCalledTimes(1)
  const body = response.text()
  await vi.advanceTimersByTimeAsync(6501)
  expect(await body).toBe('fLaC12345678')
  expect(request).toHaveBeenCalledTimes(2)
})

it('keeps the original stream when it recovers before the replacement has headers', async () => {
  vi.useFakeTimers()
  let standby: AbortSignal | undefined
  const bytes = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('abc'))
      setTimeout(() => {
        controller.enqueue(new TextEncoder().encode('defghijkl'))
        controller.close()
      }, 7200)
    }
  })
  const request = vi
    .fn()
    .mockResolvedValueOnce(reply(0, 11, bytes))
    .mockImplementationOnce(async (_: URL, init: RequestInit) => {
      standby = init.signal!
      return new Promise((_, reject) => standby!.addEventListener('abort', () => reject(standby!.reason)))
    })
  vi.stubGlobal('fetch', request)
  const body = (await open()).text()
  await vi.advanceTimersByTimeAsync(6501)
  expect(standby?.aborted).toBe(false)
  await vi.advanceTimersByTimeAsync(700)
  expect(await body).toBe('abcdefghijkl')
  expect(standby?.aborted).toBe(true)
  expect(request).toHaveBeenCalledTimes(2)
})

it('续读只收到响应头时保留原连接，先到达的真实字节胜出', async () => {
  vi.useFakeTimers()
  let main!: ReadableStreamDefaultController<Uint8Array>
  const cancelMain = vi.fn(), cancelSpare = vi.fn()
  const primary = new ReadableStream({
    start(controller) {
      main = controller
      controller.enqueue(Buffer.from('abc'))
    },
    cancel: cancelMain
  })
  const spare = new ReadableStream({ cancel: cancelSpare })
  const request = vi.fn().mockResolvedValueOnce(reply(0, 11, primary)).mockResolvedValueOnce(reply(3, 11, spare))
  vi.stubGlobal('fetch', request)
  const body = (await open()).text()
  await vi.advanceTimersByTimeAsync(6600)
  expect(request).toHaveBeenCalledTimes(2)
  expect(cancelMain).not.toHaveBeenCalled()
  main.enqueue(Buffer.from('defghijkl'))
  main.close()
  expect(await body).toBe('abcdefghijkl')
  expect(cancelSpare).toHaveBeenCalledOnce()
})

it('消费者在备用连接等待正文时取消，两条连接都立即释放', async () => {
  vi.useFakeTimers()
  const cancelMain = vi.fn(), cancelSpare = vi.fn()
  const primary = new ReadableStream({
    start(controller) { controller.enqueue(Buffer.from('abc')) },
    cancel: cancelMain
  })
  const spare = new ReadableStream({ cancel: cancelSpare })
  const request = vi.fn().mockResolvedValueOnce(reply(0, 11, primary)).mockResolvedValueOnce(reply(3, 11, spare))
  vi.stubGlobal('fetch', request)
  const reader = (await open()).body!.getReader()
  expect((await reader.read()).value).toEqual(Buffer.from('abc'))
  const pending = reader.read()
  await vi.advanceTimersByTimeAsync(6600)
  expect(request).toHaveBeenCalledTimes(2)
  await reader.cancel()
  expect((await pending).done).toBe(true)
  expect(cancelMain).toHaveBeenCalledOnce()
  expect(cancelSpare).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(15000)
  expect(request).toHaveBeenCalledTimes(2)
})

it('首条连接迟迟没有响应时及早并发备用连接，保留单次重试上限', async () => {
  vi.useFakeTimers()
  const request = vi.fn().mockImplementationOnce(async (_: URL, init: RequestInit) =>
    new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)))
  ).mockResolvedValueOnce(reply(0, 11, 'abcdefghijkl'))
  vi.stubGlobal('fetch', request)
  const body = open().then(response => response.text())
  await vi.advanceTimersByTimeAsync(2000)
  expect(request).toHaveBeenCalledTimes(2)
  expect(request.mock.calls[0][1].dispatcher).toBeUndefined()
  expect(request.mock.calls[1][1].dispatcher).toBeInstanceOf(Agent)
  expect(request.mock.calls[1][1].dispatcher).not.toBe(getGlobalDispatcher())
  expect(await body).toBe('abcdefghijkl')
  expect(request.mock.calls[1][1].dispatcher.closed).toBe(true)
})

it('备用握手阻塞时只重建一次连接，不重复发送上层请求', async () => {
  vi.useFakeTimers()
  const timeout = Object.assign(Error('connect timeout'), { code: 'UND_ERR_CONNECT_TIMEOUT' })
  const dial = vi.fn<buildConnector.connector>((_, done) => {
    setTimeout(() => done(timeout, null), 4000)
  })
  const done = vi.fn<buildConnector.Callback>()
  const options = { protocol: url.protocol, hostname: url.hostname, port: '443' }
  const connect = commonsHandshake(signal, dial)
  connect(options, done)
  await vi.advanceTimersByTimeAsync(4000)
  expect(dial).toHaveBeenCalledTimes(2)
  expect(dial.mock.calls[1][0]).toBe(options)
  expect(done).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(10000)
  expect(done).toHaveBeenCalledExactlyOnceWith(timeout, null)
  expect(dial).toHaveBeenCalledTimes(2)
})

it.each(['aborted', 'certificate', 'proxy'])('取消、证书错误或改用代理后不再直连 %s', async reason => {
  const control = new AbortController()
  const error = Object.assign(Error(reason), {
    code: reason === 'certificate' ? 'CERT_HAS_EXPIRED' : 'UND_ERR_CONNECT_TIMEOUT'
  })
  const previous = getGlobalDispatcher()
  const proxy = reason === 'proxy' ? new ProxyAgent('http://127.0.0.1:8888') : undefined
  const dial = vi.fn<buildConnector.connector>((_, done) => {
    if (reason === 'aborted') control.abort()
    if (proxy) setGlobalDispatcher(proxy)
    done(error, null)
  })
  try {
    const done = vi.fn<buildConnector.Callback>()
    const connect = commonsHandshake(control.signal, dial)
    connect({ protocol: url.protocol, hostname: url.hostname, port: '443' }, done)
    expect(dial).toHaveBeenCalledOnce()
    expect(done).toHaveBeenCalledExactlyOnceWith(error, null)
  } finally {
    if (proxy) {
      setGlobalDispatcher(previous)
      await proxy.close()
    }
  }
})

it('代理已接管全局请求时，备用连接不得另开直连', async () => {
  const previous = getGlobalDispatcher()
  const proxy = new ProxyAgent('http://127.0.0.1:8888')
  const request = vi.fn()
    .mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'))
    .mockResolvedValueOnce(reply(0, 11, 'abcdefghijkl'))
  vi.stubGlobal('fetch', request)
  try {
    setGlobalDispatcher(proxy)
    expect(await (await open()).text()).toBe('abcdefghijkl')
    expect(request).toHaveBeenCalledTimes(2)
    expect(request.mock.calls.every(([, init]) => !init.dispatcher)).toBe(true)
    expect(getGlobalDispatcher()).toBe(proxy)
  } finally {
    setGlobalDispatcher(previous)
    await proxy.close()
  }
})

it('recovers a reset with no repeated prefix and stops on mismatched revisions or ranges', async () => {
  for (const next of [
    reply(3, 11, 'defghijkl'),
    reply(3, 11, 'defghijkl', '"changed"'),
    reply(4, 11, 'efghijkl'),
    reply(3, 11, 'defghijkl', strong, 13),
    new Response('abcdefghijkl')
  ]) {
    let first = true
    const bytes = new ReadableStream({
      pull(controller) {
        if (first) {
          first = false
          controller.enqueue(new TextEncoder().encode('abc'))
        } else
          controller.error(
            Object.assign(new TypeError('terminated'), { cause: { code: 'UND_ERR_SOCKET' } })
          )
      }
    })
    const request = vi
      .fn()
      .mockResolvedValueOnce(reply(0, 11, bytes))
      .mockResolvedValueOnce(next)
    vi.stubGlobal('fetch', request)
    const response = await open()
    if (
      next.status === 206 &&
      next.headers.get('etag') === strong &&
      next.headers.get('content-range') === 'bytes 3-11/12'
    )
      expect(await response.text()).toBe('abcdefghijkl')
    else await expect(response.text()).rejects.toThrow('incomplete')
    expect(request).toHaveBeenCalledTimes(2)
  }
})

it('rejects a changed size and prevents a retry loop for repeated short replies', async () => {
  const invalid = vi.fn(async () => reply(0, 10, 'abcdefghijk', strong, 11))
  vi.stubGlobal('fetch', invalid)
  await expect(open()).rejects.toThrow('incomplete')
  const empty = vi.fn(async () => reply(0, 11, ''))
  vi.stubGlobal('fetch', empty)
  await expect((await open()).text()).rejects.toThrow('incomplete')
  expect(empty).toHaveBeenCalledTimes(4)
})

it('retries a transient pre-header failure, never a denial, rate limit or cancellation', async () => {
  const fetcher = vi
    .fn()
    .mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'))
    .mockResolvedValueOnce(reply(0, 11, 'abcdefghijkl'))
  vi.stubGlobal('fetch', fetcher)
  expect(await (await open()).text()).toBe('abcdefghijkl')
  expect(fetcher).toHaveBeenCalledTimes(2)
  for (const status of [401, 403, 429, 503]) {
    const fail = vi.fn(async () => new Response(null, { status, headers: { 'retry-after': '60' } }))
    vi.stubGlobal('fetch', fail)
    expect((await open()).status).toBe(status)
    expect(fail).toHaveBeenCalledTimes(1)
  }
  const abort = new AbortController()
  const cancel = vi.fn(async () => {
    abort.abort()
    return reply(0, 11, 'abcdefghijkl')
  })
  vi.stubGlobal('fetch', cancel)
  await expect(open('bytes=0-', abort.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(cancel).toHaveBeenCalledTimes(1)
})

it('cancels the pending reconnection when the consumer seeks away', async () => {
  let second: AbortSignal | undefined
  const request = vi
    .fn()
    .mockResolvedValueOnce(reply(0, 11, 'abc'))
    .mockImplementationOnce(async (_: URL, init: RequestInit) => {
      second = init.signal!
      return new Promise((_, reject) => second!.addEventListener('abort', () => reject(second!.reason)))
    })
  vi.stubGlobal('fetch', request)
  const reader = (await open()).body!.getReader()
  await reader.read()
  await vi.waitFor(() => expect(second).toBeDefined())
  await reader.cancel()
  expect(second?.aborted).toBe(true)
  expect(request).toHaveBeenCalledTimes(2)
})

it('keeps a slow first handshake alive within the original header budget and stops the spare', async () => {
  vi.useFakeTimers()
  let second: AbortSignal | undefined
  const request = vi
    .fn()
    .mockImplementationOnce(
      async () => new Promise((resolve) => setTimeout(() => resolve(reply(0, 11, 'abcdefghijkl')), 5200))
    )
    .mockImplementationOnce(async (_: URL, init: RequestInit) => {
      second = init.signal!
      return new Promise((_, reject) => second!.addEventListener('abort', () => reject(second!.reason)))
    })
  vi.stubGlobal('fetch', request)
  const content = open().then((response) => response.text())
  await vi.advanceTimersByTimeAsync(5300)
  expect(await content).toBe('abcdefghijkl')
  expect(second?.aborted).toBe(true)
  expect(request).toHaveBeenCalledTimes(2)
})

it.each(['valid', 'changed', 'wrong-start', 'ignored', 'denied', 'cancel'])(
  'preloads a bounded tail only for the verified full file and handles %s',
  async (mode) => {
    vi.useFakeTimers()
    const half = 4 * 1024 * 1024
    const size = half * 2
    let main!: ReadableStreamDefaultController<Uint8Array>
    let extra: AbortSignal | undefined
    const bytes = new ReadableStream<Uint8Array>({
      start(controller) {
        main = controller
      }
    })
    const request = vi
      .fn()
      .mockResolvedValueOnce(reply(0, size - 1, bytes, strong, size))
      .mockImplementationOnce(async (_: URL, init: RequestInit) => {
        extra = init.signal!
        const headers = new Headers(init.headers)
        expect(headers.get('if-range')).toBe(strong)
        expect(headers.get('range')).toBe('bytes=' + half + '-' + (size - 1))
        if (mode === 'denied') return new Response(null, { status: 403 })
        if (mode === 'ignored') return new Response('ignored')
        if (mode === 'cancel')
          return new Promise((_, reject) => extra!.addEventListener('abort', () => reject(extra!.reason)))
        const data = new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(half).fill(66))
            controller.close()
          }
        })
        return reply(
          mode === 'wrong-start' ? half - 1 : half,
          size - 1,
          data,
          mode === 'changed' ? '"other"' : strong,
          size
        )
      })
    vi.stubGlobal('fetch', request)
    const reader = (
      await commonsMedia(url, new Headers({ range: 'bytes=0-' }), signal, size)
    ).body!.getReader()
    const first = reader.read()
    await vi.advanceTimersByTimeAsync(1250)
    main.enqueue(Uint8Array.of(65))
    expect((await first).value).toEqual(Uint8Array.of(65))
    await vi.advanceTimersByTimeAsync(1)
    expect(request).toHaveBeenCalledTimes(2)
    if (mode === 'cancel') {
      await reader.cancel()
      expect(extra?.aborted).toBe(true)
      return
    }
    // 首段跨过边界三个字节。切换时须精确裁切，其余情况按原连接继续。
    main.enqueue(new Uint8Array(half + 2).fill(65))
    main.enqueue(new Uint8Array(half - 3).fill(67))
    main.close()
    const firstPart = (await reader.read()).value!
    const second = (await reader.read()).value!
    expect(firstPart.byteLength).toBe(mode === 'valid' ? half - 1 : half + 2)
    expect(firstPart.length + second.length + 1).toBe(size)
    expect(second.at(0)).toBe(mode === 'valid' ? 66 : 67)
    expect((await reader.read()).done).toBe(true)
    expect(request).toHaveBeenCalledTimes(2)
  }
)

it('joins two verified ranges at exact byte boundaries on a slow high-resolution file', async () => {
  vi.useFakeTimers()
  const block = 6 * 1024 * 1024
  const size = 3 * block
  let main!: ReadableStreamDefaultController<Uint8Array>
  const bytes = new ReadableStream<Uint8Array>({
    start(controller) {
      main = controller
    }
  })
  const ranges: string[] = []
  vi.stubGlobal('fetch', async (_: URL, init: RequestInit) => {
    const range = new Headers(init.headers).get('range')!
    ranges.push(range)
    if (ranges.length === 1) return reply(0, size - 1, bytes, opaque, size)
    const number = ranges.length - 1
    const data = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(block).fill(number + 1))
        controller.close()
      }
    })
    return reply(number * block, (number + 1) * block - 1, data, opaque, size)
  })
  const body = (await commonsMedia(url, new Headers({ range: 'bytes=0-' }), signal, size)).arrayBuffer()
  await vi.advanceTimersByTimeAsync(1250)
  main.enqueue(Uint8Array.of(1))
  await vi.advanceTimersByTimeAsync(5)
  main.enqueue(new Uint8Array(block + 100).fill(1))
  const data = new Uint8Array(await body)
  expect(data.length).toBe(size)
  expect([data[block - 1], data[block], data[block * 2 - 1], data[block * 2], data.at(-1)]).toEqual([
    1, 2, 2, 3, 3
  ])
  expect(ranges).toEqual([
    'bytes=0-',
    'bytes=' + block + '-' + (block * 2 - 1),
    'bytes=' + 2 * block + '-' + (size - 1)
  ])
})

it('waits for the original pending read when its standby times out', async () => {
  vi.useFakeTimers()
  const data = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('abc'))
      setTimeout(() => {
        controller.enqueue(new TextEncoder().encode('defghijkl'))
        controller.close()
      }, 8500)
    }
  })
  const request = vi
    .fn()
    .mockResolvedValueOnce(reply(0, 11, data))
    .mockRejectedValue(new DOMException('timeout', 'TimeoutError'))
  vi.stubGlobal('fetch', request)
  const body = (await open()).text()
  await vi.advanceTimersByTimeAsync(8600)
  expect(await body).toBe('abcdefghijkl')
  expect(request).toHaveBeenCalledTimes(3)
})

it('keeps reading a slow live stream after the three speculative requests have lost', async () => {
  vi.useFakeTimers()
  const data = new ReadableStream({
    start(controller) {
      for (const [i, value] of ['abc', 'def', 'ghi', 'jkl'].entries())
        setTimeout(() => controller.enqueue(new TextEncoder().encode(value)), (i + 1) * 7000)
    }
  })
  const request = vi.fn()
    .mockResolvedValueOnce(reply(0, 11, data))
    .mockImplementation(async (_: URL, init: RequestInit) =>
      new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)))
    )
  vi.stubGlobal('fetch', request)
  const body = (await open()).text()
  await vi.advanceTimersByTimeAsync(28001)
  expect(await body).toBe('abcdefghijkl')
  expect(request).toHaveBeenCalledTimes(4)
})
