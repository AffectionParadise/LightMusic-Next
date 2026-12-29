import { sourceFields } from '../../core/searchHit'
import { validUserId } from '../../shared/user'
import { validPlaylistId } from '../../shared/playlist'
import { validAlbumId } from '../../shared/album'
import { validArtistId } from '../../shared/artist'
import type { AccountItem } from '../../services/integrations/sourceAccount'
import type { AccountSource, PersonalKind } from '../../shared/sourceAccounts'

export function publicPlaylistId(source: AccountSource, item: Exclude<AccountItem, { song: unknown }>, feed: string) {
  const { playlist, directory } = item
  if (!playlist || directory?.private) return
  if (source === 'BI') {
    if (feed !== 'playlists' && feed !== 'collectedPlaylists') return
    return /^[1-9]\d{0,22}$/.test(playlist) ? 'ml' + playlist : undefined
  }
  if (source === 'KG') {
    const id = directory?.publicId
    return id && /^(?:collection_[\w-]{1,69}|[1-9]\d{0,15})$/.test(id) ? id : undefined
  }
  return validPlaylistId(source, playlist) ? playlist : undefined
}

// 明确导航前标识仅留在主进程，不按标题搜索。
export function accountTargets(source: AccountSource, item: AccountItem) {
  type Destination = { kind: PersonalKind; term: string; name: string }
  type Slot = 'entity' | 'album' | 'artist'
  const destinations: Partial<Record<Slot, Destination>> & {
    artists?: { name: string; destination?: Destination }[]
  } = {}
  function target(
    slot: Slot,
    kind: PersonalKind,
    term: string | undefined,
    name: string | undefined,
    individual = false
  ) {
    if (!name || typeof term !== 'string' || !term) return
    if (kind === 'userId') {
      if (!['NC', 'BI', 'ME', 'FS', 'DT', 'HK'].includes(source) || slot !== 'entity' || !validUserId(source, term)) return
    } else if (source === 'XM' || source === 'ME') {
      if (slot !== 'entity' || kind !== 'radioId' || !/^[1-9]\d{0,19}$/.test(term)) return
    } else if (source === 'DT') {
      if (slot !== 'entity' || kind !== 'albumId' || !validAlbumId(source, term)) return
    } else if (source === 'QS' || source === 'MG' || source === 'QI') {
      if (
        kind === 'albumId'
          ? !validAlbumId(source, term)
          : kind !== 'artistId' || !validArtistId(source, term)
      )
        return
    } else {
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
    }
    const destination = { kind, term, name: name.slice(0, 240) }
    if (!individual) destinations[slot] = destination
    return destination
  }
  if ('song' in item) {
    // 节目发行与署名标识对应电台及主播，不能当作专辑和艺人。
    if (item.song.source !== source || item.song.remote?.programId) return destinations
    const { releaseId, credits } = sourceFields(item.song)
    // 仅这些视频署名可标识上传者。联合署名不能指向首位参与者，上传者也不能跳转到艺人页。
    const videoType = item.song.remote?.videoType
    const uploader = source === 'BI' || source === 'HK' || (source === 'NC' && (videoType === 1 || videoType === 2))
    if (item.song.video && uploader) {
      const author = credits?.length === 1 ? credits[0] : undefined
      if (author && author.name === item.song.artist) target('entity', 'userId', author.id, author.name)
      return destinations
    }
    target('album', 'albumId', releaseId, item.song.album)
    // 联合署名不能指向单个表演者的页面。
    if (credits?.length === 1) target('artist', 'artistId', credits[0].id, credits[0].name)
    else if (credits?.length && source !== 'BI')
      destinations.artists = credits.map(({ name, id }) => ({
        name: name.slice(0, 240),
        destination: target('artist', 'artistId', id, name, true)
      }))
  } else {
    if (item.profile) target('entity', 'userId', item.profile, item.profileName ?? item.title)
    else if (item.entity) target('entity', item.entity.kind, item.entity.id, item.title)
    else if (item.target && item.target.kind !== 'videos') {
      const types = { albums: 'albumId', artists: 'artistId', radios: 'radioId' } as const
      target('entity', types[item.target.kind], item.target.id, item.title)
    }
  }
  return destinations
}
