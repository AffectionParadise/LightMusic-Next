import { ListViewport } from '../../ui/ListViewport'
import { sourceName } from '../../../../shared/catalogue'
import { useJob, useJobs } from './downloadProgress'
import { useAccounts } from '../accounts/session'
import { useBrowsePosition, listRows, useListViewport } from '../../ui/useBrowsePosition'
import { captureRowClick, isRowContent, isRowDoubleClick } from '../../ui/rowActions'
import { downloadCredits, type VisitCredit } from '../../../../shared/trackCredits'
import { TrackLinks } from '../tracks/TrackLinks'
import { selectedTextIn } from '../../ui/textSelection'
import { listDelete, listPrimary, rowDestination } from '../../ui/listKeys'
import { blockedShortcut, editingShortcut } from '../../../../shared/keys'
import { viewId } from '../../../../core/browseMemory'
import { choice, recall, useRecord, useText } from '../../ui/browseMemory'
import { BusyIcon } from '../../ui/BusyIcon'
import { tileCover } from '../../../../shared/picture'
import { canManage, jobGroup, needsFile, queueOrder, inQueue } from '../../../../shared/downloadCenter'
import { audioLevels, deliveredLevel } from '../../../../shared/quality'
import {
  ChevronDown,
  ChevronRight,
  ListFilterPlus,
  Pause,
  XCircle,
  Captions,
  CalendarClock,
  GripVertical
} from 'lucide-react'
import {
  requestedQuality,
  DownloadFileActions,
  DownloadDetails,
  DownloadSummary,
  JobTools,
  ScheduleBar
} from './DownloadTools'
import { ActionSwitch, Reveal } from '../../ui/Disclosure'
import { FieldClear, FilterInput } from '../../ui/Inputs'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import { ListFilter as ActionListFilter } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowDownToLine,
  ArrowDown,
  ArrowUp,
  Ban,
  Check,
  CircleCheck,
  CircleAlert,
  Clock3,
  FileMusic,
  FolderSearch,
  Link2,
  Unlink2,
  ListChecks,
  SquareCheck,
  SquareMinus,
  Search,
  Video,
  FileText,
  SkipForward
} from 'lucide-react'
import { acceptsJob, canMatchDownload, describeBytes, type JobAction } from '../../../../shared/download'
import type { Job } from '../../../../shared/model'
import { settingHelp } from '../settings/settingHelp'
import { QualityBadge, SourceBadge } from '../tracks/TrackBadges'
import { canComment } from '../../../../shared/comments'
import { CommentMenuItem } from '../comments/CommentMenuItem'
import { Btn } from '../../ui/Btn'
import type { Shared } from '../../App'
import { ListCheckbox } from '../../ui/ListCheckbox'
import { Icon } from '../../ui/Controls'
import { PageTabs } from '../../ui/PageTabs'
import { Choice, MenuButton, PopupMenu } from '../../ui/Popups'
import { menuTrigger, useItemMenu } from '../../ui/useItemMenu'
import './downloads.css'
type Props = Pick<Shared, 's' | 'en' | 'send'>

function jobAction(jobs: Job[], action: JobAction | 'pause' | 'resume', send: Props['send']) {
  const valid = jobs.filter((job) =>
    action === 'pause' || action === 'resume' ? canManage(job, action) : acceptsJob(job, action)
  )
  return {
    count: valid.length,
    run() {
      if (!valid.length) return
      const jobIds = valid.map((job) => job.id)
      return action === 'pause' || action === 'resume'
        ? send({ type: 'downloadCenter', operation: action, jobIds })
        : send({ type: 'manageJobs', action, jobIds })
    }
  }
}

function qualityNotice(job: Job, en: boolean) {
  if (job.state !== '已完成' || !job.higherPlaybackQuality) return
  return en
    ? 'Below playback quality · Played at ' + job.higherPlaybackQuality + ' · Saved at ' + job.actualQuality
    : '低于播放音质 · 播放 ' + job.higherPlaybackQuality + ' · 保存 ' + job.actualQuality
}

