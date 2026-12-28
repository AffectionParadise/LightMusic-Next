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
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted()
    const limit = new AbortController()
    // 首次较快放弃无响应连接，第二次可用完剩余首包预算，调用者更早取消时立即停止。
    const timer = setTimeout(() => limit.abort(interrupted()), attempt ? 9500 : 4500)
    try {
      const response = await fetch(url, {
        signal: AbortSignal.any([signal, limit.signal]),
        redirect: 'error',
        credentials: 'omit',
        headers
      })
      if (signal.aborted || limit.signal.aborted) {
        await response.body?.cancel()
        signal.throwIfAborted()
        throw limit.signal.reason
      }
      if (
        attempt === 0 &&
        [502, 503, 504].includes(response.status) &&
        !response.headers.has('retry-after')
      ) {
        await response.body?.cancel()
        continue
      }
      return response
    } catch (error) {
      signal.throwIfAborted()
      if (attempt || !transient(error)) throw error
    } finally {
      clearTimeout(timer)
    }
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
  let reader = first.body.getReader()
  let recoveries = 0
  const { end } = bounds
  async function resume(attempt: AbortSignal) {
    const range = 'bytes=' + offset + '-' + end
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
    return next.body.getReader()
  }
  async function read() {
    const current = reader
    const pending = current.read().catch((error) => {
      active.throwIfAborted()
      if (!transient(error)) throw error
      return { done: true } as const
    })
    // 只在消费方等待读取时计时。短时拥堵不代表连接已坏，备用请求建连期间原流仍可继续。
    let timer: ReturnType<typeof setTimeout>
    const idle = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, 6500)
    })
    const part = await Promise.race([pending, idle]).finally(() => clearTimeout(timer))
    active.throwIfAborted()
    if (part && !part.done) return part.value
    if (++recoveries > 3) throw Error('incomplete')
    const standby = new AbortController()
    const replacement = resume(AbortSignal.any([active, standby.signal]))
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
      throw error
    }
  }
  return new Response(
    new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          while (offset <= end) {
            active.throwIfAborted()
            const chunk = await read()
            active.throwIfAborted()
            if (!chunk?.length) continue
            if (chunk.length > end - offset + 1) throw Error('incomplete')
            offset += chunk.length
            controller.enqueue(chunk)
            return
          }
          controller.close()
          await reader.cancel().catch(() => {})
        } catch (error) {
          stop.abort(error)
          void reader.cancel().catch(() => {})
          throw error
        }
      },
      async cancel(reason) {
        stop.abort(reason)
        await reader.cancel(reason).catch(() => {})
      }
    }),
    { status: first.status, headers: first.headers }
  )
}
