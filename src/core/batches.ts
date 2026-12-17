// Keep server pages intact. A cursor, partial retry or playlist occurrence
// must never be derived from the number of rows currently painted.
export function batchWindow(size: number, batches: number, count: number) {
  const limit = size * batches
  return {
    limit,
    short: count > 0 && count < limit,
    pending: count > limit,
    next: count >= limit ? batches + 1 : batches
  }
}
