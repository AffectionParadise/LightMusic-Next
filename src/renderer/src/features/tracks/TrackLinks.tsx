import { selectedTextIn, selectLinkText } from '../../ui/textSelection'
import { Fragment } from 'react'
import { MicVocal, UserRound } from 'lucide-react'
import { currentEntity, type DetailPage } from '../../../../shared/profiles'
import { supports } from '../../../../shared/catalogue'
import type { Track } from '../../../../shared/model'
import { programOnly } from '../../../../shared/sources'
import type { CatalogueRequest } from '../catalogue/SearchPanel'
import { MenuButton } from '../../ui/Popups'

export function TrackLinks({
  track: t,
  en,
  columns,
  page,
  navigate
}: {
  track: Pick<Track, 'title' | 'artist' | 'album' | 'credits' | 'source' | 'programId' | 'video' | 'commentId' | 'resourceId' | 'releaseId'>
  en: boolean
  columns?: boolean
  page?: DetailPage
  navigate: (target: Omit<CatalogueRequest, 'id'>) => void
}) {
  const source = t.source || 'ALL'
  const program = !!t.programId || programOnly.some((key) => key === source)
  const author =
    ['BI', 'FS', 'HK'].includes(source) ||
    (source === 'NC' && t.video && /^(clip|mlog)_/.test(t.commentId || ''))
  const labels = en
    ? { artist: 'Artist', album: 'Album', user: author ? 'Author' : 'Host', radio: 'Radio' }
    : { artist: '歌手', album: '专辑', user: author ? '作者' : '主播', radio: '电台' }
  function link(type: keyof typeof labels, name: string, id?: string, menu = false) {
    if (!name || name === '—' || name === '-') return name
    if (currentEntity(page, source, type, id, name))
      return menu ? name : <span className="credit-label" data-tip={name}>{name}</span>
    const direct = id && source !== 'ALL' && supports(source, type + 'Id')
    const title = (en ? (direct ? '' : 'Find ') : direct ? '查看' : '搜索') + labels[type] + ' · ' + name
    return (
      <button
        className="credit"
        role={menu ? 'menuitem' : undefined}
        data-tip={title}
        aria-label={title}
        onMouseDown={menu ? undefined : selectLinkText}
        onClick={(e) => {
          if (!menu && selectedTextIn(e)) return
          navigate({
            source: direct || supports(source, type) ? source : 'ALL',
            kind: direct ? type + 'Id' : type,
            term: direct ? id : name.slice(0, 180),
            name
          })
        }}
      >
        {menu && (type === 'user' ? <UserRound aria-hidden /> : <MicVocal aria-hidden />)}
        {menu ? <span>{name}</span> : name}
      </button>
    )
  }
  const artists: NonNullable<Track['credits']> = t.credits?.length
    ? t.credits
    : (program || author ? [t.artist] : (t.artist || '').split(/\s+\/\s+|、/))
        .filter(Boolean)
        .map((name) => ({ name }))
  const artistType = program || author ? 'user' : 'artist'
  const names = artists.map((artist, i) => (
    <Fragment key={i}>
      {i > 0 && <span className="credit-divider"> / </span>}
      {link(artistType, artist.name, artist.id)}
    </Fragment>
  ))
  // Album-only providers put the actual album title in the track title column.
  const albumResult = t.album === '专辑' && ['LZ', 'DB', 'DT'].includes(source)
  const album =
    t.video && t.album === 'MV'
      ? ''
      : albumResult
        ? link('album', t.title, t.resourceId)
        : link(program ? 'radio' : 'album', t.album, t.releaseId)
  if (columns)
    return (
      <>
        <span className="track-credits artists">
          {names.length > 2 ? (
            <>
              {names[0]}
              <MenuButton
                title={(en ? 'All artists' : '全部歌手') + ' · ' + t.title}
                cls="more-credits"
                content={artists.map((artist, i) => (
                  <Fragment key={i}>{link(artistType, artist.name, artist.id, true)}</Fragment>
                ))}
              >
                +{names.length - 1}
              </MenuButton>
            </>
          ) : names.length ? (
            names
          ) : (
            '—'
          )}
        </span>
        <span className="track-credits">{album || '—'}</span>
      </>
    )
  return (
    <>
      {names}
      {album && names.length > 0 && ' · '}
      {album}
    </>
  )
}
