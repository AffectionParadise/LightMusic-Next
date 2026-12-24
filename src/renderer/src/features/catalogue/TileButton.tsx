import type { ReactNode } from 'react'
import { selectedTextIn, selectLinkText } from '../../ui/textSelection'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import { PlayCount } from '../tracks/PlayCount'
import { Icon } from '../../ui/Controls'

type Props = {
  en: boolean
  cover?: string
  imageKey?: string
  title: ReactNode
  subtitle: string
  hint: string
  plays?: number
  open: (origin: HTMLButtonElement) => void
  play?: () => void
  playLabel?: string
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
  title,
  subtitle,
  hint,
  plays,
  open,
  play,
  playLabel,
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
      <span className="tile-art">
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
    {play && (
      <button
        type="button"
        className="btn tile-play"
        aria-label={playLabel}
        data-tip={playLabel}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation()
          play()
        }}
      >
        <Icon name="playSolid" size={16} />
      </button>
    )}
    </>
  )
}
