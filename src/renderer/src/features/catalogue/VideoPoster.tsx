import type { MouseEvent, ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import { duration } from '../../../../shared/model'
import { tileCover } from '../../../../shared/picture'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import { Icon } from '../../ui/Controls'
import { PlayCount } from '../tracks/PlayCount'

export function VideoPoster({
  title,
  cover,
  plays,
  seconds,
  en,
  external,
  disabled,
  children,
  open
}: {
  title: string
  cover?: string
  plays?: number
  seconds?: number
  en: boolean
  external?: boolean
  disabled?: boolean
  children?: ReactNode
  open: (event: MouseEvent<HTMLButtonElement>) => void
}) {
  const action = external ? (en ? 'Open source page' : '在来源网站打开') : en ? 'Play' : '播放'
  return (
    <button
      type="button"
      className="video-poster"
      data-tip={action}
      aria-label={action + ' · ' + title}
      disabled={disabled}
      onClick={(e) => {
        if (!e.ctrlKey && !e.metaKey && !e.shiftKey && e.detail < 2) open(e)
      }}
    >
      <img
        loading="lazy"
        decoding="async"
        alt=""
        src={tileCover(cover) || fallback}
        onError={(e) => {
          if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback
        }}
      />
      {children}
      <span className="video-launch">
        {external ? <ExternalLink /> : <Icon name="playSolid" size={21} />}
      </span>
      {(plays != null || !!seconds) && (
        <span className="cover-stats">
          <PlayCount value={plays} en={en} video />
          {!!seconds && <small>{duration(seconds)}</small>}
        </span>
      )}
    </button>
  )
}
