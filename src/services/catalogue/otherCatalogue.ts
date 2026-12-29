import { userLink } from '../../shared/user'
import { radioLink } from '../../shared/radio'
import { artistLink } from '../../shared/artist'
import { albumLink } from '../../shared/album'
import { playlistLink } from '../../shared/playlist'
import type { Entity } from '../../shared/model'

export function entityPage(t: Entity) {
  if (t.kind === 'user') return userLink(t.source || 'NC', t.id)
  if (t.kind === 'radio') return radioLink(t.source || 'NC', t.id)
  if (t.kind === 'artist') return artistLink(t.source || 'NC', t.id)
  if (t.kind === 'album' && t.source !== 'DB') return albumLink(t.source || 'NC', t.id)
  if (t.kind === 'playlist') return playlistLink(t.source || 'NC', t.id)
  if (!/^[\w-]{1,120}$/.test(t.id)) return
  const urls: Record<string, string> = {
    'DB-album': 'https://music.douban.com/subject/',
    'DT-album': 'https://www.duitang.com/album/?id='
  }
  const prefix = urls[t.source + '-' + t.kind]
  if (prefix) return prefix + t.id
}
