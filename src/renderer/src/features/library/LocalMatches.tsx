import { useLayoutEffect, useMemo, useState, type RefObject } from 'react'
import { localAlbums, localMatches, type LocalMatch } from '../../../../core/localEntities'
import { Btn } from '../../ui/Btn'
import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { Artwork } from './MusicBrowse'
import type { MusicProps } from './MusicTools'

export type Origin = Pick<LocalMatch,'kind'|'key'> & {query:string}
type Props = MusicProps & {enter:(origin:Origin)=>void; returned?:Origin}

function Match({rows, en, enter, query, returned}: Pick<Props,'en'|'enter'|'query'|'returned'> & {rows: LocalMatch[]}) {
  const [choice,choose] = useState(returned?.kind === rows[0]?.kind ? returned?.key : undefined)
  if (!rows.length) return null
  const index = Math.max(0,rows.findIndex(item => item.key === choice))
  const hit = rows[index]
  const label = hit.kind === 'album' ? en ? 'Album' : '专辑' : en ? 'Playlist' : '歌单'
  const position = rows.length > 1 ? ' · ' + (index + 1) + ' / ' + rows.length : ''
  const info = [hit.detail, hit.count + (en ? hit.count === 1 ? ' track' : ' tracks' : ' 首')].filter(Boolean).join(' · ')
  const move = (delta:number) => choose(rows[(index + delta + rows.length) % rows.length].key)
  return <div className="local-match">
    <button type="button" data-local-match={hit.kind}
      aria-label={label + ' · ' + hit.name + ' · ' + info + position}
      data-tip={hit.name + ' · ' + info}
      onClick={() => enter({kind:hit.kind,key:hit.key,query})}>
      <Artwork round={false} group={hit} />
      <small>{label}{position}</small>
      <strong>{hit.name}</strong>
    </button>
    {rows.length > 1 && <>
      <Btn title={en ? 'Previous ' + label.toLowerCase() : '上一个' + label} click={()=>move(-1)}>
        <Icon name="pagePrevious" size={16} />
      </Btn>
      <Btn title={en ? 'Next ' + label.toLowerCase() : '下一个' + label} click={()=>move(1)}>
        <Icon name="pageNext" size={16} />
      </Btn>
    </>}
  </div>
}

export function LocalMatches({s,music,query,en,enter,returned}: Props) {
  const term = music.narrowed ? '' : query.trim()
  const active = !!term
  const rows = music.source.rows
  const albums = useMemo(()=>active ? localAlbums(rows,en) : [],[rows,en,active])
  const hits = useMemo(()=>localMatches(albums,{lists:s.lists,tracks:s.tracks},term),[albums,s.lists,s.tracks,term])
  const props = {en,query,enter,returned:returned?.query === query ? returned : undefined}
  return <Reveal>{!!(hits.albums.length || hits.playlists.length) &&
    <div className="local-matches" key={term}>
      <Match {...props} rows={hits.albums} />
      <Match {...props} rows={hits.playlists} />
    </div>}
  </Reveal>
}

type MatchNavigation = {
  page: string
  music: MusicProps['music']
  change: (id: string) => void
  find: (text: string) => void
  input: RefObject<HTMLInputElement | null>
  content: RefObject<HTMLElement | null>
  resetSelection: () => void
  resetList: () => void
}

export function useMatchNavigation({
  page, music, change, find, input, content, resetSelection, resetList
}: MatchNavigation) {
  const local = page === 'local'
  const [origin,setOrigin] = useState<Origin>()
  const [returned,setReturned] = useState<Origin>()
  const inResult = origin && (origin.kind === 'playlist' ? page === origin.key
    : local && music.view === 'albums' && music.current?.key === origin.key)
  function openMatch(hit: Origin) {
    if (hit.kind === 'playlist') change(hit.key)
    else {
      music.switchView('albums')
      music.pick(hit.key)
    }
    setReturned(undefined)
    setOrigin(hit)
    find('')
    resetList()
  }
  function returnToMatches() {
    if (!inResult || !origin) return
    if (!local) change('local')
    music.switchView('songs')
    music.pick(undefined)
    setOrigin(undefined)
    setReturned(origin)
    find(origin.query)
    resetSelection()
  }
  useLayoutEffect(()=>{
    if (!inResult) {
      if(origin)setOrigin(undefined)
      return
    }
    content.current?.querySelector<HTMLButtonElement>('.music-release .btn,.heading > .result-back')?.focus()
  },[origin,inResult])
  useLayoutEffect(()=>{
    if (!returned) return
    const target = content.current?.querySelector<HTMLButtonElement>('[data-local-match="'+returned.kind+'"]')
    ;(target ?? input.current)?.focus()
    setReturned(undefined)
  },[returned])
  function clearMatch() {
    setOrigin(undefined)
    setReturned(undefined)
  }
  return { inResult, openMatch, returnToMatches, returned, clearMatch }
}
