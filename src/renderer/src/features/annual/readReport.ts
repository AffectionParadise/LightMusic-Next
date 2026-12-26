import type { ListeningReport } from '../../../../core/listening'

// Never combine a play breakdown with a summary from a different read.
// Stop retries if the user has moved on to another report.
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
