import { useMemo, useState, type CSSProperties } from 'react'
import { canComment } from '../../../../shared/comments'
import {inQueue, needsFile} from '../../../../shared/downloadCenter'
import { acceptsJob, canRequestDownload } from '../../../../shared/download'
import type { Job, Track } from '../../../../shared/model'
import type { PersonalItem } from '../../../../shared/sourceAccounts'
import type { Shared } from '../../lib/appContract'
import { Icon } from '../../ui/Controls'
import { lyricSources } from '../../../../shared/sources'
import { PopupMenu } from '../../ui/Popups'
import { CloudLike } from '../accounts/CloudLike'
import { CommentMenuItem } from '../comments/CommentMenuItem'

import { useJob } from '../library/downloadProgress'

type Props = Pick<Shared, 'send' | 'open' | 'en'> & {
  track?: Track
  jobs: Job[]
  onComments?: (track: Track) => void
  account?: Pick<PersonalItem, 'download' | 'comments'>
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
        <span className="mv-badge" aria-hidden="true"><Icon cls="mv-play" name="mvLink" size={14} />MV</span>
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
        <Icon name="mvLink" />
        <span>{en ? 'Play linked MV' : '播放歌曲 MV'}</span>
      </button>
      <button role="menuitem" onClick={() => send({ type: 'downloadMv', id: track.id })}>
        <Icon name="mvDownload" />
        <span>{en ? 'Download linked MV' : '下载歌曲 MV'}</span>
      </button>
    </>
  )
}

export function hasLyrics(t?: Pick<Track, 'source' | 'video'>) {
  return !!t && !t.video && lyricSources.includes(t.source || '')
}

export function LyricsDownload({ ids, send, en }: Pick<Shared, 'send' | 'en'> & { ids: string[] }) {
  if (!ids.length) return null
  return (
    <button role="menuitem" onClick={() => send({ type: 'queueDownloads', ids, lyrics: true })}>
      <Icon name="lyricDownload" />
      <span>{en ? 'Lyrics only' : '仅下载歌词'}</span>
    </button>
  )
}

export function SelectionDownloads({ s, ids, en, send, name }: Pick<Shared, 's' | 'send' | 'en'> & {
  ids: string[]
  name?: string
}) {
  const unique = [...new Set(ids)]
  const audio = unique.filter((id) => canRequestDownload(s.tracks[id]))
  const lyrics = unique.filter((id) => hasLyrics(s.tracks[id]))
  return (
    <>
      {audio.length > 0 && (
        <button
          role="menuitem"
          onClick={() => send({ type: 'queueDownloads', ids: audio, name: name?.slice(0, 160) })}
        >
          <Icon name="downloadSelection" />
          <span>{en ? 'Download selection' : '下载选中曲目'} · {audio.length}</span>
        </button>
      )}
      <LyricsDownload ids={lyrics} en={en} send={send} />
    </>
  )
}

export function TrackShortcuts({ track, jobs, en, send, open, onComments, account }: Props) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  // 同曲的纯歌词任务有独立任务编号。
  const job = useJob(useMemo(() => jobs.find(item=>item.kind!=='lyrics'&&(item.trackId||item.id)===track?.id), [jobs, track?.id]))
  const paused=job?.state==='已暂停'&&!job.busy
  const busy=job&&(!!job.busy||inQueue(job)&&!paused)
  const done = job?.state === '已完成' && !needsFile(job)
  const retry = job && !job.matchOnly && acceptsJob(job, 'retry')
  const percent = busy && job.total ? Math.min(100, Math.floor((job.bytes / job.total) * 100)) : null
  const download = track?.video ? cn('下载视频', 'Download video') : cn('下载歌曲', 'Download track')
  const comments = track?.video ? cn('视频评论', 'Video comments') : cn('歌曲评论', 'Track comments')
  const select = cn('请先选择歌曲', 'Select a track first')
  const noDownload = !track
    ? select
    : !track.source
      ? cn('已是本地文件', 'Already on this device')
      : account?.download === false || !canRequestDownload(track)
        ? cn('当前来源不支持下载', 'Download unavailable for this source')
        : undefined
  const noComments = !track
    ? select
    : account?.comments === false || !canComment(track)
      ? cn('当前曲目暂无评论来源', 'Comments unavailable for this track')
      : undefined

  let label = download
  if (done) label = cn('已下载，打开所在文件夹', 'Downloaded, show in folder')
  else if(paused)label=cn('继续下载','Resume download')
  else if (busy) {
    label = job.state === '等待中' ? cn('等待下载', 'Queued') : cn('下载中', 'Downloading')
    if (percent !== null) label += ' ' + percent + '%'
  } else if (retry) label = cn('重试下载', 'Retry download')

  const reason = done || busy ? undefined : noDownload
  return (
    <>
      <button
        role="menuitem"
        className={'track-download' + (done ? ' on' : '')}
        data-keep={!done && (!account || paused || retry) || undefined}
        aria-label={label}
        aria-description={reason}
        data-tip={reason || label}
        disabled={!!reason || busy}
        aria-busy={!!busy}
        data-indeterminate={busy && percent === null ? '' : undefined}
        style={percent === null ? undefined : ({ '--downloaded': percent + '%' } as CSSProperties)}
        onClick={() => {
          if (!track) return
          if (done) send({ type: 'showDownload', id: job.id })
          else if(paused)send({type:'downloadCenter',operation:'resume',jobIds:[job.id]})
          else if(retry)send({type:'retry',id:job.id})
          else send({type:'download',id:track.id})
        }}
      >
        <Icon name={paused ? 'taskResume' :done ? 'locateFile' : retry ? 'downloadAgain' : track?.video ? 'downloadVideo' : 'download'} />
        <span>{label}</span>
      </button>
      {!account && <CloudLike track={track} en={en} />}
      <CommentMenuItem
        target={track}
        label={comments}
        unavailable={noComments}
        onClick={() => track && (onComments ? onComments(track) : open('comments:' + track.id))}
      />
      {track && hasLyrics(track) && <LyricsDownload ids={[track.id]} en={en} send={send} />}
      <MvActions track={track} en={en} send={send} />
    </>
  )
}
