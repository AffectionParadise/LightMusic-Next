// 歌单中重复曲目占用独立位置。反选与全选只处理当前可见行，不按歌曲编号合并。
export function visibleTrackIndices(count: number, exclude: readonly number[] = []) {
  const skip = new Set(exclude)
  const indices: number[] = []
  for (let i = 0; i < count; i++) if (!skip.has(i)) indices.push(i)
  return indices
}
