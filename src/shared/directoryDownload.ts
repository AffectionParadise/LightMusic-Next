import { supports, type BrowseKind } from './catalogue'
import type { Entity } from './model'
import { firstParty } from './sources'

// Some profiles open a recording list, others open nested playlists or a gallery.
const recordings = new Set(['BI', 'FS', 'HK', 'ME', 'XM', 'HF', 'GG'])
export function directoryKind(item: Entity): BrowseKind | undefined {
  const source = item.source || 'NC'
  if (!item.id || !firstParty.includes(source)) return
  if (item.kind === 'user' && !recordings.has(source)) return
  if (source === 'ME' && item.kind === 'artist' && item.id.startsWith('org_')) return
  // Qishui suggestions include working entity IDs, just like full search results.
  if (item.suggestion && source !== 'QS') return
  const kind = `${item.kind}Id` as const
  return supports(source, kind) ? kind : undefined
}
