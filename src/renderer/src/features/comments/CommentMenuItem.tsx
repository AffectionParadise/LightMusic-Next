import { useEffect, useId, useState } from 'react'
import { commentSource, commentTerm, type CommentTarget } from '../../../../shared/comments'
import { api } from '../../audio/audio'
import { Icon } from '../../ui/Controls'

export function CommentCount({ target, id }: { target: CommentTarget; id?: string }) {
  const source = commentSource(target)
  const term = commentTerm(target, false)
  // Reset the number immediately when the playing track changes with the menu open.
  return <Total key={source + ':' + term} source={source} term={term} id={id} />
}

function Total({ source, term, id }: { source: string; term: string; id?: string }) {
  const [count, setCount] = useState<number>()
  useEffect(() => {
    let active = true
    void api
      .discover('comments', term, 1, source, false, { commentCountOnly: true })
      .then(({ total }) => {
        if (active && typeof total === 'number' && Number.isSafeInteger(total) && total >= 0)
          setCount(total)
      })
      .catch(() => {
        // The menu stays usable even if the provider cannot supply a count.
      })
    return () => {
      active = false
    }
  }, [source, term])

  return count === undefined ? null : (
    <small className="comment-count" id={id}>
      {count > 999 ? '999+' : count}
    </small>
  )
}

export function CommentMenuItem({
  target,
  label,
  unavailable,
  onClick
}: {
  target?: CommentTarget
  label: string
  unavailable?: string
  onClick: () => void
}) {
  const countId = useId()
  return (
    <button
      role="menuitem"
      className="track-comments"
      aria-label={label}
      aria-description={unavailable}
      aria-describedby={unavailable ? undefined : countId}
      data-tip={unavailable || label}
      disabled={!target || !!unavailable}
      onClick={onClick}
    >
      <Icon name="comment" />
      <span>{label}</span>
      {target && !unavailable && <CommentCount target={target} id={countId} />}
    </button>
  )
}
