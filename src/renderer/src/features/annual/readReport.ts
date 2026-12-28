import type { ListeningReport } from '../../../../core/listening'

// 明细和概览须来自同次读取。用户切换报告后停止重试。
export async function readReport(
  load: (details: boolean, library: boolean) => Promise<ListeningReport>,
  details: boolean,
  current: () => boolean,
  library = false
) {
  if (details || library) {
    try {
      const first = await load(details, library)
      if (!current()) return
      if (first.plays?.state !== 'inconsistent') return first
      return await load(details, library)
    } catch {
      if (!current()) return
    }
  }
  return load(false, false)
}
