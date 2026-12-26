import { comments } from '../../services/catalogue/comments'
import type { AccountClient } from '../../services/integrations/sourceAccount'

// A menu and its dialog can ask for the same mapping concurrently. Never
// retain comments, account-specific votes, or ordinary network failures.
type Lookup = { pending?: ReturnType<typeof comments>; missingUntil?: number }
const playlists = new WeakMap<AccountClient, Map<string, Lookup>>()

export async function accountComments(
  source: string, term: string, page: number, client: AccountClient, retry: boolean
): ReturnType<typeof comments> {
  const read = () => comments(source, term, page, AbortSignal.any([client.signal, AbortSignal.timeout(6500)]), client)
  client.signal.throwIfAborted()
  if (source !== 'KG' || page !== 1 || !/^new\.playlist\.collection_[\w-]{1,69}$/.test(term)) return read()

  let entries = playlists.get(client)
  if (!entries) playlists.set(client, (entries = new Map()))
  const current = entries.get(term)
  if (current?.pending) return current.pending
  if (!retry && current?.missingUntil && Date.now() < current.missingUntil)
    return { items: [], songs: [], more: false, commentUnavailable: 'missingPlaylistId' }

  entries.delete(term)
  if (entries.size >= 32) entries.delete(entries.keys().next().value!)
  const lookup = { pending: read() }
  entries.set(term, lookup)
  try {
    const result = await lookup.pending
    client.signal.throwIfAborted()
    if (result.commentUnavailable === 'missingPlaylistId' && entries.get(term) === lookup)
      entries.set(term, { missingUntil: Date.now() + 30000 })
    return result
  } finally {
    if (entries.get(term) === lookup) entries.delete(term)
  }
}
