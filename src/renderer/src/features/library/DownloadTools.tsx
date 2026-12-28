import { useEffect, useRef, useState } from 'react'
import { downloadCredits, type VisitCredit } from '../../../../shared/trackCredits'
import { TrackLinks } from '../tracks/TrackLinks'
import {
  ArrowUpToLine,
  ListChecks,
  ArrowUp,
  ArrowDown,
  CalendarClock,
  CalendarOff,
  CircleArrowUp,
  Link2,
  Ban,
  FileDown,
  FileUp,
  FileWarning,
  CopyCheck,
  ListMusic,
  Image,
  Captions,
  Rows2,
  Rows3,
  HardDrive,
  Gauge,
  Check
} from 'lucide-react'
import { canManage, jobProgress, needsFile, type CenterOp } from '../../../../shared/downloadCenter'
import { useJob, useJobs } from './downloadProgress'
import { acceptsJob, canMatchDownload, describeBytes } from '../../../../shared/download'
import type { Job } from '../../../../shared/model'
import { audioLevels, qualityName, type AudioLevel } from '../../../../shared/quality'
import { Btn } from '../../ui/Btn'
import type { Shared } from '../../lib/appContract'
import { Icon } from '../../ui/Controls'
import { TimeField } from '../../ui/Inputs'
import { DatePicker } from '../annual/DatePicker'
import { isoDay, localDay } from '../../../../core/listeningRange'
import { MenuButton, Submenu } from '../../ui/Popups'

type Props = Pick<Shared, 'en' | 'send' | 's'>
const when = (ms?: number) => (ms ? new Date(ms).toLocaleString() : undefined)
const time = (sec: number) => Math.floor(sec / 60) + ':' + String(Math.round(sec) % 60).padStart(2, '0')

export function DownloadStatus({ jobs, en, small }: { jobs: Job[]; en: boolean; small: boolean }) {
  const p = jobProgress(useJobs(jobs))
  const count = p.active + p.waiting + p.paused
  if (!count) return null
  return (
    <small
      aria-hidden="true"
      className={'dl-side' + (small ? ' dl-side-dot' : '')}
      data-tip={count + (en ? ' in queue' : ' 项排队')}
    >
      {small ? '' : p.percent != null ? p.percent + '%' : count}
    </small>
  )
}

export function DownloadFileActions({ en, send, s }: Props) {
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const op = (key: CenterOp, text: string, icon: React.ReactNode) => (
    <button
      disabled={key !== 'import' && !s.jobs.some((j) => canManage(j, key))}
      onClick={() => send({ type: 'downloadCenter', operation: key })}
    >
      {icon}
      {text}
    </button>
  )
  return (
    <>
      {op('verify', tr('校验下载文件', 'Verify downloads'), <Icon name="downloadAudit" />)}
      {op('duplicates', tr('检查重复下载', 'Find duplicates'), <CopyCheck />)}
      <hr />
      {op('import', tr('导入下载记录…', 'Import records…'), <FileUp />)}
      {op('export', tr('导出下载记录…', 'Export records…'), <FileDown />)}
      {op('report', tr('导出诊断报告…', 'Export diagnostics…'), <FileWarning />)}
      <hr />
    </>
  )
}

