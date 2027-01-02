import { Agent, buildConnector, getGlobalDispatcher } from 'undici'
import { strongTag, validMediaRange } from './mediaResponse'

const agent = 'LightMusic-Next (https://github.com/AffectionParadise/LightMusic-Next)'
// 文件页和媒体共用上层首包时限。给两个串行阶段都留出重连机会，仍只允许一个备用请求。
const handshakeDelay = 1800
// Node 先调用 fetch 时会给旧版调度接口加一层包装。只认可内层可确认的默认直连池，
// 不认识的版本、代理和运行时替换的调度器均沿用原有请求配置。
const originalPool = getGlobalDispatcher()
function directConnection() {
  if (getGlobalDispatcher() !== originalPool) return false
  if (originalPool.constructor === Agent) return true
  if (originalPool.constructor.name !== 'Dispatcher1Wrapper') return false
  return Reflect.get(globalThis, Symbol.for('undici.globalDispatcher.2'))?.constructor?.name === 'Agent'
}

// 文件页与媒体共用播放首包期限。两条连接若都按默认的十秒等握手，重试后就很难再取到媒体。
// 仅备用直连在请求尚未发出、握手超时时重建一次。证书错误、取消、切换代理均不重建。
export function commonsHandshake(
  signal: AbortSignal,
  dial: buildConnector.connector = buildConnector({ allowH2: false, timeout: 4000, signal })
): buildConnector.connector {
  return (options, done) => {
    dial(options, (...result) => {
      const error = result[0] as NodeJS.ErrnoException | null
      if (error?.code === 'UND_ERR_CONNECT_TIMEOUT' && !signal.aborted && directConnection())
        return dial(options, done)
      done(...result)
    })
  }
}

const readIdle = 6500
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
    // 同一连接池可能把两个请求排在同一条卡住的连接后。仅默认直连的备用请求独立建连。
    // 应用代理和运行环境提供的调度器必须继续接管两个请求，不能因重连而改用直连。
    const isolated = owner === spare && directConnection()
      ? new Agent({ allowH2: false, pipelining: 0, connect: commonsHandshake(attempt) })
      : undefined
    try {
      const response = await fetch(url, {
        signal: attempt,
        ...(isolated && { dispatcher: isolated }),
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
    } finally {
      // 温和关闭会等待在途正文消费或取消，不能在交出响应前阻塞，也不能销毁获胜的流。
      void isolated?.close().catch(() => {})
    }
  }
  const first = request(primary)
  let alarm: ReturnType<typeof setTimeout>
  const delay = new Promise<void>((resolve) => {
    alarm = setTimeout(resolve, handshakeDelay)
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
      timer = setTimeout(resolve, readIdle)
    })
    const part = await Promise.race([pending, idle]).finally(() => clearTimeout(timer))
    active.throwIfAborted()
    if (part && !part.done) return part.value
    recoveries++
    const standby = new AbortController()
    const attempt = AbortSignal.any([active, standby.signal])
    let candidate: typeof reader | undefined
    const stopCandidate = () => {
      const current = candidate
      candidate = undefined
      void current?.cancel().catch(() => {})
    }
    const discard = () => {
      standby.abort()
      stopCandidate()
    }
    const replacement = resume(attempt).then(async (body) => {
      if (attempt.aborted) {
        void body.cancel().catch(() => {})
        attempt.throwIfAborted()
      }
      const next = body.getReader()
      candidate = next
      // 原流已经结束时直接交接。只是暂时卡住时，备用连接的响应头不代表正文可读。
      if (part) return { next, bytes: undefined }
      // 消费方关闭时也要释放等首包的读取器，不能依赖传输层先结束读取。
      attempt.addEventListener('abort', stopCandidate, { once: true })
      const until = setTimeout(() => standby.abort(interrupted()), readIdle)
      try {
        for (;;) {
          const chunk = await readPart(next)
          attempt.throwIfAborted()
          if (chunk.done) throw interrupted()
          if (chunk.value.byteLength) return { next, bytes: chunk.value }
        }
      } finally {
        clearTimeout(until)
        attempt.removeEventListener('abort', stopCandidate)
      }
    })
    try {
      if (!part) {
        const result = await Promise.race([pending, replacement])
        if ('done' in result && !result.done) {
          discard()
          return result.value
        }
      }
      const { next, bytes } = await replacement
      active.throwIfAborted()
      reader = next
      void current.cancel().catch(() => {})
      return bytes
    } catch (error) {
      discard()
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
