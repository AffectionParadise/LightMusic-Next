import { Ban, ChevronDown, FolderSearch, Link2, ListChecks, SquareCheck, SquareMinus } from 'lucide-react'
import { sourceName } from '../../../../shared/catalogue'
import { canComment } from '../../../../shared/comments'
import { acceptsJob, describeBytes, type JobAction } from '../../../../shared/download'
import { jobGroup } from '../../../../shared/downloadCenter'
import type { Job } from '../../../../shared/model'
import type { Shared } from '../../lib/appContract'
import { Btn } from '../../ui/Btn'
import { Icon } from '../../ui/Controls'
import { MenuButton, PopupMenu } from '../../ui/Popups'
import { useAccounts } from '../accounts/session'
import { CommentMenuItem } from '../comments/CommentMenuItem'
import { settingHelp } from '../settings/settingHelp'
import { DownloadFileActions, JobTools, requestedQuality } from './DownloadTools'
import { downloadJob, jobAction } from './downloadJob'
import { sizeOf } from './downloadListModel'
import { useJobs } from './downloadProgress'

type Props = Pick<Shared, 's' | 'en' | 'send'>
export type JobAnchor = {
  id: string
  scrollTop: number
  at: HTMLElement | { x: number; y: number; origin: HTMLElement }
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

export function JobMenu({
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
}: Props &
  Pick<Shared, 'open'> & {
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
  const { linked, name, Media, status, playable, match, notice } = downloadJob(j, track, en)
  const Graphic = many ? ListChecks : Media
  const heading = many ? cn('已选 ' + jobs.length + ' 项', jobs.length + ' selected') : name
  const total = jobs.reduce((bytes, job) => bytes + sizeOf(job), 0)
  const summary = many
    ? [cn('批量操作', 'Batch actions'), total && describeBytes(total)]
    : [status, j.actualQuality || j.format?.toUpperCase(), total && describeBytes(total)]
  const commands = {
    retry: jobAction(jobs, 'retry', send),
    cancel: jobAction(jobs, 'cancel', send),
    remove: jobAction(jobs, 'remove', send)
  }
  const action = (id: JobAction, text: string, icon: React.ReactNode) => {
    const { count, run } = commands[id]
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
  const ready = !many && playable
  const progress = active && j.total > 0 ? Math.min(100, (j.bytes * 100) / j.total) : 0
  const accounts = useAccounts(false)
  // 音源检查失败不足以判定登录过期。
  const blocked = new Map<string, number>()
  for (const job of jobs) {
    if (job.issue !== 'source' || job.matchOnly || job.kind === 'lyrics' || !acceptsJob(job, 'retry'))
      continue
    const source = job.originalSource || s.tracks[job.trackId || job.id]?.source
    if (source) blocked.set(source, (blocked.get(source) || 0) + 1)
  }
  const accountHelp = accounts?.some((a) => a.phase !== 'public' && blocked.has(a.source))
  const blockedSummary = !blocked.size
    ? ''
    : many
      ? [...blocked].map(([source, count]) => sourceName(source) + ' × ' + count).join(' · ')
      : [
          ...[...blocked.keys()].map((source) => sourceName(source)),
          requestedQuality(j, en),
          j.subfolder || cn('下载目录', 'Download folder')
        ]
          .filter(Boolean)
          .join(' · ')
  return (
    <PopupMenu anchor={menu.at} close={close} label={cn('下载任务操作', 'Download actions')} cls="dl-menu">
      <div className="dl-menu-info" data-state={many ? 'batch' : jobGroup(j)}>
        <i>
          <Graphic size={19} />
        </i>
        <div>
          <strong data-tip={heading}>{heading}</strong>
          <small>{summary.filter(Boolean).join(' · ')}</small>
        </div>
        {!many && progress > 0 && <progress value={progress} max={100} />}
        {!many && j.reason && <p data-tip={j.reason}>{j.reason}</p>}
        {!many && notice && <p>{notice}</p>}
        {blocked.size > 0 && (
          <p data-tip={blockedSummary}>
            {cn('音源未提供下载', 'Download unavailable from source')} · {blockedSummary}
          </p>
        )}
      </div>
      <hr />
      {accountHelp && (
        <button
          role="menuitem"
          onClick={() => open('settings:sources')}
          data-tip={cn(
            '登录不保证下载权限，返回后请手动重试原任务',
            'Access depends on the source. Return to retry manually.'
          )}
        >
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
      {!many && match && (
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
      {(commands.cancel.count > 0 || commands.retry.count > 0 || (!many && done)) && <hr />}
      {toggle && (
        <button role="menuitem" onClick={toggle}>
          {checked ? <SquareMinus /> : <SquareCheck />}
          {checked ? cn('取消选择', 'Clear selection') : cn('选择此任务', 'Select this job')}
        </button>
      )}
      {action(
        'remove',
        many ? cn('移除选中记录…', 'Remove selected records…') : cn('移除记录…', 'Remove record…'),
        <Icon name="downloadRemove" />
      )}
    </PopupMenu>
  )
}