export function DownloadSummary({
  s,
  send,
  en,
  multi,
  toggle
}: Props & { multi: boolean; toggle: () => void }) {
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const { active, paused, waiting, speed, percent } = jobProgress(useJobs(s.jobs))
  const compact = s.prefs.downloadCompact
  const space = s.downloadFree
  useEffect(() => {
    send({ type: 'downloadCenter', operation: 'storage' })
  }, [s.downloadDestination])
  const action = (operation: CenterOp, title: string, icon: React.ReactNode) =>
    s.jobs.some((j) => canManage(j, operation)) && (
      <Btn title={title} click={() => send({ type: 'downloadCenter', operation })}>
        {icon}
      </Btn>
    )
  return (
    <div className="dl-summary">
      <div className="dl-meter" style={{ '--portion': (percent || 0) + '%' } as React.CSSProperties}>
        <Gauge size={17} />
      </div>
      <div className="dl-summary-stat">
        <b>
          {active
            ? describeBytes(speed) + '/s'
            : paused
              ? tr('已暂停', 'Paused')
              : waiting
                ? tr('等待中', 'Waiting')
                : tr('队列空闲', 'Idle')}
        </b>
        <span>
          {active} {tr('下载中', 'active')} · {waiting} {tr('等待', 'waiting')} · {paused}{' '}
          {tr('暂停', 'paused')}
        </span>
      </div>
      {space != null && (
        <span className="dl-space" data-low={space < s.prefs.downloadReserve * 1048576}>
          <HardDrive size={15} />
          {tr('可用 ', 'Free ') + describeBytes(space)}
        </span>
      )}
      <div className="dl-quick">
        <Btn
          title={multi ? tr('完成选择', 'Finish selection') : tr('批量选择', 'Select multiple')}
          pressed={multi}
          cls={multi ? 'on' : ''}
          click={toggle}
        >
          <ListChecks />
        </Btn>
        {action('pause', tr('全部暂停', 'Pause all'), <Icon name="pauseDownloads" />)}
        {action('resume', tr('全部继续', 'Resume all'), <Icon name="resumeDownloads" />)}
        {action('offline', tr('播放已下载', 'Play downloads'), <Icon name="playDownloads" />)}
        <Btn
          title={compact ? tr('舒适列表', 'Comfortable rows') : tr('紧凑列表', 'Compact rows')}
          pressed={compact}
          cls={compact ? 'on' : ''}
          click={() => send({ type: 'settings', patch: { downloadCompact: !compact } })}
        >
          {compact ? <Rows2 /> : <Rows3 />}
        </Btn>
      </div>
    </div>
  )
}

type ToolsProps = Props & { jobs: Job[]; schedule: (ids: string[]) => void }
export function JobTools({ jobs, s, send, en, schedule }: ToolsProps) {
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const many = jobs.length > 1
  const op = (k: CenterOp, title: string, icon: React.ReactNode) => {
    const jobIds = jobs.filter((j) => canManage(j, k)).map((j) => j.id)
    return jobIds.length ? (
      <button
        role="menuitem"
        onClick={() =>
          k === 'schedule' ? schedule(jobIds) : send({ type: 'downloadCenter', operation: k, jobIds })
        }
      >
        {icon}
        <span>{title}</span>
        {many && <small>{jobIds.length}</small>}
      </button>
    ) : null
  }
  const media = jobs.filter((j) => canManage(j, 'addTo')).map((j) => j.id)
  const lists = s.lists.filter((l) => l.id !== 'local')
  return (
    <>
      {op('pause', tr('暂停下载', 'Pause download'), <Icon name={many ? 'pauseSelection' : 'taskPause'} />)}
      {op(
        'resume',
        tr('继续下载', 'Resume download'),
        <Icon name={many ? 'resumeSelection' : 'taskResume'} />
      )}
      {op('first', tr('移到队首', 'Move to front'), <ArrowUpToLine />)}
      {!many && op('up', tr('上移', 'Move up'), <ArrowUp />)}
      {!many && op('down', tr('下移', 'Move down'), <ArrowDown />)}
      {op('schedule', tr('定时开始…', 'Schedule…'), <CalendarClock />)}
      {op('unschedule', tr('立即排队', 'Queue now'), <CalendarOff />)}
      {many && op('offline', tr('播放所选', 'Play selected'), <Icon name="playSelection" />)}
      {op('append', tr('加入播放队列', 'Add to queue'), <Icon name="append" />)}
      {!!media.length && !!lists.length && (
        <Submenu icon="addToPlaylist" label={tr('添加到歌单', 'Add to playlist')}>
          {lists.map((l) => (
            <button
              key={l.id}
              role="menuitem"
              onClick={() =>
                send({ type: 'downloadCenter', operation: 'addTo', target: l.id, jobIds: media })
              }
            >
              <Icon name="playlistAdd" />
              {l.title}
            </button>
          ))}
        </Submenu>
      )}
      {op('upgrade', tr('升级音质并保留原件', 'Upgrade and keep original'), <CircleArrowUp />)}
      {op('redownload', tr('重新下载副本', 'Download a copy'), <Icon name="downloadCopy" />)}
      {jobs.some((j) => canManage(j, 'repairTags')) && (
        <Submenu label={tr('修复与补全', 'Repair files')} icon="repairFile">
          {op('repairTags', tr('重写音频标签…', 'Rewrite tags…'), <Icon name="repairTags" />)}
          {op('repairCover', tr('更新内嵌封面…', 'Update embedded cover…'), <Image />)}
          {op('saveCover', tr('另存独立封面', 'Save cover file'), <Icon name="saveArt" />)}
          {op('repairLyrics', tr('补全缺失歌词', 'Fetch missing lyrics'), <Captions />)}
        </Submenu>
      )}
      {op('verify', tr('校验文件', 'Verify file'), <Icon name="jobVerify" />)}
      {!many && op('details', tr('查看文件路径', 'View file paths'), <Icon name="jobPaths" />)}
    </>
  )
}

