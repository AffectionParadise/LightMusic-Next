import type { ListeningReport } from '../../../../core/listening'

// Never combine a play breakdown with a summary from a different read.
// Stop retries if the user has moved on to another report.
export async function readReport(
  load: (details: boolean) => Promise<ListeningReport>,
  details: boolean,
  current: () => boolean
) {
  if (details) {
    try {
      const first = await load(true)
      if (!current()) return
      if (first.plays?.state !== 'inconsistent') return first
      return await load(true)
    } catch {
      if (!current()) return
    }
  }
  return load(false)
}
