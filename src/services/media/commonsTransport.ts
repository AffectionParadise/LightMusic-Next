import { strongTag, validMediaRange } from './mediaResponse'

const agent = 'LightMusic-Next (https://github.com/AffectionParadise/LightMusic-Next)'
const interrupted = () => new DOMException('等待共享资源超时', 'TimeoutError')
function transient(error: unknown) {
  if (!(error instanceof Error)) return false
  const cause = error.cause as { code?: string } | undefined
  return (
    error.name === 'TimeoutError' ||
    /^(ECONNRESET|ETIMEDOUT|EAI_AGAIN|UND_ERR_(CONNECT_TIMEOUT|SOCKET|HEADERS_TIMEOUT|BODY_TIMEOUT))$/.test(
      cause?.code ?? ''
    )
  )
}

// 首包计时只管这一次连接。上层仍负责搜索、切歌、关闭窗口和下载任务的总预算。
async function connect(url: URL, headers: Headers, signal: AbortSignal) {
  signal.throwIfAborted()
  const primary = new AbortController()
  const spare = new AbortController()
  const timeout = new AbortController()
  // 首包总预算仍为 14 秒。慢握手在备用连接启动后也可完成，避免每次都在首包到达前断开。
  const timer = setTimeout(() => timeout.abort(interrupted()), 14000)
  const request = async (owner: AbortController) => {
    const attempt = AbortSignal.any([signal, timeout.signal, owner.signal])
    try {
      const response = await fetch(url, {
        signal: attempt,
        redirect: 'error',
        credentials: 'omit',
        headers
      })
      if (attempt.aborted) {
        await response.body?.cancel()
        attempt.throwIfAborted()
      }
      return { owner, response }
    } catch (error) {
      return { owner, error }
    }
  }
  const first = request(primary)
  let alarm: ReturnType<typeof setTimeout>
  const delay = new Promise<void>((resolve) => {
    alarm = setTimeout(resolve, 4500)
  })
  try {
    let result = await Promise.race([first, delay])
    const transientReply = (response: Response) =>
      [502, 503, 504].includes(response.status) && !response.headers.has('retry-after')
    signal.throwIfAborted()
    const second = result ? undefined : request(spare)
    if (second) result = await Promise.race([first, second])
    if (!result) throw interrupted()
    if (result.response ? transientReply(result.response) : transient(result.error)) {
      void result.response?.body?.cancel().catch(() => {})
      result = await (result.owner === primary ? (second ?? request(spare)) : first)
    }
    signal.throwIfAborted()
    timeout.signal.throwIfAborted()
    if (!result.response) throw result.error
    const unused = result.owner === primary ? spare : primary
    unused.abort()
    return result.response
  } catch (error) {
    primary.abort()
    spare.abort()
    throw error
  } finally {
    clearTimeout(alarm!)
    clearTimeout(timer)
  }
}

export async function commonsCatalogue(url: string, signal: AbortSignal) {
  return connect(new URL(url), new Headers({ 'User-Agent': agent }), signal)
}

const lengthOf = (response: Response) =>
  Number(
    response.status === 206
      ? response.headers.get('content-range')?.split('/')[1]
      : response.headers.get('content-length')
  )

function interval(response: Response, range: string | null, size: number) {
  if (!Number.isSafeInteger(size) || size <= 0 || !validMediaRange(response, range)) return
  const span = response.headers.get('content-range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/i)
  if (response.status === 206 && !span) return
  if (response.status === 200 && range && !/^bytes=0-$/.test(range)) return
  const start = span ? Number(span[1]) : 0
  const end = span ? Number(span[2]) : size - 1
  const requestedEnd = range?.match(/^bytes=\d+-(\d+)$/i)?.[1]
  if (end !== (requestedEnd ? Math.min(size - 1, Number(requestedEnd)) : size - 1)) return
  return { start, end }
}

// 每个请求只消费自己的区间。首段越过边界前若没有可用数据就放弃该预取，不等待慢连接。
function preload(
  start: number,
  end: number,
  active: AbortSignal,
  resume: (signal: AbortSignal, start: number, end: number) => Promise<ReadableStream<Uint8Array>>
) {
  const extra = new AbortController()
  const signal = AbortSignal.any([active, extra.signal])
  let ready = false
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  function cancel() {
    extra.abort()
    void reader?.cancel().catch(() => {})
    reader = undefined
  }
  void resume(signal, start, end)
    .then((body) => {
      const size = end + 1 - start
      let received = 0
      const buffered = body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>(
          {
            transform(chunk, controller) {
              if (!chunk.length) return
              received += chunk.length
              if (received > size) throw Error('incomplete')
              controller.enqueue(chunk)
              ready = true
            }
          },
          undefined,
          new ByteLengthQueuingStrategy({ highWaterMark: size })
        ),
        { signal }
      )
      reader = buffered.getReader()
      void reader.closed.catch(() => {
        if (reader) cancel()
      })
    })
    .catch(cancel)
  return {
    start,
    cancel,
    take() {
      if (!ready || !reader) {
        cancel()
        return
      }
      const current = reader
      reader = undefined
      return current
    }
  }
}

