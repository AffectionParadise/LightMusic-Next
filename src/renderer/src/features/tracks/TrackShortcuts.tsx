import { useMemo, type CSSProperties } from 'react'
import { canComment } from '../../../../shared/comments'
import { acceptsJob, canDownload, canMatchDownload } from '../../../../shared/download'
import type { Job, Track } from '../../../../shared/model'
import type { Shared } from '../../App'
import { Icon } from '../../ui/Controls'

type Props = Pick<Shared, 'send' | 'open' | 'en'> & {
  track?: Track
  jobs: Job[]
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
  const alternative = !canDownload(track) && canMatchDownload(track)
  const noDownload = !track
    ? select
    : !track.source
      ? cn('已是本地文件', 'Already on this device')
      : !canDownload(track) && !alternative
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
  } else if (alternative || (retry && job.matchOnly)) label = cn('换源下载', 'Download from another source')
  else if (retry) label = cn('重试下载', 'Retry download')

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
          else send({ type: alternative ? 'downloadAlternative' : retry ? 'retry' : 'download', id: track.id })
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
