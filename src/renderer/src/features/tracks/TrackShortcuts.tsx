import { useMemo, useState, type CSSProperties } from 'react'
import { canComment } from '../../../../shared/comments'
import { acceptsJob, canRequestDownload } from '../../../../shared/download'
import type { Job, Track } from '../../../../shared/model'
import type { Shared } from '../../App'
import { Icon } from '../../ui/Controls'
import { PopupMenu } from '../../ui/Popups'

type Props = Pick<Shared, 'send' | 'open' | 'en'> & {
  track?: Track
  jobs: Job[]
}

export function LinkedMv({ track, en, send }: Pick<Shared, 'send' | 'en'> & { track: Track }) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
  return (
    <>
      <button
        type="button"
        className="bound-mv"
        aria-label={(en ? 'Play linked MV · ' : '播放歌曲 MV · ') + track.title}
        data-tip={en ? 'Play MV · Right-click for options' : '播放 MV · 右键查看更多操作'}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        aria-keyshortcuts="Shift+F10 ArrowDown"
        onClick={(e) => {
          e.stopPropagation()
          if (anchor) setAnchor(null)
          else if (e.detail < 2) send({ type: 'playMv', id: track.id })
        }}
        onDoubleClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setAnchor(e.currentTarget)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
            e.preventDefault()
            e.stopPropagation()
            setAnchor(e.currentTarget)
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation()
            if (e.repeat) e.preventDefault()
          }
        }}
      >
        <svg viewBox="0 0 40 18" fill="none" aria-hidden="true">
          <path
            className="mv-play"
            fill="currentColor"
            d="M6 5.8a.9.9 0 0 1 1.36-.78l5.35 3.2a.91.91 0 0 1 0 1.56l-5.35 3.2A.9.9 0 0 1 6 12.2Z"
          />
          <path
            d="M16.5 12.8V5.2l3.9 5.1 3.9-5.1v7.6M27.3 5.2l3.45 7.6 3.45-7.6"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {anchor && (
        <PopupMenu anchor={anchor} label={'MV · ' + track.title} close={() => setAnchor(null)}>
          <MvActions track={track} en={en} send={send} />
        </PopupMenu>
      )}
    </>
  )
}

export function MvActions({ track, en, send }: Pick<Props, 'track' | 'en' | 'send'>) {
  if (!track?.mvId || track.video) return null
  return (
    <>
      <button role="menuitem" onClick={() => send({ type: 'playMv', id: track.id })}>
        <Icon name="playVideo" />
        <span>{en ? 'Play linked MV' : '播放歌曲 MV'}</span>
      </button>
      <button role="menuitem" onClick={() => send({ type: 'downloadMv', id: track.id })}>
        <Icon name="downloadVideo" />
        <span>{en ? 'Download linked MV' : '下载歌曲 MV'}</span>
      </button>
    </>
  )
}

export function TrackShortcuts({ track, jobs, en, send, open }: Props) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  // Lyric-only tasks for the same track have their own job ID.
  const job = useMemo(() => jobs.find((item) => item.id === track?.id), [jobs, track?.id])
  const busy = job && acceptsJob(job, 'cancel')
  const done = job?.state === '已完成' && !!job.fileName
  const retry = job && acceptsJob(job, 'retry')
  const percent = busy && job.total ? Math.min(100, Math.floor((job.bytes / job.total) * 100)) : null
  const download = track?.video ? cn('下载视频', 'Download video') : cn('下载歌曲', 'Download track')
  const comments = track?.video ? cn('视频评论', 'Video comments') : cn('歌曲评论', 'Track comments')
  const select = cn('请先选择歌曲', 'Select a track first')
  const noDownload = !track
    ? select
    : !track.source
      ? cn('已是本地文件', 'Already on this device')
      : !canRequestDownload(track)
        ? cn('当前来源不支持下载', 'Download unavailable for this source')
        : undefined
  const noComments = !track
    ? select
    : !canComment(track)
      ? cn('当前曲目暂无评论来源', 'Comments unavailable for this track')
      : undefined

  let label = download
  if (done) label = cn('已下载，打开所在文件夹', 'Downloaded, show in folder')
  else if (busy) {
    label = job.state === '等待中' ? cn('等待下载', 'Queued') : cn('下载中', 'Downloading')
    if (percent !== null) label += ' ' + percent + '%'
  } else if (retry && !job.matchOnly) label = cn('重试下载', 'Retry download')

  const reason = done || busy ? undefined : noDownload
  return (
    <>
      <button
        role="menuitem"
        className={'track-download' + (done ? ' on' : '')}
        data-keep={!done || undefined}
        aria-label={label}
        aria-description={reason}
        title={reason || label}
        disabled={!!reason || busy}
        aria-busy={!!busy}
        data-indeterminate={busy && percent === null ? '' : undefined}
        style={percent === null ? undefined : ({ '--downloaded': percent + '%' } as CSSProperties)}
        onClick={() => {
          if (!track) return
          if (done) send({ type: 'showDownload', id: track.id })
          else send({ type: retry && !job.matchOnly ? 'retry' : 'download', id: track.id })
        }}
      >
        <Icon name={done ? 'locateFile' : retry ? 'downloadAgain' : track?.video ? 'downloadVideo' : 'download'} />
        <span>{label}</span>
      </button>
      <button
        role="menuitem"
        className="track-comments"
        aria-label={comments}
        aria-description={noComments}
        title={noComments || comments}
        disabled={!!noComments}
        onClick={() => track && open('comments:' + track.id)}
      >
        <Icon name="comment" />
        <span>{comments}</span>
      </button>
      <MvActions track={track} en={en} send={send} />
    </>
  )
}
