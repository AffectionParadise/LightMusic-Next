import {
  ArrowDownToLine,
  CalendarClock,
  Captions,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Clock3,
  GripVertical,
  Link2,
  Pause,
  SkipForward,
  Unlink2,
  XCircle
} from 'lucide-react'
import { describeBytes } from '../../../../shared/download'
import { canManage, jobGroup, needsFile } from '../../../../shared/downloadCenter'
import { blockedShortcut } from '../../../../shared/keys'
import type { Job } from '../../../../shared/model'
import { tileCover } from '../../../../shared/picture'
import type { VisitCredit } from '../../../../shared/trackCredits'
import type { Shared } from '../../lib/appContract'
import { Btn } from '../../ui/Btn'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { ListCheckbox } from '../../ui/ListCheckbox'
import { captureRowClick, isRowContent, isRowDoubleClick } from '../../ui/rowActions'
import { selectedTextIn } from '../../ui/textSelection'
import { menuTrigger } from '../../ui/useItemMenu'
import { QualityBadge, SourceBadge } from '../tracks/TrackBadges'
import { TrackLinks } from '../tracks/TrackLinks'
import type { JobAnchor } from './DownloadActions'
import { downloadJob } from './downloadJob'
import { sizeOf } from './downloadListModel'
import { useJob } from './downloadProgress'

type Props = Pick<Shared, 's' | 'en' | 'send'>

