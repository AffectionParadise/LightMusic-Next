import { createHash } from 'node:crypto'
import { ask } from '../decision'
import type { AccountState, LibraryPage, RemoteSong, ServerEdit } from '../../shared/connections'

type Row = Record<string, unknown>
type Read = (method: string, params?: Record<string, string>) => Promise<Row>
function row(v: unknown): Row {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v as Row
  throw Error('badData')
}
function entries(v: unknown) {
  if (v == null) return []
  if (!Array.isArray(v)) throw Error('badData')
  return v.map(row)
}
export function versionOf(playlist: Row) {
  const ids = entries(playlist.entry).map(item => String(item.id))
  return createHash('sha256').update(JSON.stringify([playlist.name, playlist.owner, playlist.changed, ids])).digest('hex')
}
export function serverEdits(read: Read, owner: string) {
  async function targets() {
    const data = await read('getPlaylists')
    return entries(row(data.playlists ?? {}).playlist).flatMap(item => {
      if (item.owner !== owner || typeof item.name !== 'string' || !item.name.trim() ||
          typeof item.id !== 'string' || !/^[^\p{Cc}]{1,255}$/u.test(item.id)) return []
      return [{ id: item.id, name: item.name.slice(0, 180) }]
    })
  }
  async function owned(id: string) {
    const playlist = row((await read('getPlaylist', { id })).playlist)
    if (playlist.id !== id || playlist.owner !== owner) throw Error('auth')
    return playlist
  }
  async function write(method: string, params: Record<string, string>) {
    // Do not retry a mutation on disconnect. Read the resulting collection
    // again instead of treating the HTTP status as a successful write.
    try { await read(method, params) } catch (error) {
      if (error instanceof Error && error.message === 'auth') throw error
      throw Error('uncertain')
    }
  }
  async function verify(test: () => Promise<boolean>) {
    if (!await test().catch(() => false)) throw Error('uncertain')
  }
  async function edit(c: ServerEdit, state: AccountState, en: boolean, signal: AbortSignal) {
    const page = state.library
    const song = 'song' in c && state.items?.find(t => t.id === c.song && t.index === c.index)
    if (!page || ('song' in c && !song)) throw Error('badData')
    if (c.type === 'serverStar') {
      if (!song) throw Error('badData')
      const starred = async () => {
        const data = (await read('getStarred2')).starred2
        return entries(row(data).song).some(item => item.id === song.id)
      }
      if (await starred() !== c.value) {
        await write(c.value ? 'star' : 'unstar', { id: song.id })
        await verify(async () => await starred() === c.value)
      }
      for (const item of state.items ?? []) if (item.id === song.id) item.starred = c.value
      if (!c.value && page.view === 'starred') state.items = state.items?.filter(item => item.id !== song.id)
      return true
    }
    if (c.type === 'serverCreate') {
      const name = c.name.trim()
      const before = await targets()
      if (before.some(item => item.name === name)) throw Error('busy')
      await write('createPlaylist', { name })
      await verify(async () => (await targets()).some(t => t.name === name && !before.some(old => old.id === t.id)))
      return true
    }
    const adding = c.type === 'serverAdd'
    const id = adding ? c.playlist : page.value
    if (adding ? !state.owned?.some(t => t.id === id) : page.view !== 'playlist' || c.playlist !== id)
      throw Error('badData')
    const previous = await owned(id)
    const revision = versionOf(previous)
    if (!adding && revision !== page.revision) throw Error('busy')
    const ids = entries(previous.entry).map(item => item.id)
    if (c.type === 'serverDelete' || c.type === 'serverRemove') {
      if (c.type === 'serverRemove' && ids[c.index] !== c.song) throw Error('busy')
      const action = c.type === 'serverDelete' ? (en ? 'Delete playlist' : '删除歌单') :
        (en ? 'Remove from playlist' : '移出歌单')
      const decision = await ask({ kind: 'settings', title: action + (en ? '?' : '？'), confirm: action,
        description: [state.host, String(previous.name).slice(0, 180), song && song.title].filter(Boolean).join(' · ')
      }, signal)
      if (decision !== 'confirm') return false
      signal.throwIfAborted()
      if (revision !== versionOf(await owned(id))) throw Error('busy')
    }
    if (c.type === 'serverDelete') {
      await write('deletePlaylist', { id })
      await verify(async () => !(await targets()).some(item => item.id === id))
      return true
    }
    const params: Record<string, string> = { playlistId: id }
    if (c.type === 'serverAdd') {
      params.songIdToAdd = c.song
      ids.push(c.song)
    } else if (c.type === 'serverRemove') {
      params.songIndexToRemove = String(c.index)
      ids.splice(c.index, 1)
    } else if (c.type === 'serverRename') params.name = c.name.trim()
    else throw Error('invalid')
    await write('updatePlaylist', params)
    await verify(async () => {
      const updated = await owned(id)
      return updated.name === (params.name ?? previous.name) &&
        JSON.stringify(entries(updated.entry).map(item => item.id)) === JSON.stringify(ids)
    })
    return true
  }
  return { targets, edit }
}

export function retainEntry(page: LibraryPage, t: RemoteSong, item: Row, index: number) {
  if (page.view === 'playlist') t.index = index
  if (page.view === 'starred' || item.starred) t.starred = true
  return t
}
