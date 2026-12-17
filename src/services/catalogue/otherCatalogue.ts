import { userLink } from '../../shared/user'
import { radioLink } from '../../shared/radio'
import { artistLink } from '../../shared/artist'
import { albumLink } from '../../shared/album'
import { playlistLink } from '../../shared/playlist'
import type { Entity } from '../../shared/model'

export function entityPage(t: Entity) {
  if (t.kind === 'user') return userLink(t.source || 'NC', t.id)
  if (t.kind === 'radio' && t.source !== 'DB') return radioLink(t.source || 'NC', t.id)
  if (t.kind === 'artist' && t.source !== 'DB') return artistLink(t.source || 'NC', t.id)
  if (t.kind === 'album' && t.source !== 'DB') return albumLink(t.source || 'NC', t.id)
  if (t.kind === 'playlist') return playlistLink(t.source || 'NC', t.id)
  if (!/^[\w-]{1,120}$/.test(t.id)) return
  if (t.source === 'DB' && t.kind === 'radio' && /^game_\d+$/.test(t.id))
    return 'https://www.douban.com/game/' + t.id.slice(5) + '/'
  if (t.source === 'DB' && t.kind === 'radio' && /^book_\d+$/.test(t.id))
    return 'https://book.douban.com/subject/' + t.id.slice(5) + '/'
  const urls: Record<string, string> = {
    'DB-radio': 'https://movie.douban.com/subject/',
    'DB-album': 'https://music.douban.com/subject/',
    'DB-artist': 'https://movie.douban.com/celebrity/',
    'DT-album': 'https://www.duitang.com/album/?id='
  }
  const prefix = urls[t.source + '-' + t.kind]
  if (prefix) return prefix + t.id
}