export function ScheduleBar({
  ids,
  en,
  send,
  close
}: Pick<Props, 'en' | 'send'> & { ids: string[]; close: (applied?: boolean) => void }) {
  const [day, setDay] = useState(() => localDay())
  const [clock, setClock] = useState('')
  const [picking, pick] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const date = isoDay(day)
  const at = Date.parse(date + 'T' + clock)
  const valid = at > Date.now()
  return (
    <>
      <form
        className="dl-schedule"
        onSubmit={(e) => {
          e.preventDefault()
          if (at > Date.now()) {
            send({ type: 'downloadCenter', operation: 'schedule', jobIds: ids, at })
            close(true)
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            close()
          }
        }}
      >
        <span>
          {en ? 'Start at' : '定时开始'} · {ids.length}
        </span>
        <button
          type="button"
          autoFocus
          ref={trigger}
          aria-haspopup="dialog"
          aria-expanded={picking}
          aria-label={(en ? 'Start date ' : '开始日期 ') + date}
          onClick={() => pick(true)}
        >
          <CalendarClock size={15} aria-hidden />
          {date}
        </button>
        <TimeField en={en} label={en ? 'Start time' : '开始时间'} value={clock} change={setClock} />
        <button type="submit" disabled={!valid}>
          <Check size={15} />
          {en ? 'Apply' : '确定'}
        </button>
        <button type="button" onClick={() => close()}>
          <Icon name="cancelEdit" size={15} />
          {en ? 'Cancel' : '取消'}
        </button>
      </form>
      {picking && (
        <DatePicker
          query={{ kind: 'day', day }}
          years={[]}
          en={en}
          trigger={trigger}
          apply={(q) => {
            if (q.kind === 'day') setDay(q.day)
            pick(false)
          }}
          close={() => pick(false)}
        />
      )}
    </>
  )
}

export function requestedQuality(job: Pick<Job, 'requested' | 'kind'>, en: boolean) {
  const level = job.requested
  if (!level) return ''
  if (job.kind === 'video') return typeof level === 'number' ? level + 'p' : ''
  return audioLevels.includes(level as AudioLevel) ? qualityName(level as AudioLevel, en) : ''
}

