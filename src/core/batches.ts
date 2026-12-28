// 保留服务端原始分页，游标、局部重试和歌单条目位置均不能按当前渲染行数推导。
export function batchWindow(size: number, batches: number, count: number) {
  const limit = size * batches
  return {
    limit,
    short: count > 0 && count < limit,
    pending: count > limit,
    next: count >= limit ? batches + 1 : batches
  }
}
