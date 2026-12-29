// 仅在同一歌曲、参数与画布中切换窗口时复用。歌词原行号在重复时间下仍然唯一。
type Row = { songRow?: number; t: number; end?: number; next?: number; credits?: unknown }
type Scene = { end: number; fogAt: number; breathUntil: number; appearBreathAt?: number }

export function mergeNebbiaRows<R extends Row, L extends Scene>(
  fresh: R[], oldSource: R[], oldLayout: L[], time: number, refog: number, total = Infinity
) {
  const old = new Map<number, { row: R; layout: L }>()
  oldSource.forEach((row, index) => {
    if (row.songRow !== undefined && oldLayout[index])
      old.set(row.songRow, { row, layout: oldLayout[index] })
  })
  const first = fresh.find(row => row.songRow !== undefined)?.songRow ?? Infinity
  const linger = Math.max(30, refog * 4 + 15)
  const retain = [...old.values()].filter(({ row, layout }) => {
    if (row.credits || row.songRow === undefined || row.songRow >= first || row.t > time + 0.5) return false
    if (row.next === Infinity && row.songRow < total - 1) return false
    const breath = Number.isFinite(layout.breathUntil) ? layout.breathUntil : -Infinity
    return time <= Math.max(layout.end, layout.fogAt, breath) + linger
  }).map(item => item.row)
  const source = [...retain, ...fresh]
  const fixed = new Map<number, L>()
  for (const row of source) {
    if (row.songRow === undefined) continue
    const prev = old.get(row.songRow)
    if (!prev || prev.row.t !== row.t || prev.row.end !== row.end || prev.row.next !== row.next) continue
    // 只冻结开写或已经出现呼气动画的行。未来行仍要根据新加入的后续歌词计算避让。
    if (row.t <= time || (prev.layout.appearBreathAt ?? Infinity) <= time)
      fixed.set(row.songRow, prev.layout)
  }
  return { source, fixed }
}
