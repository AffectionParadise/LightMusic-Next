export function indexTitles(...groups) {
  const exact = new Map()
  const folded = new Map()
  for (const rows of groups) {
    for (const [keys, zh, en] of rows) {
      const row = { zh, en }
      for (const key of keys) {
        exact.set(key, row)
        const alias = key.toLowerCase()
        // 同行的不同拼法可以共用说明。跨行重名时只认原文，避免把另一控件的说明带进来。
        if (!folded.has(alias)) folded.set(alias, row)
        else if (folded.get(alias) !== row) folded.set(alias, null)
      }
    }
  }
  return (key, english) => {
    const row = exact.get(key) ?? folded.get(key.toLowerCase())
    if (row) return english ? row.en : row.zh
  }
}
