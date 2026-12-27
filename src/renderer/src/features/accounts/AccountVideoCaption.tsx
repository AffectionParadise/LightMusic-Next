import { Fragment, type MouseEvent } from 'react'
import type { PersonalItem, PersonalLink } from '../../../../shared/sourceAccounts'
import { selectedTextIn, selectLinkText } from '../../ui/textSelection'

// Private accounts expose capabilities and row keys, not public catalogue IDs.
// Keep unverified names readable without turning them into a name search.
export function AccountVideoCaption({
  item, title, fallback, en, busy, inspect, link
}: {
  item: PersonalItem
  title: string
  fallback: string
  en: boolean
  busy: boolean
  inspect: () => void
  link: (target: PersonalLink, artistIndex?: number) => void
}) {
  function action(name: string, label: string, open: () => void, credit = false) {
    const hint = label + ' · ' + name
    return (
      <button
        type="button"
        className={credit ? 'credit account-video-author' : 'account-video-title'}
        data-tip={hint}
        aria-label={hint}
        disabled={busy}
        onMouseDown={selectLinkText}
        onClick={(event: MouseEvent<HTMLButtonElement>) => {
          if (event.detail < 2 && !selectedTextIn(event)) open()
        }}
      >
        {name}
      </button>
    )
  }
  const artist = (name: string, index?: number) =>
    action(name, en ? 'View artist' : '查看歌手', () => link('artist', index), true)
  const text = (name: string) => <span className="credit-label" data-tip={name}>{name}</span>
  const byline = item.entity === 'userId' && item.subtitle
    ? action(item.subtitle, en ? 'Open author' : '查看作者', () => link('entity'), true)
    : item.artists?.length
      ? item.artists.map(({ name, linked }, index) => (
          <Fragment key={index}>
            {index > 0 && <span className="credit-divider" aria-hidden> / </span>}
            {linked ? artist(name, index) : text(name)}
          </Fragment>
        ))
      : item.artistLink && (!item.subtitle || item.subtitle === item.artistLink)
        ? artist(item.artistLink)
        : text(item.subtitle || fallback)
  return (
    <div className="song grow account-video-caption">
      {action(title, en ? 'Video details' : '视频详情', inspect)}
      <span className="account-video-byline">{byline}</span>
    </div>
  )
}
