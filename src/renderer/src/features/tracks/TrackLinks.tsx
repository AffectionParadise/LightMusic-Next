import { selectedTextIn, selectLinkText } from '../../ui/textSelection'
import { Fragment } from 'react'
import { MicVocal, UserRound } from 'lucide-react'
import { currentEntity, type DetailPage } from '../../../../shared/profiles'
import { creditHint, creditLinks, type CreditTrack, type CreditTarget, type VisitCredit } from '../../../../shared/trackCredits'
import { Choice, MenuButton, Submenu } from '../../ui/Popups'

type Link = ReturnType<typeof creditLinks>['artists'][number]

export function CreditChoices({ track, en, navigate }: {
  track: CreditTrack
  en: boolean
  navigate: VisitCredit
}) {
  const { artists, album, person } = creditLinks(track)
  const label = person === 'artist' ? (en ? 'Artist' : '查看歌手')
    : person === 'host' ? (en ? 'Host' : '查看主播') : (en ? 'Author' : '查看作者')
  const icon = person === 'artist' ? MicVocal : UserRound
  return (
    <>
      {artists.length > 1 ? (
        <Submenu label={label} icon="artistSearch">
          {artists.map(({ name, target }, i) => (
            <Choice key={i} icon={icon} click={() => navigate(target)}>{name}</Choice>
          ))}
        </Submenu>
      ) : artists.length === 1 && (
        <Choice icon={icon} click={() => navigate(artists[0].target)}>{label}</Choice>
      )}
      {album && (
        <Choice icon="albumSearch" click={() => navigate(album.target)}>
          {album.type === 'radio' ? (en ? 'Radio' : '查看电台') : (en ? 'Album' : '查看专辑')}
        </Choice>
      )}
    </>
  )
}

export function TrackLinks({
  track: t,
  en,
  columns,
  only,
  compact,
  page,
  navigate
}: {
  track: CreditTrack
  en: boolean
  columns?: boolean
  only?: 'artists' | 'album'
  compact?: boolean
  page?: DetailPage
  navigate: (target: CreditTarget, slot: number) => void
}) {
  const source = t.source || 'ALL'
  const { artists, album: release, person } = creditLinks(t)
  function link({ type, name, id, target }: Link, slot: number, menu = false) {
    if (!name || name === '—' || name === '-') return name
    if (currentEntity(page, source, type, id, name))
      return menu ? name : <span className="credit-label" data-tip={name}>{name}</span>
    const title = creditHint(type === 'user' ? person : type, name, !!id, en)
    return (
      <button
        className="credit"
        role={menu ? 'menuitem' : undefined}
        data-tip={title}
        aria-label={title}
        onMouseDown={menu ? undefined : selectLinkText}
        onClick={(e) => {
          if (!menu && selectedTextIn(e)) return
          navigate(target, slot)
        }}
      >
        {menu && (type === 'user' ? <UserRound aria-hidden /> : <MicVocal aria-hidden />)}
        {menu ? <span>{name}</span> : name}
      </button>
    )
  }
  const names = only === 'album' ? [] : artists.map((artist, i) => (
    <Fragment key={i}>
      {i > 0 && <span className="credit-divider"> / </span>}
      {link(artist, i)}
    </Fragment>
  ))
  const album = only !== 'artists' && release ? link(release, -1) : null
  const by = (columns || compact) && names.length > 2 ? (
    <>
      {names[0]}
      <MenuButton
        title={(en ? 'All artists' : '全部歌手') + ' · ' + t.title}
        cls="more-credits"
        content={artists.map((artist, i) => (
          <Fragment key={i}>{link(artist, i, true)}</Fragment>
        ))}
      >
        +{names.length - 1}
      </MenuButton>
    </>
  ) : names
  if (columns)
    return (
      <>
        <span className="track-credits artists">
          {names.length ? by : '—'}
        </span>
        <span className="track-credits">{album || '—'}</span>
      </>
    )
  return (
    <>
      {by}
      {album && names.length > 0 && ' · '}
      {album}
    </>
  )
}
