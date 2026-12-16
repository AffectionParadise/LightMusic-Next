import { useState } from 'react'
import { ArrowDownToLine, Ban, FolderSearch, Link2, Trash2 } from 'lucide-react'
import { acceptsJob, describeBytes, type JobAction } from '../../shared/download'
import { QualityBadge, SourceBadge } from './TrackBadges'
import { Btn, type Shared } from './App'
import { Icon } from './Controls'
import './downloads.css'
type Props = Pick<Shared, 's' | 'en' | 'send'>
export function DownloadActions({ s, en, send }: Props) {
  const enabled = (action: JobAction) => s.jobs.some((j) => acceptsJob(j, action))
  return (
    <>
      <Btn
        title={en ? 'Retry failed' : '重试未完成任务'}
        disabled={!enabled('retry')}
        click={() => send({ type: 'retryJobs' })}
      >
        <Icon name="refresh" />
      </Btn>
      <Btn
        title={en ? 'Cancel all downloads' : '取消全部下载'}
        disabled={!enabled('cancel')}
        click={() => send({ type: 'manageJobs', action: 'cancel' })}
      >
        <Ban />
      </Btn>
      <Btn
        title={en ? 'Clear records' : '清理记录'}
        disabled={!enabled('remove')}
        click={() => send({ type: 'clearJobs' })}
      >
        <Icon name="clear" />
      </Btn>
      <Btn
        title={en ? 'Relink download folder' : '关联下载目录'}
        disabled={!s.jobs.some((j) => j.state === '已完成' && (j.fileName || j.previousName))}
        click={() => send({ type: 'relinkFolder' })}
      >
        <FolderSearch />
      </Btn>
      <button className="pill" onClick={() => send({ type: 'downloadFolder' })}>
        <Icon name="locateFile" />
        {en ? 'Folder' : '下载目录'}
      </button>
      {!!s.videoDestination && (
        <button className="pill" onClick={() => send({ type: 'videoFolder' })}>
          <Icon name="videoFolder" />
          {en ? 'MV folder' : 'MV 目录'}
        </button>
      )}
    </>
  )
}
const labels: Record<string, string> = {
  等待中: 'Queued',
  下载中: 'Downloading',
  已完成: 'Complete',
  中断: 'Interrupted',
  失败: 'Failed',
  已跳过: 'Skipped'
}
export function DownloadList({ s, en, send }: Props) {
  const [checked, select] = useState<string[]>([])
  const [scope, filter] = useState('all')
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const scopes = [
    ['all', cn('全部任务', 'All')],
    ['active', cn('进行中', 'Active')],
    ['done', cn('已完成', 'Complete')],
    ['retry', cn('失败和中断', 'Failed or interrupted')],
    ['skipped', cn('已跳过', 'Skipped')]
  ]
  const groups: Record<string, typeof s.jobs> = {
    all: s.jobs,
    active: [],
    done: [],
    retry: [],
    skipped: []
  }
  for (const job of s.jobs)
    groups[
      acceptsJob(job, 'cancel')
        ? 'active'
        : acceptsJob(job, 'retry')
          ? 'retry'
          : job.state === '已完成'
            ? 'done'
            : 'skipped'
    ].push(job)
  const jobs = groups[scope]
  const ids = new Set(checked)
  const selected = jobs.filter((j) => ids.has(j.id))
  const batch = (action: JobAction) =>
    send({ type: 'manageJobs', action, jobIds: selected.map((j) => j.id) })
  const all = jobs.length > 0 && jobs.length === selected.length
  const actions: [JobAction, string][] = [
    ['retry', cn('重试选中', 'Retry selected')],
    ['cancel', cn('取消选中下载', 'Cancel selected')],
    ['remove', cn('移除选中记录', 'Remove selected')]
  ]
  if (!s.jobs.length)
    return (
      <div className="empty">
        <ArrowDownToLine size={48} />
        <h2>{cn('暂无下载任务', 'No downloads')}</h2>
      </div>
    )
  return (
    <>
      <div className="row download-tools">
        <label>
          <input
            type="checkbox"
            aria-label={cn('全选当前任务', 'Select visible jobs')}
            checked={all}
            disabled={!jobs.length || jobs.length > 10000}
            onChange={() => select(all ? [] : jobs.map((j) => j.id))}
          />{' '}
          {cn('全选', 'All')}
        </label>
        <select
          aria-label={cn('任务状态', 'Job status')}
          value={scope}
          onChange={(e) => {
            filter(e.target.value)
            select([])
          }}
        >
          {scopes.map(([key, label]) => (
            <option key={key} value={key}>
              {label} ({groups[key].length})
            </option>
          ))}
        </select>
        {selected.length ? (
          <>
            <span>{selected.length}</span>
            {actions.map(([action, label]) => (
              <button
                key={action}
                className="pill"
                disabled={!selected.some((j) => acceptsJob(j, action))}
                onClick={() => batch(action)}
              >
                {label}
              </button>
            ))}
          </>
        ) : (
          <small>
            {cn('进行中', 'Active')} {groups.active.length} · {cn('已完成', 'Complete')}{' '}
            {groups.done.length}
          </small>
        )}
      </div>
      <div className="jobs" key={scope}>
        {!jobs.length && <p>{cn('没有符合条件的任务', 'No matching downloads')}</p>}
        {jobs.map((j) => {
          const playing = j.state === '已完成' && j.fileName && j.kind !== 'lyrics'
          const active = acceptsJob(j, 'cancel')
          const kind =
            j.kind === 'video' ? 'MV' : j.kind === 'lyrics' ? cn('歌词', 'Lyrics') : cn('音频', 'Audio')
          const percent = j.total ? Math.min(100, Math.floor((j.bytes * 100) / j.total)) : undefined
          const time = j.speed && j.total > j.bytes ? Math.ceil((j.total - j.bytes) / j.speed) : 0
          const status = (en ? labels[j.state] : j.state) || j.state
          return (
            <div
              className="job row"
              key={j.id}
              onDoubleClick={(e) => {
                if (playing && !(e.target as Element).closest('button,input'))
                  send({ type: 'playDownload', id: j.id })
              }}
            >
              <input
                type="checkbox"
                aria-label={cn('选择', 'Select') + ' ' + j.title + ' ' + kind}
                checked={ids.has(j.id)}
                disabled={!ids.has(j.id) && selected.length >= 10000}
                onChange={(e) =>
                  select(e.target.checked ? [...checked, j.id] : checked.filter((i) => i !== j.id))
                }
              />
              {playing ? (
                <Btn
                  title={cn('播放下载文件', 'Play downloaded file')}
                  click={() => send({ type: 'playDownload', id: j.id })}
                >
                  <Icon name="play" />
                </Btn>
              ) : (
                <Icon name="track" />
              )}
              <div className="job-name">
                <strong title={j.fileName || j.previousName || j.title}>
                  {j.fileName || j.previousName || j.title}
                </strong>
                <small>
                  {kind} {j.actualSource && <SourceBadge source={j.actualSource} en={en} />}{' '}
                  {j.kind !== 'video' && j.kind !== 'lyrics' && (
                    <QualityBadge
                      download
                      en={en}
                      track={(j.trackId && s.tracks[j.trackId]) || { source: j.actualSource || 'download' }}
                      quality={j.actualQuality}
                    />
                  )}{' '}
                  {j.actualQuality} {j.format?.toUpperCase()}{' '}
                  {j.lyricFormat && '+ ' + j.lyricFormat.toUpperCase()}{' '}
                  {j.bytes > 0 && describeBytes(j.bytes)}
                  {active && !!j.total && ' / ' + describeBytes(j.total)}
                </small>
                {j.reason && <small title={j.reason}>{j.reason}</small>}
              </div>
              <div className="job-status">
                <span>
                  {status} {j.state === '已完成' && !j.fileName && cn(' · 未关联', ' · Unlinked')}
                  {active && percent !== undefined ? ' ' + percent + '%' : ''}
                </span>
                {active && (
                  <progress
                    aria-label={j.title}
                    value={j.total || j.state === '等待中' ? j.bytes : undefined}
                    max={j.total || 1}
                  />
                )}
                {!!j.speed && (
                  <small>
                    {describeBytes(j.speed)}/s{' '}
                    {time > 0 && ' · ' + Math.floor(time / 60) + ':' + String(time % 60).padStart(2, '0')}
                  </small>
                )}
              </div>
              {j.state === '已完成' && (
                <Btn
                  title={cn('关联下载文件', 'Relink file')}
                  click={() => send({ type: 'relinkDownload', id: j.id })}
                >
                  <Link2 />
                </Btn>
              )}
              {j.fileName && (
                <Btn
                  title={cn('打开所在位置', 'Show in folder')}
                  click={() => send({ type: 'showDownload', id: j.id })}
                >
                  <Icon name="locateFile" />
                </Btn>
              )}
              {(active || acceptsJob(j, 'retry')) && (
                <button
                  className="pill"
                  onClick={() => send({ type: active ? 'cancel' : 'retry', id: j.id })}
                >
                  {active ? <Ban /> : <Icon name="refresh" />}
                  {active ? cn('取消', 'Cancel') : cn('重新下载', 'Retry')}
                </button>
              )}
              {!active && (
                <Btn
                  title={cn('移除记录', 'Remove record')}
                  click={() => send({ type: 'manageJobs', action: 'remove', jobIds: [j.id] })}
                >
                  <Trash2 />
                </Btn>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
