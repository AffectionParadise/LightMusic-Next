// 进程缓存只使用固定解析主机或接口路径，排除查询参数、曲目 ID、响应体、媒体地址和账号数据。
const retryAt = new Map<string, number>()

export function resolverReady(host: string) {
  return (retryAt.get(host) ?? 0) <= Date.now()
}

export function resolverFailed(host: string, error: unknown, route = host) {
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
    (route !== host && error instanceof SyntaxError) ||
    /^HTTP (429|5\d\d)$/.test(error.message)
  )
    until = now + 60000
  else return
  // 域名解析失败和服务限流对整站有效。单个版本的网关错误与超时不能冻结另一版本。
  const key = dns === 'ENOTFOUND' || error.message === 'HTTP 429' ? host : route
  retryAt.set(key, Math.max(until, retryAt.get(key) ?? 0))
}
