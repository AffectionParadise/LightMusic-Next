import { CircleAlert, CircleCheck, Info } from 'lucide-react'
import type { State } from '../../../shared/model'
import { describeBytes } from '../../../shared/download'
import type { Send } from '../lib/appContract'
import { BusyIcon } from './BusyIcon'
import './updateStatus.css'

export function UpdateMeter({
  label,
  feedback,
  en
}: {
  label: string
  feedback: State['updateFeedback']
  en: boolean
}) {
  const percent = feedback?.percent
  const transfer = feedback?.transfer
  const seconds = transfer?.speed ? Math.ceil((transfer.total - transfer.received) / transfer.speed) : 0
  const eta =
    seconds >= 60 ? Math.ceil(seconds / 60) + (en ? ' min' : ' 分钟') : seconds + (en ? ' s' : ' 秒')
  return (
    <>
      {transfer && transfer.total > 0 && (
        <span className="update-speed">
          {transfer.speed > 0
            ? describeBytes(transfer.speed) +
              '/s' +
              (seconds > 0 ? (en ? ' · About ' : ' · 约剩 ') + eta : '')
            : en
              ? 'Estimating speed…'
              : '正在估算速度…'}
        </span>
      )}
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
    </>
  )
}

export function UpdateAction({
  feedback,
  en,
  send,
  toast = false
}: {
  feedback: State['updateFeedback']
  en: boolean
  send: Send
  toast?: boolean
}) {
  if (!feedback || (feedback.percent == null && !feedback.interrupted && !feedback.reminder)) return null
  if (feedback.reminder && !toast) return null
  const cancel = feedback.percent != null
  return (
    <button
      type="button"
      className={toast ? 'toast-source' : 'pill'}
      onClick={() => send(cancel ? { type: 'updateAction', action: 'cancel' } : { type: 'updates' })}
    >
      {feedback.reminder
        ? en
          ? 'Check for updates'
          : '检查更新'
        : cancel
          ? en
            ? 'Cancel download'
            : '取消下载'
          : en
            ? 'Resume'
            : '继续下载'}
    </button>
  )
}
export function UpdateStatus({ s, en, send }: { s: State; en: boolean; send: Send }) {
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
          <span className="update-message">{message}</span>
        </div>
        {kind === 'loading' && <UpdateMeter label={message} feedback={feedback} en={en} />}
        {time && (
          <time dateTime={time.toISOString()}>
            {en ? 'Last status · ' : '最近状态 · '}
            {time.toLocaleTimeString(en ? 'en-US' : 'zh-CN', { hour12: false })}
          </time>
        )}
      </div>
      <UpdateAction feedback={feedback} en={en} send={send} />
    </div>
  )
}
