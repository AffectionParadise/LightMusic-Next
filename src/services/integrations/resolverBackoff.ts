// Only fixed resolver hostnames enter this process-local cache. Never record
// track IDs, response bodies, media addresses or account data.
const retryAt = new Map<string, number>()

export function resolverReady(host: string) {
  return (retryAt.get(host) ?? 0) <= Date.now()
}

export function resolverFailed(host: string, error: unknown) {
  if (!(error instanceof Error)) return
  const dns = (error.cause as { code?: string } | undefined)?.code
  const now = Date.now()
  const retry = (error as { retryAt?: number }).retryAt
  let until: number
  if (dns === 'ENOTFOUND') until = now + 600000
  else if (error.message === 'HTTP 429' && retry && Number.isSafeInteger(retry))
    until = Math.max(now + 60000, retry)
  else if (
    error.name === 'TimeoutError' ||
    error.name === 'TypeError' ||
    /^HTTP (429|5\d\d)$/.test(error.message)
  )
    until = now + 60000
  else return
  retryAt.set(host, Math.max(until, retryAt.get(host) ?? 0))
}
