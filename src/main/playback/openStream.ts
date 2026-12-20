import { setTimeout as wait } from 'node:timers/promises'

const temporary = new Set([
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'UND_ERR_SOCKET',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT'
])

// A failed protocol request before headers can surface as MEDIA_ERR_SRC_NOT_SUPPORTED,
// even when it was a socket reset. The spare deck has no active-player retry loop.
// Retry once inside the original deadline and only before any bytes are delivered.
export async function openStream<T>(signal: AbortSignal, retry: boolean, open: () => Promise<T>) {
  signal.throwIfAborted()
  try {
    return await open()
  } catch (error) {
    signal.throwIfAborted()
    if (!retry || !(error instanceof Error)) throw error
    const cause = (error.cause ?? error) as NodeJS.ErrnoException
    if (!/^HTTP (502|504)$/.test(error.message) && !temporary.has(cause.code ?? '')) throw error
    await wait(160, undefined, { signal })
    signal.throwIfAborted()
    return open()
  }
}
