import { CircleAlert, CircleCheck, Info } from 'lucide-react'
import type { State } from '../../../shared/model'
import { BusyIcon } from './BusyIcon'
import './updateStatus.css'

export function UpdateMeter({ label, percent }: { label: string; percent?: number }) {
  return (
    <span
      className="update-meter"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <span style={percent == null ? undefined : { width: percent + '%' }} />
    </span>
  )
}

export function UpdateStatus({ s, en }: { s: State; en: boolean }) {
  const { updateFeedback: feedback, updateMessage: message } = s
  const kind = feedback?.kind
  const Status = kind === 'success' ? CircleCheck : kind === 'error' ? CircleAlert : Info
  const time = feedback && kind !== 'loading' && kind !== 'prompt' ? new Date(feedback.time) : null
  return (
    <div className="update-status" data-kind={kind}>
      <span className="update-symbol" aria-hidden>
        {kind === 'loading' ? <BusyIcon size={18} inline={false} /> : <Status size={18} />}
      </span>
      <div className="update-details">
        <div
          id="update-status"
          role="status"
          aria-atomic="true"
          key={kind === 'loading' ? kind : feedback?.id}
        >
          {message}
        </div>
        {kind === 'loading' && <UpdateMeter label={message} percent={feedback?.percent} />}
        {time && (
          <time dateTime={time.toISOString()}>
            {en ? 'Last status · ' : '最近状态 · '}
            {time.toLocaleTimeString(en ? 'en-US' : 'zh-CN', { hour12: false })}
          </time>
        )}
      </div>
    </div>
  )
}
