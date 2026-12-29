import { json, obj, responseBytes } from '../../media/remote'

// 移动版的人物和图集由页面单独加载。只请求固定站内路径，不跟随登录、校验或跨站重定向。
export async function mobilePage(path: string, referer: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const root = 'https://m.douban.com/'
  const response = await fetch(root + 'rexxar/api/v2/' + path, {
    headers: { Referer: root + referer },
    signal,
    credentials: 'omit',
    redirect: 'manual'
  })
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel()
    signal.throwIfAborted()
    throw Error('restricted')
  }
  const text = (await responseBytes(response)).toString('utf8')
  signal.throwIfAborted()
  return obj(json(text))
}

// 移动端可能返回 200 和空的第零页，不能据此把之前仍有后续的目录当作已全部展示。
export function mobileTotal(
  data: Record<string, unknown>,
  length: number,
  start: number,
  size: number
) {
  if (start > 0 && data.start === 0 && data.count === 0 && !length) throw Error('restricted')
  const total = data.total
  if (
    typeof total !== 'number' || !Number.isSafeInteger(total) || total < start ||
    data.start !== start || data.count !== size || length !== Math.min(size, total - start)
  ) throw Error('schema')
  return total
}
