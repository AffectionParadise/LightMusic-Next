import { randomUUID } from 'node:crypto'
import type { Local } from '../../shared/model'
import { accountItemLimit, type PersonalFeed } from '../../shared/sourceAccounts'
import type { AccountItem } from '../../services/integrations/sourceAccount'

export type AccountRow = AccountItem & { origin?: Origin }
type Origin = { feed: PersonalFeed; list?: string; page: number; more: boolean }
type Song = AccountItem & { song: Local }
type SongRow = Song & { origin: Origin }
export type QueueWriter = (songs: Local[]) => boolean

// A feed that generates new recommendations has no final page. Never drain it on play.
const finite = new Set<PersonalFeed>([
  'playlist',
  'likes',
  'week',
  'allTime',
  'cloud',
  'purchases',
  'watchLater',
  'recent',
  'recentVideos',
  'recentVoices',
  'videos',
  'likedVideos'
])

function sameList(a: Origin, b: Origin) {
  return a.feed === b.feed && a.list === b.list
}

export function queueRows(
  rows: Map<string, AccountRow>,
  source: string,
  key: string,
  keys: string[] = [key]
) {
  const index = keys.indexOf(key)
  const target = rows.get(key)
  if (index < 0 || !target?.origin || !('song' in target)) throw Error('changed')
  const origin = target.origin
  const items = keys.map((id) => {
    const row = rows.get(id)
    if (
      !row?.origin ||
      !sameList(origin, row.origin) ||
      !('song' in row) ||
      row.song.source !== source ||
      !!row.song.video !== !!target.song.video
    )
      throw Error('changed')
    return row as SongRow
  })
  return { items, index }
}

const identity = ({ song }: Song) => JSON.stringify([song.remote?.id ?? song.id, song.remote?.programId])
const signature = (rows: Song[]) => JSON.stringify(rows.map(identity))

// Keep only fingerprints, never a second copy of a playlist. This mirrors the
// account page's treatment of overlapping pages and intentional repeat entries.
export function continueQueue(rows: SongRow[], write: QueueWriter) {
  const { origin: start, song } = rows[rows.length - 1]
  if (!start.more || !finite.has(start.feed) || rows.length >= accountItemLimit) return
  const video = !!song.video
  const groups = new Map<number, string[]>()
  for (const row of rows) {
    const group = groups.get(row.origin.page) ?? []
    group.push(identity(row))
    groups.set(row.origin.page, group)
  }
  const signatures = new Set(Array.from(groups.values(), (ids) => JSON.stringify(ids)))
  const repeated = start.feed === 'playlist' || start.feed.startsWith('recent')
  const seen = new Set(rows.map(identity))
  const next = start.page + 1
  let count = rows.length
  return {
    ticket: randomUUID(),
    next,
    append(origin: Origin, page: AccountRow[], source: string, missing = 0) {
      if (!sameList(start, origin) || this.next !== origin.page) return false
      if (origin.feed === 'playlist' && !page.length && missing > 0) {
        this.next++
        this.ticket = randomUUID()
        return origin.more
      }
      const media = page.filter(
        (row): row is Song => 'song' in row && row.song.source === source && !!row.song.video === video
      )
      const token = signature(media)
      if (signatures.has(token)) return false
      const incoming = repeated ? media : media.filter((row) => !seen.has(identity(row)))
      if (!incoming.length || !write(incoming.map((row) => row.song))) return false
      signatures.add(token)
      for (const row of incoming) seen.add(identity(row))
      count += incoming.length
      this.next++
      this.ticket = randomUUID()
      return origin.more && count < accountItemLimit
    }
  }
}
