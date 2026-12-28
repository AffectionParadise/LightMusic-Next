// 只有来源适配器能将完整版本与已验证地址绑定，禁止信任任意 CDN 头或曲库导入值。
export const renditionChecksums = new WeakMap<Response, string>()

// 仅媒体 GET 失败可短暂重试解码启动，来源 RPC 与下载沿用各自重试策略。
export class PlaybackHttpError extends Error {
  readonly retryable: boolean
  constructor(response: Response) {
    super('HTTP ' + response.status)
    this.retryable = [408, 500, 502, 503, 504].includes(response.status) && !response.headers.has('retry-after')
  }
}

export const strongTag = (tag: string | null) => !!tag && /^"[!#-~]{1,250}"$/.test(tag)

// 仅使用新授权单文件响应的备选地址。镜像可能忽略范围或更换强 ETag，确认大小相同且版本可用前保留当前流。
export async function downloadMirror(
  first: { url: string; response: Response },
  backups: string[],
  signal: AbortSignal,
  range: string | null,
  ifRange: string | undefined,
  open: (url: string, signal: AbortSignal) => Promise<Response>,
  fileChecksum?: string
) {
  const { response } = first
  const tag = response.headers.get('etag')
  if (!backups.length || response.headers.has('content-encoding')) return first
  // 来源提供最新校验值时断点请求省略 If-Range。首个 CDN 忽略范围时镜像仍可能返回该区间，由管理器核验已存摘要和最终文件。
  const byFile = !!range && !ifRange && !!fileChecksum && /^[a-f0-9]{32}$/.test(fileChecksum)
  if (range) {
    if (
      (!byFile && !strongTag(ifRange || null)) ||
      (response.status !== 206 && response.status !== 200) ||
      (response.status === 206 && (byFile ? tag === null || strongTag(tag) : tag === ifRange))
    )
      return first
  } else if (response.status !== 200 || strongTag(tag)) return first
  const size = (r: Response) =>
    Number(
      r.status === 206 ? r.headers.get('content-range')?.split('/')[1] : r.headers.get('content-length')
    )
  const length = size(response)
  if (!Number.isSafeInteger(length) || length <= 0) return first
  for (const url of backups.slice(0, 2)) {
    const timer = new AbortController()
    const stop = setTimeout(() => timer.abort(), 1500)
    let other: Response | undefined
    try {
      other = await open(url, AbortSignal.any([signal, timer.signal]))
      const version = other.headers.get('etag')
      if (
        !timer.signal.aborted &&
        !signal.aborted &&
        other.status === (range ? 206 : 200) &&
        size(other) === length &&
        !other.headers.has('content-encoding') &&
        (strongTag(version) || (byFile && version === null)) &&
        (!range || byFile || version === ifRange) &&
        validMediaRange(other, range)
      ) {
        void response.body?.cancel().catch(() => {})
        return { url, response: other }
      }
    } catch (error) {
      if (error instanceof Error && /^HTTP (401|402|403|429|451)$/.test(error.message)) break
    } finally {
      clearTimeout(stop)
    }
    void other?.body?.cancel().catch(() => {})
    if (signal.aborted) break
  }
  if (signal.aborted) {
    void response.body?.cancel().catch(() => {})
    signal.throwIfAborted()
  }
  return first
}

// 206 响应仅对应发起请求的那次跳转，服务器不支持字节范围时也可合法返回完整的 200 响应。
export function validMediaRange(response: Response, range: string | null) {
  const span = response.headers.get('content-range')
  if (response.status === 200) return span === null
  if (response.status !== 206 || !range) return false
  const match = span?.match(/^bytes (\d+)-(\d+)\/(\d+|\*)$/i)
  const request = range.match(/^bytes=(\d*)-(\d*)$/i)
  if (!match || !request || (!request[1] && !request[2])) return false
  const start = Number(match[1]),
    end = Number(match[2])
  const size = match[3] === '*' ? undefined : Number(match[3])
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) return false
  if (size !== undefined && (!Number.isSafeInteger(size) || size <= end)) return false
  const length = response.headers.get('content-length')
  if (length !== null && (!/^\d+$/.test(length) || Number(length) !== end - start + 1)) return false
  if (!request[1]) {
    const tail = Number(request[2])
    return (
      Number.isSafeInteger(tail) &&
      size !== undefined &&
      start === Math.max(0, size - tail) &&
      end === size - 1
    )
  }
  const limit = request[2] ? Number(request[2]) : Number.MAX_SAFE_INTEGER
  return Number(request[1]) === start && Number.isSafeInteger(limit) && end <= limit
}
