import { useEffect, useRef, useState } from 'react'
import {
  ListChecks,
  CalendarClock,
  FileDown,
  FileUp,
  FileWarning,
  CopyCheck,
  Rows2,
  Rows3,
  HardDrive,
  Gauge,
  Check
} from 'lucide-react'
import { canManage, jobProgress, type CenterOp } from '../../../../shared/downloadCenter'
import { useJobs } from './downloadProgress'
import { settingHelp } from '../settings/settingHelp'
import { describeBytes } from '../../../../shared/download'
import type { Job } from '../../../../shared/model'
import { Btn } from '../../ui/Btn'
import { Icon } from '../../ui/Controls'
import { TimeField } from '../../ui/Inputs'
import { DatePicker } from '../annual/DatePicker'
import { isoDay, localDay } from '../../../../core/listeningRange'
import { type Props } from './JobTools'
export { requestedQuality, DownloadDetails } from './DownloadDetails'
export { JobTools } from './JobTools'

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
          hint={settingHelp('downloadCompact', en)}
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
