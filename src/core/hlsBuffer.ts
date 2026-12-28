// 手动目标固定。自动模式实测吞吐接近节目码率时，预留若干完整分片作缓冲。
export function bufferGoal(manual: number, segment: number, ratio: number, buffered: number) {
  if (manual > 0) return manual
  if (!Number.isFinite(segment) || segment <= 0 || !Number.isFinite(ratio) || ratio <= 0) return 40
  const count = ratio < 1.2 || buffered < segment ? 10 : ratio < 1.7 ? 7 : 4
  return Math.min(90, Math.max(15, Math.ceil(segment * count)))
}
