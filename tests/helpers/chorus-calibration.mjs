// 只用前一轮基准拟合。结构锚点从录音推导，禁止采用旧显示时间或平台标记。
export function calibration({ localGrid, weightsFor }) {
  const groups = [[], [], [], []]
  return {
    collect(reference, frames, rows, anchors, vocals) {
      for (const [ranges, base] of [
        [anchors, 0],
        [vocals, 2]
      ]) {
        if (!ranges?.length || (base && ranges[0].estimate === 'audio')) continue
        for (const edge of [0, 1]) {
          const target = reference[edge]
          const grid = localGrid(frames, ranges, edge === 1, base ? rows : undefined)
          const anchor = edge ? ranges[0].end : ranges[0].start
          if (!grid || Math.abs(anchor - target) > (grid.length - 1) / 4) continue
          groups[base + edge].push({ grid, target })
        }
      }
    },
    fit() {
      return groups.map((samples) => calibrate(samples, weightsFor, 18))
    },
    counts() {
      return groups.map((samples) => samples.length)
    }
  }
}

// 对单侧边界的候选偏移执行带岭正则的 softmax。帧间目标按比例分配给相邻两帧。
// 海森矩阵为各网格的加权协方差加 λI。
function calibrate(samples, weightsFor, lambda) {
  const dim = samples[0].grid[0].features.length
  const w = Array(dim).fill(0)
  for (let iteration = 0; iteration < 14; iteration++) {
    const grad = w.map((v) => -lambda * v)
    const mat = w.map((_, i) => Float64Array.from(w, (_, j) => (i === j ? lambda : 0)))
    for (const { grid, target } of samples) {
      const prob = weightsFor(grid, w)
      const mean = new Float64Array(dim)
      const labels = grid.map((p) => Math.max(0, 1 - Math.abs(p.time - target) * 2))
      const total = labels.reduce((s, x) => s + x, 0)
      if (!total) continue
      for (let k = 0; k < grid.length; k++) {
        const f = grid[k].features
        const delta = labels[k] / total - prob[k]
        for (let i = 0; i < dim; i++) {
          grad[i] += delta * f[i]
          const a = prob[k] * f[i]
          mean[i] += a
          for (let j = 0; j <= i; j++) mat[i][j] += a * f[j]
        }
      }
      for (let i = 0; i < dim; i++) for (let j = 0; j <= i; j++) mat[i][j] -= mean[i] * mean[j]
    }
    for (let i = 0; i < dim; i++) for (let j = 0; j < i; j++) mat[j][i] = mat[i][j]
    for (let i = 0; i < dim; i++) {
      const d = mat[i][i]
      for (let j = i; j < dim; j++) mat[i][j] /= d
      grad[i] /= d
      for (let k = 0; k < dim; k++) {
        if (k === i) continue
        const a = mat[k][i]
        for (let j = i; j < dim; j++) mat[k][j] -= a * mat[i][j]
        grad[k] -= a * grad[i]
      }
    }
    const delta = Math.max(...grad.map(Math.abs))
    if (delta < 0.00001) break
    for (let i = 0; i < dim; i++) w[i] += grad[i] / Math.max(1, delta)
  }
  return w.map((x) => Math.round(x * 1e4) / 1e4)
}