export function DownloadActions({ s, en, send }: Props) {
  const enabled = (action: JobAction) => s.jobs.some((j) => acceptsJob(j, action))
  const menu = (
    <>
      <DownloadFileActions s={s} en={en} send={send} />
      {!!s.videoDestination && (
        <button onClick={() => send({ type: 'videoFolder' })}>
          <Icon name="videoFolder" />
          {en ? 'MV folder' : 'MV 目录'}
        </button>
      )}
      <button
        data-tip={settingHelp('relinkFolder', en)}
        disabled={!s.jobs.some((j) => j.state === '已完成' && (j.fileName || j.previousName))}
        onClick={() => send({ type: 'relinkFolder' })}
      >
        <FolderSearch />
        {en ? 'Relink folder' : '关联下载目录'}
      </button>
      <hr />
      <button
        data-tip={settingHelp('retryJobs', en)}
        disabled={!enabled('retry')}
        onClick={() => send({ type: 'retryJobs' })}
      >
        <Icon name="retryUnfinished" />
        {en ? 'Retry unfinished' : '重试未完成任务'}
      </button>
      <button
        data-tip={settingHelp('cancelJobs', en)}
        disabled={!enabled('cancel')}
        onClick={() => send({ type: 'manageJobs', action: 'cancel' })}
      >
        <Ban />
        {en ? 'Cancel all downloads' : '取消全部下载'}
      </button>
      <button
        data-tip={settingHelp('clearJobs', en)}
        disabled={!enabled('remove')}
        onClick={() => send({ type: 'clearJobs' })}
      >
        <Icon name="downloadsClear" />
        {en ? 'Clear records' : '清理记录'}
      </button>
    </>
  )
  return (
    <>
      {s.downloadsUndo && (
        <Btn
          title={en ? 'Undo record removal' : '撤销移除记录'}
          click={() => send({ type: 'downloadCenter', operation: 'undo' })}
        >
          <Icon name="undoRecord" />
        </Btn>
      )}
      <MenuButton
        cls="pill dl-folder"
        title={en ? 'Download folders' : '下载目录'}
        menuClass="dl-folders two-line-menu"
        content={
          <>
            <button role="menuitem" onClick={() => send({ type: 'downloadFolder' })}>
              <Icon name="downloadFolder" />
              <span>
                {en ? 'Audio and lyrics' : '音频与歌词'}
                <small>{s.downloadDestination || (en ? 'Downloads' : '下载')}</small>
              </span>
            </button>
            <button role="menuitem" onClick={() => send({ type: 'videoFolder' })}>
              <Icon name="videoFolder" />
              <span>
                {en ? 'Music videos' : 'MV 视频'}
                <small>{s.videoDestination || (en ? 'Same as audio' : '与音频目录相同')}</small>
              </span>
            </button>
          </>
        }
      >
        <Icon name="jobFolders" />
        {en ? 'Folder' : '下载目录'}
        <ChevronDown />
      </MenuButton>
      <MenuButton title={en ? 'More download actions' : '更多下载操作'} content={menu}>
        <Icon name="manageDownloads" />
      </MenuButton>
    </>
  )
}

const states: Record<string, string> = {
  等待中: 'Queued',
  下载中: 'Downloading',
  已完成: 'Complete',
  已取消: 'Cancelled',
  已暂停: 'Paused',
  中断: 'Interrupted',
  失败: 'Failed',
  已跳过: 'Skipped'
}
const statusIcons = {
  all: ListChecks,
  active: ArrowDownToLine,
  done: CircleCheck,
  retry: CircleAlert,
  skipped: SkipForward
}
const groups = ['all', 'active', 'retry', 'done', 'skipped'] as const
type Group = (typeof groups)[number]
const group = jobGroup
type Order = 'title' | 'size' | 'status' | 'addedAt' | 'finishedAt' | 'quality'
const qualityRank = (j: Job) => audioLevels.findIndex((x) => x === deliveredLevel(j.actualQuality))
const sizeOf = (j: Job) => j.total || j.bytes
const fileOf = (j: Job, title: string) => j.fileName || j.previousName || title
const limit = 10000

type JobAnchor = { id: string; scrollTop: number; at: HTMLElement | { x: number; y: number; origin: HTMLElement } }

