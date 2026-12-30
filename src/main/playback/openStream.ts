import { setTimeout as wait } from 'node:timers/promises'
import { PlaybackHttpError } from '../../services/media/mediaResponse'

const temporary = new Set([
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'UND_ERR_SOCKET',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT'
])

export function transientStreamError(error: unknown) {
  if (!(error instanceof Error)) return false
  if (error instanceof PlaybackHttpError) return error.retryable
  const cause = (error.cause ?? error) as NodeJS.ErrnoException
  return /^HTTP (502|504)$/.test(error.message) || temporary.has(cause.code ?? '')
}

// 收到响应头前的协议错误即使源自连接重置，也可能表现为 MEDIA_ERR_SRC_NOT_SUPPORTED。
// 备用轨没有活动播放器的重试循环，仅在尚未交付任何字节时于原期限内重试一次。
export async function openStream<T>(
  signal: AbortSignal,
  retry: boolean,
  open: () => Promise<T>,
  sameSession?: () => boolean
) {
  signal.throwIfAborted()
  try {
    return await open()
  } catch (error) {
    signal.throwIfAborted()
    if (!retry || !transientStreamError(error)) throw error
    await wait(160, undefined, { signal })
    signal.throwIfAborted()
    if (sameSession && !sameSession()) throw error
    return open()
  }
}