export function DownloadDetails(props: ToolsProps & { navigate: VisitCredit }) {
  const { jobs, en, s, send } = props,
    j = useJob(jobs[0])
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const t = s.tracks[j.trackId || j.id]
  const recording = downloadCredits(j, t)
  const duplicate = j.duplicateOf && s.jobs.find(v => v.id === j.duplicateOf)
  const restart =
    j.restartReason &&
    {
      noTag: tr('缺少可靠的文件版本信息', 'No reliable file version'),
      weakTag: tr('无法验证文件版本', 'No strong ETag'),
      encoded: tr('响应已压缩', 'Encoded response'),
      size: tr('文件总大小未知', 'Unknown size'),
      invalid: tr('文件版本或断点已变化', 'File or checkpoint changed'),
      range: tr('服务器未返回请求的区间', 'Server did not return the requested range'),
      save: tr('断点未能写入', 'Checkpoint write failed'),
      segments: tr('暂无可复用的完整分片', 'No reusable complete segments'),
      alternate: tr('使用了替代版本', 'Alternate rendition')
    }[j.restartReason]
  const op = (operation: CenterOp) => send({ type: 'downloadCenter', operation, jobIds: [j.id] })
  const fields: [string, React.ReactNode][] = [
    [tr('文件名称', 'File name'), j.fileName || j.previousName],
    [
      tr('歌手 / 专辑', 'Artist / album'),
      (recording.artist || (recording.album && !(recording.video && recording.album === 'MV'))) &&
        <TrackLinks track={recording} en={en} navigate={props.navigate} />
    ],
    [
      tr('下载来源', 'Source'),
      [
        ...new Set([j.originalSource || t?.source, ...(j.switched || []), j.actualSource].filter(Boolean))
      ].join(' → ')
    ],
    [
      tr('请求 / 实际音质', 'Requested / saved'),
      [
        j.previousQuality,
        requestedQuality(j, en),
        j.actualQuality
      ]
        .filter(Boolean)
        .join(' → ')
    ],
    [
      tr('媒体信息', 'Media'),
      [
        j.format?.toUpperCase(),
        j.codec,
        j.sampleRate && j.sampleRate / 1000 + ' kHz',
        j.bitDepth && j.bitDepth + ' bit',
        j.channels && j.channels + ' ch',
        j.bitrate && Math.round(j.bitrate / 1000) + ' kbps',
        j.duration && time(Math.round(j.duration))
      ]
        .filter(Boolean)
        .join(' · ')
    ],
    [
      tr('附属文件', 'Companions'),
      [...(j.lyricFiles || []), ...(j.coverFile ? [j.coverFile] : [])]
        .map((f) => f.suffix + ' (' + describeBytes(f.bytes) + ')')
        .join(' · ') || j.lyricFormat
    ],
    [tr('已验证续传', 'Restored data'), j.resumedBytes ? describeBytes(j.resumedBytes) : undefined],
    [
      tr('断点', 'Checkpoint'),
      j.phase === 'transfer' && j.state === '已暂停' && !j.checkpointBytes && j.bytes
        ? describeBytes(j.bytes) +
          ' · ' +
          tr(
            '原连接最多保留 30 秒，断开后从头下载',
            'Same connection for up to 30 s, restarts if disconnected'
          )
        : j.checkpointBytes
          ? describeBytes(j.checkpointBytes)
          : j.bytes && (j.state === '已暂停' || j.state === '中断' || j.state === '失败')
            ? [restart, tr('继续时从头下载', 'Resume restarts the file')].filter(Boolean).join(' · ')
            : j.state === '已完成' && restart && j.resumedBytes === 0
              ? [restart, tr('已从头下载', 'Restarted from the beginning')].join(' · ')
              : undefined
    ],
    [tr('加入时间', 'Added'), when(j.addedAt)],
    [tr('计划开始', 'Scheduled'), when(j.startAt)],
    [tr('完成时间', 'Finished'), when(j.finishedAt)],
    [
      tr('耗时 / 尝试次数', 'Elapsed / attempts'),
      [j.elapsed && time(Math.round(j.elapsed / 1000)), j.attempts && j.attempts + tr(' 次', ' tries')]
        .filter(Boolean)
        .join(' · ')
    ],
    [
      tr('文件校验', 'Verification'),
      [
        j.integrity &&
          (en
            ? j.integrity
            : { ok: '通过', missing: '文件缺失', changed: '文件已变化', unchecked: '未校验' }[j.integrity]),
        when(j.verifiedAt)
      ]
        .filter(Boolean)
        .join(' · ')
    ],
    ['SHA-256', j.digest],
    [
      tr('可能重复', 'Possible duplicate'),
      duplicate && downloadCredits(duplicate, s.tracks[duplicate.trackId || duplicate.id]).title
    ],
    [
      tr('提示', 'Notes'),
      [
        j.reason,
        j.tagWarning && tr('标签未写入', 'Tags pending'),
        j.embeddedLyrics === false && tr('歌词未嵌入', 'Lyrics not embedded'),
        j.embeddedLyrics && tr('已嵌入歌词', 'Lyrics embedded'),
        j.lyricWarning && tr('歌词待补全', 'Lyrics pending')
      ]
        .filter(Boolean)
        .join(' · ')
    ]
  ]
  return (
    <div className="dl-detail" id={'dl-detail-' + j.id}>
      <dl>
        {fields.map(([label, value]) =>
          value ? (
            <div key={label}>
              <dt>{label}</dt>
              <dd className="credit-line">{value}</dd>
            </div>
          ) : null
        )}
      </dl>
      <div className="dl-detail-actions">
        {canManage(j, 'details') && (
          <button className="btn" onClick={() => op('details')}>
            <Icon name="jobPaths" />
            {tr('查看文件路径', 'View file paths')}
          </button>
        )}
        {canManage(j, 'verify') && (
          <button
            className="btn dl-detail-shortcut"
            aria-label={tr('校验文件', 'Verify file')}
            data-tip={tr('校验文件', 'Verify file')}
            onClick={() => op('verify')}
          >
            <Icon name="jobVerify" />
            <span className="dl-action-label">{tr('校验文件', 'Verify file')}</span>
          </button>
        )}
        {canManage(j, 'upgrade') && (
          <button
            className="btn dl-detail-shortcut"
            aria-label={tr('升级音质并保留原件', 'Upgrade and keep original')}
            data-tip={tr('升级音质并保留原件', 'Upgrade and keep original')}
            onClick={() => op('upgrade')}
          >
            <CircleArrowUp />
            <span className="dl-action-label">{tr('升级音质并保留原件', 'Upgrade and keep original')}</span>
          </button>
        )}
        {needsFile(j) && !j.busy && (
          <button className="btn" onClick={() => send({ type: 'relinkDownload', id: j.id })}>
            <Link2 />
            {tr('关联下载文件…', 'Relink file…')}
          </button>
        )}
        {(acceptsJob(j, 'retry') || j.state === '已取消') &&
          !j.busy &&
          !j.matchOnly &&
          j.kind === 'music' &&
          canMatchDownload(t) && (
            <button
              className="btn"
              onClick={() => send({ type: 'downloadAlternative', id: j.trackId || j.id })}
            >
              <Icon name="downloadSource" />
              {tr('查找同版音源', 'Find another source')}
            </button>
          )}
        {acceptsJob(j, 'retry') && (
          <button
            className="btn"
            onClick={() => send({ type: 'manageJobs', action: 'retry', jobIds: [j.id] })}
          >
            <Icon name={j.matchOnly ? 'matchRecording' : 'downloadAgain'} />
            {j.matchOnly ? tr('重新查找其他来源', 'Retry other sources') : tr('重试下载', 'Retry download')}
          </button>
        )}
        {acceptsJob(j, 'cancel') && (
          <button
            className="btn"
            onClick={() => send({ type: 'manageJobs', action: 'cancel', jobIds: [j.id] })}
          >
            <Ban />
            {tr('取消下载', 'Cancel download')}
          </button>
        )}
        <MenuButton title={tr('管理此任务', 'Manage job')} content={<JobTools {...props} />}>
          {' '}
          <ListMusic size={16} />
          {tr('管理此任务', 'Manage job')}
        </MenuButton>
        {acceptsJob(j, 'remove') && (
          <button
            className="btn recycle dl-detail-shortcut"
            aria-label={tr('移除记录…', 'Remove record…')}
            data-tip={tr('移除记录…', 'Remove record…')}
            onClick={() => send({ type: 'manageJobs', action: 'remove', jobIds: [j.id] })}
          >
            <Icon name="downloadRemove" />
            <span className="dl-action-label">{tr('移除记录…', 'Remove record…')}</span>
          </button>
        )}
      </div>
    </div>
  )
}
