// 本地文件、内存和磁盘重放共用闭区间。调用方分别决定无效范围应返回 416 还是放弃缓存。
export function mediaRange(size: number, range: string | null, mime: string) {
  if (!Number.isSafeInteger(size) || size <= 0) return
  let start = 0
  let end = size - 1
  if (range !== null) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range)
    if (!match || (!match[1] && !match[2])) return
    if (!match[1]) start = Math.max(0, size - Number(match[2]))
    else {
      start = Number(match[1])
      if (match[2]) end = Math.min(end, Number(match[2]))
    }
    if (start > end) return
  }
  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': '*',
    'Content-Type': mime,
    'Content-Length': String(end - start + 1)
  })
  if (range !== null) headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
  return { start, end, headers, status: range === null ? 200 : 206 }
}
