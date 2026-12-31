import type { ReactNode } from 'react'
import { selectedTextIn, selectLinkText } from '../../ui/textSelection'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import { PlayCount } from '../tracks/PlayCount'
import { DirectoryPlay } from '../../ui/DirectoryPlay'
import type { Entity } from '../../../../shared/model'

type Props = {
  en: boolean
  cover?: string
  imageKey?: string
  entityKind?: Entity['kind']
  title: ReactNode
  subtitle: ReactNode
  hint: string
  plays?: number
  open: (origin: HTMLButtonElement) => void
  play?: () => void
  disabled?: boolean
  artwork?: ReactNode
  overlay?: ReactNode
  before?: ReactNode
  after?: ReactNode
}

export function TileButton({
  en,
  cover,
  imageKey,
  entityKind,
  title,
  subtitle,
  hint,
  plays,
  open,
  play,
  disabled,
  artwork,
  overlay,
  before,
  after
}: Props) {
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onMouseDown={selectLinkText}
        onClick={(e) => {
          if (!selectedTextIn(e)) open(e.currentTarget)
        }}
        data-tip={hint}
      >
        {before}
        <span className="tile-art" data-entity-kind={entityKind}>
          {artwork ?? (
            <img
              loading="lazy"
              data-entity-key={imageKey}
              src={cover || fallback}
              alt=""
              onError={(e) => {
                if (e.currentTarget.getAttribute('src') !== fallback) e.currentTarget.src = fallback
              }}
            />
          )}
          {overlay}
          {plays != null && (
            <span className="cover-stats">
              <PlayCount value={plays} en={en} />
            </span>
          )}
        </span>
        <strong>{title}</strong>
        <small>{subtitle}</small>
        {after}
      </button>
      {play && <DirectoryPlay en={en} play={play} disabled={disabled} />}
    </>
  )
}
