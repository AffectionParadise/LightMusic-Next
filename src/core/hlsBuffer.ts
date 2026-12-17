// Keep a manual target fixed. In auto mode reserve several complete segments
// as headroom when measured throughput approaches the programme bitrate.
export function bufferGoal(manual: number, segment: number, ratio: number, buffered: number) {
  if (manual > 0) return manual
  if (!Number.isFinite(segment) || segment <= 0 || !Number.isFinite(ratio) || ratio <= 0) return 40
  const count = ratio < 1.2 || buffered < segment ? 10 : ratio < 1.7 ? 7 : 4
  return Math.min(90, Math.max(15, Math.ceil(segment * count)))
}
