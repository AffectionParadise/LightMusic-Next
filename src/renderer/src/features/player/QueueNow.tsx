import type { ReactNode } from 'react'
import type { Track } from '../../../../shared/model'
import { Icon } from '../../ui/Controls'
import fallback from '../../../../../resources/icon/brand/cover.svg'

export function QueueNow({ track, playing, failed, en, strategy, credit, children }: {
  track: Track
  playing: boolean
  failed: boolean
  en: boolean
  strategy: string
  credit: ReactNode
  children: ReactNode
}) {
  const status = failed ? (en ? 'Playback failed' : '播放失败') : playing ? strategy : (en ? 'Paused' : '已暂停')
  return (
    <div className="qb-now">
      <img src={track.cover || fallback} alt="" onError={e => {
        if (e.currentTarget.getAttribute('src') !== fallback) e.currentTarget.src = fallback
      }} />
      <div className="grow">
        <small>
          <Icon name={failed ? 'queueFailed' : playing ? 'queueFlow' : 'queuePaused'} size={14} cls="qb-wave" />{' '}
          {status}
        </small>
        <strong data-tip={track.title}>{track.title}</strong>
        <span className="credit-line">{credit}</span>
      </div>
      {children}
    </div>
  )
}