export function DownloadRow({
  navigate,
  s,
  en,
  send,
  j: original,
  movable,
  checked,
  toggle,
  pick,
  menuOpen,
  openMenu,
  expanded,
  expand,
  disabled
}: Props & {
  navigate: VisitCredit
  expanded: boolean
  expand: (keyboard: boolean) => void
  menuOpen: boolean
  openMenu: (at: JobAnchor['at']) => void
  j: Job
  movable: boolean
  checked: boolean
  toggle: (on: boolean, shift: boolean) => void
  pick: (shift: boolean, additive: boolean) => void
  disabled: boolean
}) {
  const j = useJob(original)
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const track = s.tracks[j.trackId || j.id]
  const { recording, playable, linked, retry, restart, match, Media, status, name, notice } = downloadJob(
    j,
    track,
    en
  )
  const source = j.actualSource || track?.source
  const done = j.state === '已完成'
  const active = j.state === '下载中'
  const cover = j.kind === 'lyrics' ? undefined : tileCover(track?.cover)
  const missing = needsFile(j)
  const kind = j.kind === 'video' ? 'MV' : j.kind === 'lyrics' ? cn('歌词', 'Lyrics') : cn('音频', 'Audio')
  const play = () => send({ type: 'playDownload', id: j.id })
  const pct = j.total ? Math.min(100, Math.floor((j.bytes * 100) / j.total)) : undefined
  const remain = j.speed && j.total > j.bytes ? Math.ceil((j.total - j.bytes) / j.speed) : 0
  const Status = missing
    ? Unlink2
    : j.startAt
      ? CalendarClock
      : j.state === '已暂停'
        ? Pause
        : j.state === '已取消'
          ? XCircle
          : done
            ? j.fileName
              ? CircleCheck
              : Unlink2
            : retry
              ? CircleAlert
              : j.state === '等待中'
                ? Clock3
                : active
                  ? ArrowDownToLine
                  : SkipForward
  const primary = (label: string, text: string, icon: React.ReactNode, click: () => void, cls = '') => (
    <Btn title={label} cls={'dl-primary ' + cls} click={click}>
      {icon}
      <span>{text}</span>
    </Btn>
  )
  const size = sizeOf(j)
  const sizeLabel = size > 0 ? describeBytes(size) : ''
  const artwork = (
    <>
      <Media />
      {cover && (
        <img
          key={cover}
          src={cover}
          loading="lazy"
          alt=""
          onError={(e) => (e.currentTarget.hidden = true)}
        />
      )}
    </>
  )
  const detail = [j.actualQuality || j.format?.toUpperCase(), j.lyricFormat?.toUpperCase()]
    .filter(Boolean)
    .join(' + ')
  return (
    <div
      role="listitem"
      className="job dl-grid"
      data-state={jobGroup(j)}
      data-selected={checked}
      data-menu={menuOpen}
      tabIndex={0}
      onMouseDown={(e) => {
        if (e.shiftKey && e.button === 0 && isRowContent(e)) e.preventDefault()
      }}
      onClick={(e) => {
        if (!isRowContent(e) || selectedTextIn(e) || (e.target as Element).closest('.dl-grip')) return
        e.currentTarget.focus({ preventScroll: true })
        pick(e.shiftKey, e.ctrlKey || e.metaKey)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        e.currentTarget.focus({ preventScroll: true })
        openMenu({ x: e.clientX, y: e.clientY, origin: e.currentTarget })
      }}
      onKeyDown={(e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || blockedShortcut(e.nativeEvent)) return
        if (e.target === e.currentTarget && (e.key === ' ' || e.key === 'Enter')) {
          e.preventDefault()
          e.stopPropagation()
          if (e.repeat) return
          if (e.key === ' ') pick(e.shiftKey, !e.shiftKey)
          else if (playable) play()
          else expand(true)
          return
        }
        if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return
        e.preventDefault()
        e.stopPropagation()
        const origin = e.target instanceof HTMLElement ? e.target : e.currentTarget
        const b = origin.getBoundingClientRect()
        openMenu({ x: b.left + 6, y: b.bottom, origin })
      }}
      onClickCapture={(e) => captureRowClick(e, j.id)}
      onDoubleClick={(e) => {
        if (playable && isRowDoubleClick(e, j.id)) play()
      }}
    >
      <ListCheckbox
        className="dl-check"
        title={cn('选择', 'Select') + ' ' + recording.title + ' ' + kind}
        checked={checked}
        disabled={disabled}
        toggle={toggle}
      />
      <div className="dl-track" data-kind={j.kind}>
        {movable && (
          <span className="dl-grip" aria-hidden="true">
            <GripVertical size={14} />
          </span>
        )}
        {playable ? (
          <Btn
            cls="dl-art"
            title={cn('播放下载文件', 'Play downloaded file')}
            click={(e) => {
              if (e.detail < 2) play()
            }}
          >
            {artwork}
            <span className="dl-play" aria-hidden="true">
              <Icon name="playSolid" size={20} />
            </span>
          </Btn>
        ) : (
          <span className="dl-art">{artwork}</span>
        )}
        <div className="job-name">
          <button
            className="dl-open"
            aria-expanded={expanded}
            aria-controls={expanded ? 'dl-detail-' + j.id : undefined}
            data-tip={name}
            onClick={(e) => expand(e.detail === 0)}
          >
            <strong>{recording.title}</strong>
            <ChevronDown size={14} />
          </button>
          <div className="dl-meta">
            {source && <SourceBadge en={en} source={source} />}
            {j.actualQuality && j.kind !== 'lyrics' && j.kind !== 'video' && (
              <QualityBadge download en={en} track={track || { source }} quality={j.actualQuality} />
            )}
            <span className="credit-line" data-tip={notice || j.reason || detail}>
              {notice && <b>{cn('低于播放音质', 'Below playback quality')} · </b>}
              <TrackLinks track={recording} en={en} only="artists" compact navigate={navigate} />
              {recording.artist && (j.reason || detail) ? ' · ' : ''}
              {j.reason || detail || (!recording.artist && kind)}
            </span>
            {j.embeddedLyrics === false && <b>{cn('歌词未嵌入', 'Lyrics not embedded')}</b>}
            {j.lyricWarning && <b>{cn('缺少歌词', 'Missing lyrics')}</b>}
            {j.tagWarning && (
              <span>{cn('音频已保存，标签未写入', 'Audio saved without updated tags')}</span>
            )}
            <span className="dl-small-size">{sizeLabel}</span>
          </div>
        </div>
      </div>
      <div className="dl-size">
        {sizeLabel || '—'}
        {active && j.total > 0 && (
          <small>
            {cn('已下载 ', 'Saved ')}
            {describeBytes(j.bytes)}
          </small>
        )}
      </div>
      <div className="job-status">
        <div>
          {j.busy || active ? <BusyIcon inline={false} /> : <Status />}
          <span>{status}</span>
          {active && pct !== undefined && <b>{pct}%</b>}
        </div>
        {j.startAt && (
          <small data-tip={new Date(j.startAt).toLocaleString()}>
            {new Date(j.startAt).toLocaleString([], {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit'
            })}
          </small>
        )}
        {(active || (j.state === '已暂停' && !!j.bytes)) && (
          <progress aria-label={recording.title} value={j.total ? j.bytes : undefined} max={j.total || 1} />
        )}
        {j.state === '已暂停' && !!j.bytes && (
          <small>
            {cn('已接收 ', 'Received ')}
            {describeBytes(j.bytes)}
          </small>
        )}
        {active && !!j.speed && (
          <small>
            {describeBytes(j.speed)}/s
            {remain > 0 ? ' · ' + Math.floor(remain / 60) + ':' + String(remain % 60).padStart(2, '0') : ''}
          </small>
        )}
      </div>
      <div className="dl-controls">
        {canManage(j, 'pause') &&
          primary(cn('暂停下载', 'Pause download'), cn('暂停', 'Pause'), <Icon name="taskPause" />, () =>
            send({ type: 'downloadCenter', operation: 'pause', jobIds: [j.id] })
          )}
        {canManage(j, 'resume') &&
          primary(cn('继续下载', 'Resume download'), cn('继续', 'Resume'), <Icon name="taskResume" />, () =>
            send({ type: 'downloadCenter', operation: 'resume', jobIds: [j.id] })
          )}
        {match && (
          <Btn
            title={cn('换源下载', 'Download from another source')}
            cls="dl-match"
            click={() => send({ type: 'downloadAlternative', id: j.trackId || j.id })}
          >
            <Icon name="downloadSource" />
          </Btn>
        )}
        {retry &&
          primary(
            j.matchOnly ? cn('重新查找其他来源', 'Retry other sources') : cn('重新下载', 'Retry download'),
            cn('重试', 'Retry'),
            <Icon name={j.matchOnly ? 'matchRecording' : 'downloadAgain'} />,
            () => send({ type: 'retry', id: j.id }),
            'dl-retry'
          )}
        {restart &&
          primary(
            cn('重新下载', 'Download again'),
            cn('重下', 'Restart'),
            <Icon name="downloadAgain" />,
            () => send({ type: 'downloadCenter', operation: 'redownload', jobIds: [j.id] })
          )}
        {linked &&
          (j.tagWarning && canManage(j, 'repairTags')
            ? primary(
                cn('补写标签', 'Repair tags'),
                cn('补写标签', 'Tags'),
                <Icon name="repairTags" />,
                () => send({ type: 'downloadCenter', operation: 'repairTags', jobIds: [j.id] })
              )
            : j.lyricWarning && canManage(j, 'repairLyrics')
              ? primary(cn('补全歌词', 'Repair lyrics'), cn('补全歌词', 'Lyrics'), <Captions />, () =>
                  send({ type: 'downloadCenter', operation: 'repairLyrics', jobIds: [j.id] })
                )
              : primary(
                  cn('打开所在位置', 'Show in folder'),
                  cn('查看文件', 'Locate'),
                  <Icon name="locateFile" />,
                  () => send({ type: 'showDownload', id: j.id })
                ))}
        {missing &&
          primary(cn('关联下载文件', 'Relink file'), cn('关联文件', 'Relink'), <Link2 />, () =>
            send({ type: 'relinkDownload', id: j.id })
          )}
        <button
          type="button"
          className="btn dl-more"
          {...menuTrigger(menuOpen, openMenu)}
          aria-label={cn('任务操作', 'Job actions') + ' · ' + recording.title}
          data-tip={cn('更多操作', 'More actions')}
        >
          <Icon name="jobActions" />
        </button>
      </div>
    </div>
  )
}