export async function commonsMedia(url: URL, headers: Headers, signal: AbortSignal, expectedSize: number) {
  headers.set('User-Agent', agent)
  headers.set('Accept-Encoding', 'identity')
  const stop = new AbortController()
  const active = AbortSignal.any([signal, stop.signal])
  const first = await connect(url, headers, active)
  if (!first.ok || !first.body) return first
  const size = lengthOf(first)
  const bounds = interval(first, headers.get('Range'), size)
  if (
    (first.status === 206 && !bounds) ||
    (size > 0 && expectedSize > 0 && size !== expectedSize) ||
    (first.status === 200 &&
      headers.has('Range') &&
      headers.get('Range') !== 'bytes=0-' &&
      !headers.has('If-Range'))
  ) {
    await first.body.cancel()
    throw Error('incomplete')
  }
  const tag = first.headers.get('etag')
  const modified = first.headers.get('last-modified')
  // 部分共享资源返回未加引号的版本串，不能将它作为合法 If-Range 发送。
  // 仅当文件大小、版本串与修改时间都可复核时允许本次流内续读，下载另验整文件摘要。
  const standard = strongTag(tag)
  const opaque = tag && /^[a-f0-9]{32}$/i.test(tag) && modified && Number.isFinite(Date.parse(modified))
  if (!bounds || (!standard && !opaque) || first.headers.has('content-encoding')) return first

  let offset = bounds.start
  let reader: ReadableStreamDefaultReader<Uint8Array> = first.body.getReader()
  let recoveries = 0
  const { end } = bounds
  async function resume(attempt: AbortSignal, start = offset, last = end) {
    const range = 'bytes=' + start + '-' + last
    const nextHeaders = new Headers(headers)
    nextHeaders.set('Range', range)
    if (standard && tag) nextHeaders.set('If-Range', tag)
    const next = await connect(url, nextHeaders, attempt)
    if (
      next.status !== 206 ||
      !next.body ||
      next.headers.get('etag') !== tag ||
      next.headers.get('last-modified') !== modified ||
      next.headers.get('content-type') !== first.headers.get('content-type') ||
      next.headers.has('content-encoding') ||
      lengthOf(next) !== size ||
      !interval(next, range, size)
    ) {
      await next.body?.cancel()
      throw Error('incomplete')
    }
    return next.body
  }
  // 只统计实际等待读取的时间。慢速大文件最多额外读取两个不重叠区间，缓冲合计不超过 14 MiB。
  const mib = 1024 * 1024
  const firstByte = bounds.start
  const length = end + 1 - firstByte
  const prepared: ReturnType<typeof preload>[] = []
  const discardTail = () => prepared.splice(0).forEach((part) => part.cancel())
  let waiting = 0
  let measure =
    expectedSize === size &&
    end === size - 1 &&
    length >= 8 * mib &&
    (first.status === 206 || first.headers.get('accept-ranges') === 'bytes')
  function prefetch(consumed: number) {
    if (!measure || waiting < 1000) return
    measure = false
    const rate = (consumed - firstByte) / waiting
    if (rate >= 1024) return
    const count = length >= 16 * mib && rate < 300 ? 2 : 1
    const span = Math.min((count === 2 ? 7 : 10) * mib, Math.floor(length / (count + 1)))
    for (let i = count; i > 0; i--) {
      const start = end + 1 - span * i
      if (start > consumed) prepared.push(preload(start, start + span - 1, active, resume))
    }
  }
  function readPart(current: typeof reader) {
    return current.read().catch((error) => {
      active.throwIfAborted()
      if (!transient(error)) throw error
      return { done: true } as const
    })
  }
  async function read(current = reader, pending = readPart(current)): Promise<Uint8Array | undefined> {
    // 备用请求耗尽后，仍可由原连接交付。空闲超时与取消由上层统一执行，真正截断时不再发起新请求。
    if (recoveries >= 3) {
      const last = await pending
      active.throwIfAborted()
      if (last.done) throw Error('incomplete')
      return last.value
    }
    // 只在消费方等待读取时计时。短时拥堵不代表连接已坏，备用请求建连期间原流仍可继续。
    let timer: ReturnType<typeof setTimeout>
    const idle = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, 6500)
    })
    const part = await Promise.race([pending, idle]).finally(() => clearTimeout(timer))
    active.throwIfAborted()
    if (part && !part.done) return part.value
    recoveries++
    const standby = new AbortController()
    const replacement = resume(AbortSignal.any([active, standby.signal])).then((body) => body.getReader())
    try {
      if (!part) {
        const result = await Promise.race([pending, replacement])
        if ('done' in result && !result.done) {
          standby.abort()
          void replacement.then((unused) => unused.cancel()).catch(() => {})
          return result.value
        }
      }
      reader = await replacement
      void current.cancel().catch(() => {})
    } catch (error) {
      standby.abort()
      active.throwIfAborted()
      // 备用连接超时不等于原流失败。保留尚未完成的读取，且始终共用原有的三次续读预算。
      if (!part && transient(error)) return read(current, pending)
      throw error
    }
  }
  return new Response(
    new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          while (offset <= end) {
            active.throwIfAborted()
            const before = performance.now()
            const chunk = await read()
            active.throwIfAborted()
            if (!chunk?.length) continue
            if (chunk.length > end - offset + 1) throw Error('incomplete')
            waiting += performance.now() - before
            prefetch(offset + chunk.length)
            let bytes = chunk
            while (prepared.length && offset + chunk.length >= prepared[0].start) {
              const next = prepared.shift()!
              const replacement = next.take()
              if (!replacement) continue
              bytes = chunk.subarray(0, next.start - offset)
              void reader.cancel().catch(() => {})
              reader = replacement
              break
            }
            offset += bytes.length
            controller.enqueue(bytes)
            return
          }
          discardTail()
          controller.close()
          await reader.cancel().catch(() => {})
        } catch (error) {
          stop.abort(error)
          discardTail()
          void reader.cancel().catch(() => {})
          throw error
        }
      },
      async cancel(reason) {
        stop.abort(reason)
        discardTail()
        await reader.cancel(reason).catch(() => {})
      }
    }),
    { status: first.status, headers: first.headers }
  )
}