function JobMenu({
  open,
  s,
  en,
  send,
  menu,
  jobs: originalJobs,
  checked,
  schedule,
  toggle,
  close
}: Props & Pick<Shared, 'open'> & {
  schedule: (ids: string[]) => void
  menu: JobAnchor
  jobs: Job[]
  checked: boolean
  toggle?: () => void
  close: () => void
}) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const jobs = useJobs(originalJobs)
  const j = jobs[0]
  const many = jobs.length > 1
  const track = s.tracks[j.trackId || j.id]
  const done = j.state === '已完成'
  const active = acceptsJob(j, 'cancel')
  const linked = group(j) === 'done'
  const media = j.kind === 'video' ? Video : j.kind === 'lyrics' ? FileText : FileMusic
  const Graphic = many ? ListChecks : media
  const heading = many ? cn('已选 ' + jobs.length + ' 项', jobs.length + ' selected') : fileOf(j, downloadCredits(j, track).title)
  const status = done && !linked ? cn('未关联', 'Unlinked') : en ? states[j.state] : j.state
  const total = jobs.reduce((bytes, job) => bytes + sizeOf(job), 0)
  const summary = many
    ? [cn('批量操作', 'Batch actions'), total && describeBytes(total)]
    : [status, j.actualQuality || j.format?.toUpperCase(), total && describeBytes(total)]
  const action = (id: JobAction, text: string, icon: React.ReactNode) => {
    const { count, run } = jobAction(jobs, id, send)
    if (!count) return null
    return (
      <button
        role="menuitem"
        className={id === 'remove' ? 'recycle dl-delete' : undefined}
        data-tip={id === 'remove' ? settingHelp('removeJob', en) : undefined}
        onClick={run}
      >
        {icon}
        <span>{text}</span>
        {many && <b className="dl-menu-count">{count}</b>}
      </button>
    )
  }
  const ready = !many && linked && j.kind !== 'lyrics'
  const retry = jobs.some((item) => acceptsJob(item, 'retry'))
  const cancel = jobs.some((item) => acceptsJob(item, 'cancel'))
  const remove = jobs.some((item) => acceptsJob(item, 'remove'))
  const progress = active && j.total > 0 ? Math.min(100, (j.bytes * 100) / j.total) : 0
  const accounts = useAccounts(false)
  // A failed source check is not evidence of an expired login.
  const blocked = new Map<string, number>()
  for (const job of jobs) {
    if (job.issue !== 'source' || job.matchOnly || job.kind === 'lyrics' || !acceptsJob(job, 'retry')) continue
    const source = job.originalSource || s.tracks[job.trackId || job.id]?.source
    if (source) blocked.set(source, (blocked.get(source) || 0) + 1)
  }
  const accountHelp = accounts?.some(a => a.phase !== 'public' && blocked.has(a.source))
  const blockedSummary = !blocked.size ? '' : many
    ? [...blocked].map(([source, count]) => sourceName(source) + ' × ' + count).join(' · ')
    : [
        ...[...blocked.keys()].map(source => sourceName(source)),
        requestedQuality(j, en),
        j.subfolder || cn('下载目录', 'Download folder')
      ].filter(Boolean).join(' · ')
  return (
    <PopupMenu anchor={menu.at} close={close} label={cn('下载任务操作', 'Download actions')} cls="dl-menu">
      <div className="dl-menu-info" data-state={many ? 'batch' : group(j)}>
        <i>
          <Graphic size={19} />
        </i>
        <div>
          <strong data-tip={heading}>{heading}</strong>
          <small>{summary.filter(Boolean).join(' · ')}</small>
        </div>
        {!many && progress > 0 && <progress value={progress} max={100} />}
        {!many && j.reason && <p data-tip={j.reason}>{j.reason}</p>}
        {!many && qualityNotice(j, en) && <p>{qualityNotice(j, en)}</p>}
        {blocked.size > 0 && (
          <p data-tip={blockedSummary}>
            {cn('音源未提供下载', 'Download unavailable from source')} · {blockedSummary}
          </p>
        )}
      </div>
      <hr />
      {accountHelp && (
        <button role="menuitem" onClick={() => open('settings:sources')}
          data-tip={cn('登录不保证下载权限，返回后请手动重试原任务', 'Access depends on the source. Return to retry manually.')}>
          <Icon name="users" />
          <span>{cn('检查音源账号', 'Check music accounts')}</span>
        </button>
      )}
      {ready && (
        <button role="menuitem" onClick={() => send({ type: 'playDownload', id: j.id })}>
          <Icon name="playDownloaded" />
          {cn('播放下载文件', 'Play downloaded file')}
        </button>
      )}
      {!many && track && canComment(track) && (
        <CommentMenuItem
          target={track}
          label={track.video ? cn('视频评论', 'Video comments') : cn('歌曲评论', 'Track comments')}
          onClick={() => open('comments:' + track.id)}
        />
      )}
      {!many && linked && (
        <button role="menuitem" onClick={() => send({ type: 'showDownload', id: j.id })}>
          <Icon name="locateFile" />
          {cn('打开所在位置', 'Show in folder')}
        </button>
      )}
      {!many && done && (
        <button
          role="menuitem"
          data-tip={settingHelp('relinkDownload', en)}
          onClick={() => send({ type: 'relinkDownload', id: j.id })}
        >
          <Link2 />
          {cn('关联下载文件…', 'Relink file…')}
        </button>
      )}
      {action(
        'retry',
        many
          ? cn('重试选中任务', 'Retry selected')
          : j.matchOnly
            ? cn('重新查找其他来源', 'Retry other sources')
            : cn('重新下载', 'Retry download'),
        <Icon name={!many && j.matchOnly ? 'matchRecording' : 'downloadAgain'} />
      )}
      {!many &&
        (retry || j.state === '已取消') &&
        !j.matchOnly &&
        j.kind === 'music' &&
        canMatchDownload(track) && (
          <button
            role="menuitem"
            onClick={() => send({ type: 'downloadAlternative', id: j.trackId || j.id })}
          >
            <Icon name="downloadSource" />
            {cn('换源下载', 'Download from another source')}
          </button>
        )}
      <JobTools jobs={jobs} s={s} send={send} en={en} schedule={schedule} />
      {action(
        'cancel',
        many ? cn('取消选中下载', 'Cancel selected') : cn('取消下载', 'Cancel download'),
        <Ban />
      )}
      {(cancel || retry || (!many && done)) && <hr />}
      {toggle && (
        <button role="menuitem" onClick={toggle}>
          {checked ? <SquareMinus /> : <SquareCheck />}
          {checked ? cn('取消选择', 'Clear selection') : cn('选择此任务', 'Select this job')}
        </button>
      )}
      {remove &&
        action(
          'remove',
          many ? cn('移除选中记录…', 'Remove selected records…') : cn('移除记录…', 'Remove record…'),
          <Icon name="downloadRemove" />
        )}
    </PopupMenu>
  )
}

