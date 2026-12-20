import { body, json, obj } from '../media/remote'

// All paths are built by the provider. Never accept a host, URL or raw query from the renderer.
export async function ncRead(path: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const value = obj(json(await body('https://music.163.com/api/' + path, signal)))
  signal.throwIfAborted()
  if ([301, 401, 403, 405, 412, -352].includes(Number(value.code))) throw Error('restricted')
  if (Number(value.code) === 429) throw Error('HTTP 429')
  if (value.code !== 200) throw Error('schema ' + Number(value.code))
  return value
}

export function canRetry(error: unknown, signal: AbortSignal) {
  signal.throwIfAborted()
  if (!(error instanceof Error)) return false
  const cause = (error.cause as NodeJS.ErrnoException | undefined)?.code
  if (cause)
    return /^(ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|UND_ERR_(CONNECT_TIMEOUT|SOCKET))$/.test(
      cause
    )
  return (
    error.name === 'TimeoutError' ||
    error instanceof SyntaxError ||
    /^(?:HTTP (408|50[0234])|schema(?: 50[0234]| NaN)?|offline|timeout|network|fetch failed)$/.test(
      error.message
    )
  )
}

export function budget(signal: AbortSignal, ms = 2600) {
  return AbortSignal.any([signal, AbortSignal.timeout(ms)])
}

// Optional metadata cannot hide a usable parent record. Cancellation still belongs to the caller.
export async function optional<T>(signal: AbortSignal, read: (task: AbortSignal) => Promise<T>) {
  signal.throwIfAborted()
  const result = await read(budget(signal)).catch(() => undefined)
  signal.throwIfAborted()
  return result
}
