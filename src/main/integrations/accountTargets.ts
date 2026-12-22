import { sourceFields } from '../../core/searchHit'
import type { AccountItem } from '../../services/integrations/sourceAccount'
import type { AccountSource, PersonalKind } from '../../shared/sourceAccounts'

// Identifiers stay in the main process until an explicit navigation. Never search by title.
export function accountTargets(source: AccountSource, item: AccountItem) {
  const destinations: Partial<
    Record<'entity' | 'album' | 'artist', { kind: PersonalKind; term: string; name: string }>
  > = {}
  function target(
    slot: keyof typeof destinations,
    kind: PersonalKind,
    term: string | undefined,
    name: string | undefined
  ) {
    if (!name || !term) return
    if (source === 'QQ' && kind === 'artistId' && !/^[A-Za-z0-9]{14}$/.test(term)) return
    if (kind === 'radioId') {
      if (source !== 'NC') return
    }
    if (
      source === 'QQ'
        ? !/^(?:[1-9]\d{0,19}|[A-Za-z0-9]{14})$/.test(term)
        : !['NC', 'KG'].includes(source) || !/^[1-9]\d{0,19}$/.test(term)
    )
      return
    destinations[slot] = { kind, term, name: name.slice(0, 240) }
  }
  if ('song' in item) {
    if (item.song.source !== source) return destinations
    const { releaseId, credits } = sourceFields(item.song)
    target('album', 'albumId', releaseId, item.song.album)
    // Don't present one performer's page as the destination of a combined credit.
    if (credits?.length === 1) target('artist', 'artistId', credits[0].id, credits[0].name)
  } else {
    if (item.entity) target('entity', item.entity.kind, item.entity.id, item.title)
    else if (item.target && item.target.kind !== 'videos') {
      const types = { albums: 'albumId', artists: 'artistId', radios: 'radioId' } as const
      target('entity', types[item.target.kind], item.target.id, item.title)
    }
  }
  return destinations
}