function DownloadRow({
  navigate,
  s,
  en,
  send,
  j: original,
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
  checked: boolean
  toggle: (on: boolean, shift: boolean) => void
  pick: (shift: boolean, additive: boolean) => void
  disabled: boolean
}) {
  const j = useJob(original)
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const track = s.tracks[j.trackId || j.id]
  const recording = downloadCredits(j, track)
  const source = j.actualSource || track?.source
  const done = j.state === '已完成'
  const playable = group(j) === 'done' && j.kind !== 'lyrics'
  const active = j.state === '下载中'
  const cover = j.kind === 'lyrics' ? undefined : tileCover(track?.cover)
  const phases = {
    resolve: cn('解析音源', 'Resolving'),
    transfer: cn('下载中', 'Downloading'),
    verify: cn('校验文件', 'Verifying'),
    tags: cn('写入标签', 'Tagging'),
    lyrics: cn('保存歌词', 'Saving lyrics'),
    publish: cn('保存文件', 'Saving')
  }
  const phase = active && j.phase && phases[j.phase]
  const missing = needsFile(j)
  const retry = acceptsJob(j, 'retry')
  const name = fileOf(j, recording.title)
  const kind = j.kind === 'video' ? 'MV' : j.kind === 'lyrics' ? cn('歌词', 'Lyrics') : cn('音频', 'Audio')
  const Media = j.kind === 'video' ? Video : j.kind === 'lyrics' ? FileText : FileMusic
  const play = () => send({ type: 'playDownload', id: j.id })
  const pct = j.total ? Math.min(100, Math.floor((j.bytes * 100) / j.total)) : undefined
  const remain = j.speed && j.total > j.bytes ? Math.ceil((j.total - j.bytes) / j.speed) : 0
  const status = j.busy
    ? cn('处理中', 'Working')
    : j.startAt
      ? cn('定时开始', 'Scheduled')
      : phase ||
        (missing
          ? j.integrity === 'changed'
            ? cn('文件已变化', 'Changed')
            : j.integrity === 'missing'
              ? cn('文件缺失', 'Missing')
              : cn('未关联', 'Unlinked')
          : j.duplicateOf
            ? cn('可能重复', 'Duplicate')
            : (en ? states[j.state] : j.state) || j.state)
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
  const notice = qualityNotice(j, en)
  const detail = [j.actualQuality || j.format?.toUpperCase(), j.lyricFormat?.toUpperCase()]
    .filter(Boolean)
    .join(' + ')
  return (
    <div
      role="listitem"
      className="job dl-grid"
      data-state={group(j)}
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
        {canManage(j, 'move') && (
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
            <span className="dl-play" aria-hidden="true">
              <Icon name="playSolid" size={20} />
            </span>
          </Btn>
        ) : (
          <span className="dl-art">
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
          </span>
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
            <span className="dl-small-size">{sizeOf(j) > 0 ? describeBytes(sizeOf(j)) : ''}</span>
          </div>
        </div>
      </div>
      <div className="dl-size">
        {sizeOf(j) > 0 ? describeBytes(sizeOf(j)) : '—'}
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
        {(retry || j.state === '已取消') &&
          !j.matchOnly &&
          j.kind === 'music' &&
          canMatchDownload(track) && (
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
        {j.state === '已取消' &&
          primary(
            cn('重新下载', 'Download again'),
            cn('重下', 'Restart'),
            <Icon name="downloadAgain" />,
            () => send({ type: 'downloadCenter', operation: 'redownload', jobIds: [j.id] })
          )}
        {group(j) === 'done' &&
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

export function DownloadList({ open, s, en, send, searchInput, navigate }: Props & Pick<Shared, 'open'> & {
  searchInput: RefObject<HTMLInputElement | null>
  navigate: VisitCredit
}) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const groupMenu = useItemMenu()
  const [menu, showMenu] = useState<JobAnchor | null>(null)
  const [scope, filter] = useState<Group>(() => choice('tab', 'downloads.group', groups, 'all'))
  useRecord('tab', 'downloads.group', scope)
  const [query, search] = useText('downloads.query')
  const [selection, select] = useState(new Set<string>())
  const readOrder = (group: Group) => {
    const [field, dir] = (recall('sort', 'downloads.' + group) || '').split('/')
    const key = (['title', 'size', 'status', 'addedAt', 'finishedAt', 'quality'] as Order[]).find((k) => k === field)
    return key ? { key, desc: dir === 'desc' } : undefined
  }
  const [order, sort] = useState(() => readOrder(scope))
  useRecord('sort', 'downloads.' + scope, order ? order.key + (order.desc ? '/desc' : '/asc') : '')
  const [multi, setMulti] = useState(false)
  const [details, expand] = useState<{ id: string; keyboard: boolean }>()
  const opened = details?.id
  const [folded, fold] = useState(new Set<string>())
  const [scheduled, schedule] = useState<string[]>([])
  // Keep grip reordering inside the list. A native drag session can be
  // cancelled by a window manager or lose its row during virtualization.
  const pointer = useRef<{ id: number; job: string; index: number; over?: HTMLElement } | null>(null)
  function clearGrip() {
    const current = pointer.current
    pointer.current = null
    if (!current) return
    if (current.over) delete current.over.dataset.over
    const list = scroll.current
    if (list?.hasPointerCapture(current.id)) list.releasePointerCapture(current.id)
    if (list) delete list.dataset.moving
  }
  function gripOver(e: React.PointerEvent<HTMLDivElement>) {
    const current = pointer.current
    if (!current || e.pointerId !== current.id) return
    const hit = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>('.dl-slot[data-movable]')
    const next =
      hit && e.currentTarget.contains(hit) && hit.dataset.movable !== current.job ? hit : undefined
    if (current.over && current.over !== next) delete current.over.dataset.over
    current.over = next
    if (next) next.dataset.over = Number(next.dataset.index) > current.index ? 'after' : 'true'
    return next?.dataset.movable
  }
  const compact = s.prefs.downloadCompact
  const anchor = useRef('')
  const { scroll, bind: bindJobs, top, bottom } = useListViewport()
  usePaneMotion(scroll, scope, useMotion(s.prefs).lists)
  const terms = en
    ? ['All', 'Queue', 'Attention', 'Complete', 'Other']
    : ['全部', '下载队列', '待处理', '已完成', '其他记录']
  const sortable = useJobs(s.jobs, order?.key === 'size')
  const { jobs, counts } = useMemo(() => {
    const q = query.trim().toLowerCase()
    const counts = { all: 0, active: 0, done: 0, retry: 0, skipped: 0 }
    const jobs = sortable.filter((j) => {
      const recording = q ? downloadCredits(j, s.tracks[j.trackId || j.id]) : undefined
      if (
        q &&
        ![
          recording?.title,
          j.fileName,
          j.previousName,
          j.format,
          j.actualSource,
          j.originalSource,
          recording?.artist,
          recording?.album,
          j.batchName,
          s.tracks[j.trackId || j.id]?.album,
          s.tracks[j.trackId || j.id]?.artist
        ].some((v) => v?.toLowerCase().includes(q))
      )
        return false
      const key = group(j)
      counts[key]++
      counts.all++
      return scope === 'all' || scope === key
    })
    if (order)
      jobs.sort(
        (a, b) =>
          (order.desc ? -1 : 1) *
          (order.key === 'addedAt' || order.key === 'finishedAt'
            ? (a[order.key] || 0) - (b[order.key] || 0)
            : order.key === 'quality'
              ? qualityRank(a) - qualityRank(b)
              : order.key === 'size'
                ? sizeOf(a) - sizeOf(b)
                : order.key === 'status'
                  ? groups.indexOf(group(a)) - groups.indexOf(group(b))
                  : a.title.localeCompare(b.title, en ? 'en' : 'zh-CN', { numeric: true }))
      )
    const ordered =
      !order && (scope === 'active' || scope === 'all')
        ? [
            ...queueOrder(jobs),
            ...jobs
              .filter((j) => !inQueue(j))
              .sort((a, b) => groups.indexOf(group(a)) - groups.indexOf(group(b)))
          ]
        : jobs
    return { jobs: ordered, counts }
  }, [query, scope, order, sortable, s.tracks, en])
  const { batches, visible } = useMemo(() => {
    const batchKey = (j: Job) =>
      scope === 'all' && !order && j.batchId ? group(j) + '/' + j.batchId : j.batchId || ''
    const batches = new Map<string, Job[]>()
    for (const job of jobs)
      if (job.batchId) {
        const key = batchKey(job)
        if (!batches.has(key)) batches.set(key, [])
        batches.get(key)!.push(job)
      }
    const visible = jobs.filter(
      (j) => !j.batchId || !folded.has(batchKey(j)) || batches.get(batchKey(j))?.[0] === j
    )
    return { batches, visible }
  }, [jobs, folded, order, scope])
  const rows = useVirtualizer({
    count: visible.length,
    // The sticky labels precede the virtual rows in normal flow. Include
    // their offset when resolving a keyboard jump after measuring tall rows.
    paddingStart: top,
    scrollPaddingStart: top,
    scrollPaddingEnd: bottom,
    getScrollElement: () => scroll.current,
    estimateSize: () => (compact ? 56 : 76),
    overscan: 6,
    getItemKey: (i) => visible[i].id + (compact ? '-compact' : '')
  })
  // Offset the visible range once. Its rows stay in flow while a detail card changes height.
  useBrowsePosition(scroll, visible.length ? 'downloads.' + scope + '.' + viewId(query) : '',
    listRows(visible.length, (i) => visible[i].id, compact ? 56 : 76))
  const pending = useRef<{ index: number; id: string; source: HTMLElement } | null>(null)
  function focusRow() {
    const target = pending.current
    if (!target) return
    const lost = !target.source.isConnected && document.activeElement === document.body
    if (visible[target.index]?.id !== target.id || (!lost && document.activeElement !== target.source)) {
      pending.current = null
      return
    }
    const row = scroll.current?.querySelector<HTMLElement>('.dl-slot[data-index="' + target.index + '"] .job')
    if (row) {
      pending.current = null
      row.focus({ preventScroll: true })
      row.scrollIntoView({ block: 'nearest' })
    }
  }
  useLayoutEffect(focusRow)
  const virtualItems = rows.getVirtualItems()
  const lastItem = virtualItems.at(-1)
  const selected = jobs.filter((j) => selection.has(j.id))
  const removeSelected = jobAction(selected, 'remove', send)
  const target = menu ? jobs.find((j) => j.id === menu.id) : undefined
  const inSelection = !!target && selection.has(target.id)
  const all = jobs.length > 0 && selected.length === jobs.length
  const clearSelection = () => {
    if (document.activeElement?.closest('.dl-batch')) {
      scroll.current?.querySelector<HTMLInputElement>('.dl-labels input')?.focus({ preventScroll: true })
    }
    showMenu(null)
    select(new Set())
    setMulti(false)
    anchor.current = ''
  }
  const reset = () => {
    clearSelection()
    if (scroll.current) scroll.current.scrollTop = 0
  }
  const change = (next: Group) => {
    sort(readOrder(next))
    filter(next)
    reset()
  }
  const chooseAll = () => {
    if (jobs.length > limit) return
    anchor.current = ''
    select(new Set(all ? [] : jobs.slice(0, limit).map((j) => j.id)))
  }
  const toggle = (index: number, on: boolean, shift: boolean) => {
    const from = shift ? jobs.findIndex((j) => j.id === anchor.current) : -1
    const next = new Set(selected.map((j) => j.id))
    const start = from < 0 ? index : from
    for (let i = Math.min(start, index); i <= Math.max(start, index); i++) {
      if (on && next.size < limit) next.add(jobs[i].id)
      if (!on) next.delete(jobs[i].id)
    }
    if (from < 0) anchor.current = jobs[index].id
    select(next)
  }
  // A collapsed batch has a virtual slot for its heading but no actionable row.
  const collapsed = (job: Job) => {
    if (!job.batchId) return false
    const key = scope === 'all' && !order ? group(job) + '/' + job.batchId : job.batchId
    return folded.has(key) && (batches.get(key)?.length ?? 0) > 1
  }
  function pickRow(index: number, shift: boolean, additive: boolean) {
    const job = visible[index]
    const from = shift ? visible.findIndex((j) => j.id === anchor.current && !collapsed(j)) : -1
    if (from < 0) {
      if (additive) toggle(jobs.indexOf(job), !selection.has(job.id), false)
      else {
        anchor.current = job.id
        select(new Set([job.id]))
      }
      return
    }
    const next = new Set(additive ? selected.map((j) => j.id) : [])
    for (let i = Math.min(from, index); i <= Math.max(from, index); i++) {
      if (!collapsed(visible[i])) next.add(visible[i].id)
      if (next.size > limit) return
    }
    select(next)
  }
  const actions = [
    ['pause', cn('暂停所选', 'Pause selected'), <Icon name="pauseSelection" />],
    ['resume', cn('继续所选', 'Resume selected'), <Icon name="resumeSelection" />],
    ['retry', cn('重试选中', 'Retry selected'), <Icon name="retrySelection" />],
    ['cancel', cn('取消选中下载', 'Cancel selected'), <Ban />],
    ['remove', cn('移除选中记录', 'Remove selected'), <Icon name="removeSelection" />]
  ] as const
  const heading = (key: Order, text: string) => (
    <button
      className={'dl-order dl-' + key + '-order'}
      aria-description={
        order?.key !== key
          ? cn('按此列升序排列', 'Sort ascending')
          : order.desc
            ? cn('当前降序，点击恢复原始顺序', 'Descending. Click for original order')
            : cn('当前升序，点击切换为降序', 'Ascending. Click to sort descending')
      }
      onClick={() =>
        sort(order?.key !== key ? { key, desc: false } : order.desc ? undefined : { key, desc: true })
      }
    >
      {text}
      {order?.key === key && (order.desc ? <ArrowDown /> : <ArrowUp />)}
    </button>
  )
  if (!s.jobs.length)
    return (
      <div className="empty dl-empty">
        <ArrowDownToLine size={44} />
        <h2>{cn('暂无下载任务', 'No downloads')}</h2>
        <p>
          {cn(
            '从歌曲或 MV 的菜单中选择「下载」，即可在这里查看进度。',
            'Choose Download from a song or video menu to follow its progress here.'
          )}
        </p>
      </div>
    )
  return (
    <section
      className="download-center"
      data-multi={multi || !!selected.length}
      data-compact={compact}
      onKeyDown={(e) => {
        const target = e.target as HTMLElement
        if (!e.currentTarget.contains(target) || blockedShortcut(e.nativeEvent)) return
        if (e.key === 'Escape' && pointer.current) {
          e.preventDefault()
          e.stopPropagation()
          clearGrip()
          return
        }
        if (e.key === 'Escape' && (selected.length || multi)) {
          e.preventDefault()
          e.stopPropagation()
          clearSelection()
          return
        }
        if (editingShortcut(e.nativeEvent) && !target.matches('input[data-multi]')) return
        const key = e.key.toLowerCase()
        if (listPrimary(e.nativeEvent) && ['a', 'i', 'f'].includes(key)) {
          e.preventDefault()
          e.stopPropagation()
          if (key === 'f') {
            searchInput.current?.focus()
            searchInput.current?.select()
          } else if (key === 'a') {
            if (!all) chooseAll()
          } else if (!e.repeat && jobs.length - selected.length <= limit) {
            select(new Set(jobs.filter((job) => !selection.has(job.id)).map((job) => job.id)))
          }
          return
        }
        if (listDelete(e.nativeEvent)) {
          if (removeSelected.count && target.matches('.job, input[data-multi], .dl-group button, .dl-batch button')) {
            e.preventDefault()
            e.stopPropagation()
            removeSelected.run()
          }
          return
        }
        if (!target.matches('.job,.job input[data-multi]') || e.ctrlKey || e.altKey || e.metaKey) return
        const index = pending.current?.source === target
          ? pending.current.index
          : Number(target.closest<HTMLElement>('.dl-slot')?.dataset.index)
        let to = rowDestination(e.key, index, visible.length)
        if (to === undefined) return
        e.preventDefault()
        e.stopPropagation()
        const direction = e.key === 'ArrowUp' || e.key === 'End' ? -1 : 1
        while (visible[to] && collapsed(visible[to])) to += direction
        if (!visible[to]) return
        if (e.shiftKey) {
          if (!anchor.current || !selected.length) anchor.current = visible[index].id
          pickRow(to, true, false)
        } else anchor.current = visible[to].id
        pending.current = { index: to, id: visible[to].id, source: target }
        rows.scrollToIndex(to, { align: 'auto' })
        focusRow()
      }}
    >
      <DownloadSummary
        s={s}
        en={en}
        send={send}
        multi={multi || !!selected.length}
        toggle={() => {
          if (multi || selected.length) {
            clearSelection()
            setMulti(false)
          } else setMulti(true)
        }}
      />
      <Reveal>
        {scheduled.length > 0 && (
          <ScheduleBar
            ids={scheduled}
            en={en}
            send={send}
            close={(applied) => {
              schedule([])
              if (applied) clearSelection()
              scroll.current
                ?.querySelector<HTMLInputElement>('.dl-labels input')
                ?.focus({ preventScroll: true })
            }}
          />
        )}
      </Reveal>
      <div className="download-tools">
        <PageTabs
          className="dl-tabs"
          en={en}
          label={cn('筛选下载', 'Filter downloads')}
          items={groups.map((id, i) => ({ id, label: terms[i], icon: statusIcons[id], count: counts[id] }))}
          current={scope}
          onChange={change}
        />
        <div className="dl-search-tools">
          <div className="filter dl-search">
            <Search />
            <FilterInput
              ref={searchInput}
              aria-label={cn('搜索下载', 'Search downloads')}
              placeholder={cn('搜索下载', 'Search downloads')}
              value={query}
              onValue={(text) => {
                search(text)
                reset()
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && query) {
                  e.stopPropagation()
                  search('')
                  reset()
                }
              }}
            />
            <FieldClear
              visible={!!query}
              label={cn('清空搜索', 'Clear search')}
              onClear={() => {
                search('')
                reset()
              }}
            />
          </div>
          <MenuButton
            title={cn('下载排序', 'Sort downloads')}
            content={
              <>
                <button onClick={() => sort(undefined)}>
                  <Icon name="resetSort" />
                  {cn('默认顺序', 'Default order')}
                  {!order && <Check />}
                </button>
                {(
                  [
                    ['addedAt', cn('加入时间', 'Date added')],
                    ['finishedAt', cn('完成时间', 'Date completed')],
                    ['quality', cn('音质', 'Quality')],
                    ['size', cn('文件大小', 'File size')],
                    ['title', cn('文件名', 'Name')]
                  ] as const
                ).map(([key, label]) => (
                  <button key={key} onClick={() => sort({ key, desc: order?.key !== key || !order.desc })}>
                    {order?.key === key && !order.desc ? <ArrowUp /> : <ArrowDown />}
                    {label}
                    {order?.key === key && <Check />}
                  </button>
                ))}
              </>
            }
          >
            <ListFilterPlus />
          </MenuButton>
        </div>
      </div>
      {menu && target && (
        <JobMenu
          open={open}
          s={s}
          en={en}
          send={send}
          menu={menu}
          schedule={schedule}
          close={() => showMenu(null)}
          jobs={inSelection ? selected : [target]}
          checked={inSelection}
          toggle={
            inSelection
              ? () => {
                  select(new Set())
                  anchor.current = ''
                }
              : selected.length < limit
                ? () => toggle(jobs.indexOf(target), true, false)
                : undefined
          }
        />
      )}
      <ListViewport en={en}
        className="jobs"
        ref={bindJobs}
        tabIndex={-1}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0 || pointer.current) return
          const element = e.target as Element
          if (element.closest('button,input,label,a,[role="button"]')) return
          const row = element.closest('.job')?.closest<HTMLElement>('.dl-slot[data-movable]')
          const job = row?.dataset.movable
          if (!row || !job) return
          e.preventDefault()
          e.currentTarget.focus({ preventScroll: true })
          e.currentTarget.setPointerCapture(e.pointerId)
          e.currentTarget.dataset.moving = 'true'
          pointer.current = { id: e.pointerId, job, index: Number(row.dataset.index) }
        }}
        onPointerMove={gripOver}
        onPointerUp={(e) => {
          const current = pointer.current
          if (!current || e.pointerId !== current.id) return
          const target = gripOver(e)
          clearGrip()
          if (target) send({ type: 'downloadCenter', operation: 'move', jobIds: [current.job], target })
        }}
        onPointerCancel={(e) => {
          if (pointer.current?.id === e.pointerId) clearGrip()
        }}
        onLostPointerCapture={(e) => {
          if (pointer.current?.id === e.pointerId) clearGrip()
        }}
        onScroll={(e) => {
          // A row may have scrolled into view immediately before the right click.
          if (menu && menu.scrollTop !== e.currentTarget.scrollTop) showMenu(null)
        }}
      >
        <div className="dl-grid dl-labels" data-batch={!!selected.length}>
          <ListCheckbox
            className="dl-check"
            title={cn('全选当前任务', 'Select visible jobs')}
            checked={all}
            mixed={!all && selected.length > 0}
            disabled={!jobs.length || jobs.length > limit}
            toggle={chooseAll}
          />
          <ActionSwitch selected={!!selected.length} className="dl-heading">
            {selected.length ? (
              <div className="dl-batch">
                <b>{en ? selected.length + ' selected' : '已选 ' + selected.length + ' 项'}</b>
                {actions.map(([action, title, glyph]) => {
                  const { count, run } = action === 'remove' ? removeSelected : jobAction(selected, action, send)
                  return (
                    <Reveal key={action} mode="inline">
                      {!!count && (
                        <button
                          aria-label={title}
                          data-tip={title + ' · ' + count}
                          onClick={run}
                        >
                          {glyph}
                          <span>
                            {title} · {count}
                          </span>
                        </button>
                      )}
                    </Reveal>
                  )
                })}
                <MenuButton
                  title={cn('更多批量操作', 'More batch actions')}
                  content={<JobTools s={s} en={en} send={send} jobs={selected} schedule={schedule} />}
                >
                  <Icon name="batchJobs" />
                </MenuButton>
                <button aria-label={cn('取消选择', 'Clear selection')} onClick={clearSelection}>
                  <Icon name="clearSelection" size={16} />
                </button>
              </div>
            ) : (
              <>
                {heading('title', cn('歌曲与文件', 'Track / file'))}
                {heading('size', cn('文件大小', 'Size'))}
                {heading('status', cn('状态', 'Status'))}
                <span>{cn('操作', 'Actions')}</span>
              </>
            )}
          </ActionSwitch>
        </div>
        {jobs.length ? (
          <div
            role="list"
            style={{
              paddingTop: virtualItems.length ? virtualItems[0].start - top : 0,
              paddingBottom: lastItem ? Math.max(0, rows.getTotalSize() - lastItem.end) : 0
            }}
          >
            {virtualItems.map((item) => {
              const j = visible[item.index]
              const batch =
                scope === 'all' && !order && j.batchId ? group(j) + '/' + j.batchId : j.batchId || ''
              const section =
                scope === 'all' && !order && (!item.index || group(visible[item.index - 1]) !== group(j))
              const members = batches.get(batch) || []
              const collapsed = members.length > 1 && folded.has(batch)
              function toggleGroup() {
                const next = new Set(folded)
                if (collapsed) next.delete(batch)
                else next.add(batch)
                fold(next)
              }
              function selectGroup(header: HTMLElement) {
                if (members.length > limit) return
                anchor.current = collapsed ? '' : j.id
                select(new Set(members.map((x) => x.id)))
                // Folded groups keep their keyboard target on the heading.
                header.closest('.dl-slot')?.querySelector<HTMLElement>('.job')?.focus({ preventScroll: true })
              }
              const movable = !order && canManage(j, 'move') && !collapsed
              return (
                <div
                  className="dl-slot"
                  ref={rows.measureElement}
                  data-index={item.index}
                  data-movable={movable ? j.id : undefined}
                  onDragStart={(event) => {
                    if (movable) event.preventDefault()
                  }}
                  key={item.key}
                >
                  {section && (
                    <div className="dl-section" data-state={group(j)}>
                      {terms[groups.indexOf(group(j))]} <small>{counts[group(j)]}</small>
                    </div>
                  )}
                  {members.length > 1 && members[0] === j && (
                    <div className="dl-group" {...groupMenu.bind(batch)}>
                      {groupMenu.render(batch, j.batchName || cn('批量下载', 'Batch'), (header) => (
                        <>
                          <button role="menuitem" onClick={toggleGroup}>
                            {collapsed ? <ChevronRight /> : <ChevronDown />}
                            <span>{collapsed ? cn('展开分组', 'Expand group') : cn('收起分组', 'Collapse group')}</span>
                          </button>
                          <Choice icon="selectGroup" disabled={members.length > limit} click={() => selectGroup(header)}>
                            {cn('选择整组', 'Select group')}
                          </Choice>
                        </>
                      ))}
                      <button aria-expanded={!collapsed} onClick={toggleGroup}>
                        <ChevronRight aria-hidden />
                        <b>{j.batchName || cn('批量下载', 'Batch')}</b>
                        <span>
                          {members.filter((x) => group(x) === 'done').length} / {members.length}
                        </span>
                      </button>
                      <button
                        disabled={members.length > limit}
                        onClick={(e) => selectGroup(e.currentTarget)}
                      >
                        <Icon name="selectGroup" />
                        {cn('选择整组', 'Select group')}
                      </button>
                    </div>
                  )}
                  {!collapsed && (
                    <DownloadRow
                      navigate={navigate}
                      expanded={opened === j.id}
                      expand={(keyboard) => expand(opened === j.id ? undefined : { id: j.id, keyboard })}
                      s={s}
                      en={en}
                      send={send}
                      j={j}
                      menuOpen={menu?.id === j.id}
                      openMenu={(at) =>
                        showMenu(
                          menu?.at === at
                            ? null
                            : { id: j.id, at, scrollTop: scroll.current?.scrollTop ?? 0 }
                        )
                      }
                      checked={selection.has(j.id)}
                      disabled={!selection.has(j.id) && selected.length >= limit}
                      toggle={(next, shift) => toggle(jobs.indexOf(j), next, shift)}
                      pick={(shift, additive) => pickRow(item.index, shift, additive)}
                    />
                  )}
                  <Reveal
                    mode="details"
                    className="dl-detail-reveal"
                    keepTriggerVisible={opened === j.id && details?.keyboard}
                  >
                    {!collapsed && opened === j.id && (
                      <DownloadDetails jobs={[j]} en={en} s={s} send={send} schedule={schedule} navigate={navigate} />
                    )}
                  </Reveal>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="dl-empty">
            <Search size={32} />
            <p>{cn('没有符合条件的任务', 'No matching downloads')}</p>
            <button
              className="pill"
              onClick={() => {
                change('all')
                search('')
              }}
            >
              <ActionListFilter size={15} aria-hidden="true" className="action-symbol" />
              {cn('查看全部任务', 'Show all downloads')}
            </button>
          </div>
        )}
      </ListViewport>
    </section>
  )
}
