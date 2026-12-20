import { useBrowsePosition, listRows } from '../../ui/useBrowsePosition'
import { isRowContent } from '../../ui/rowActions'
import { viewId } from '../../../../core/browseMemory'
import { choice, recall, useRecord, useText } from '../../ui/browseMemory'
import { BusyIcon } from '../../ui/BusyIcon'
import { ActionSwitch, Reveal } from '../../ui/Disclosure'
import { ListFilter as ActionListFilter } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowDownToLine,
  ArrowDown,
  ArrowUp,
  Ban,
  Check,
  CheckCircle2,
  CircleAlert,
  Clock3,
  FileMusic,
  FolderOpen,
  FolderSearch,
  Link2,
  Unlink2,
  Minus,
  MoreHorizontal,
  ListChecks,
  SquareCheck,
  SquareMinus,
  Play,
  Search,
  Video,
  FileText,
  X,
  SkipForward
} from 'lucide-react'
import { acceptsJob, canMatchDownload, describeBytes, type JobAction } from '../../../../shared/download'
import type { Job } from '../../../../shared/model'
import { settingHelp } from '../settings/settingHelp'
import { QualityBadge, SourceBadge } from '../tracks/TrackBadges'
import { Btn, type Shared } from '../../App'
import { Icon } from '../../ui/Controls'
import { MenuButton, PopupMenu } from '../../ui/Popups'
import './downloads.css'
type Props = Pick<Shared, 's' | 'en' | 'send'>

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
        <Icon name="downloadAgain" />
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
        <Icon name="listRemove" />
        {en ? 'Clear records' : '清理记录'}
      </button>
    </>
  )
  return (
    <>
      <button className="pill dl-folder" onClick={() => send({ type: 'downloadFolder' })}>
        <FolderOpen />
        {en ? 'Folder' : '下载目录'}
      </button>
      <MenuButton title={en ? 'More download actions' : '更多下载操作'} content={menu}>
        <MoreHorizontal />
      </MenuButton>
    </>
  )
}

const states: Record<string, string> = {
  等待中: 'Queued',
  下载中: 'Downloading',
  已完成: 'Complete',
  中断: 'Interrupted',
  失败: 'Failed',
  已跳过: 'Skipped'
}
const statusIcons = {
  all: ListChecks,
  active: ArrowDownToLine,
  done: CheckCircle2,
  retry: CircleAlert,
  skipped: SkipForward
}
const groups = ['all', 'active', 'done', 'retry', 'skipped'] as const
type Group = (typeof groups)[number]
function group(j: Job) {
  return acceptsJob(j, 'cancel')
    ? 'active'
    : acceptsJob(j, 'retry')
      ? 'retry'
      : j.state === '已完成'
        ? 'done'
        : 'skipped'
}
type Order = 'title' | 'size' | 'status'
const sizeOf = (j: Job) => j.total || j.bytes
const fileOf = (j: Job) => j.fileName || j.previousName || j.title
const limit = 10000

function Mark({
  title,
  checked,
  mixed = false,
  disabled,
  toggle
}: {
  title: string
  checked: boolean
  mixed?: boolean
  disabled: boolean
  toggle: (next: boolean, shift: boolean) => void
}) {
  return (
    <label className="dl-check" data-tip={title}>
      <input
        type="checkbox"
        data-multi=""
        aria-label={title}
        checked={checked}
        disabled={disabled}
        ref={(el) => {
          if (el) el.indeterminate = mixed
        }}
        onChange={(e) => toggle(e.target.checked, (e.nativeEvent as MouseEvent).shiftKey)}
      />
      {mixed ? <Minus /> : <Check />}
    </label>
  )
}

type JobAnchor = { id: string; scrollTop: number; at: HTMLElement | { x: number; y: number } }

function JobMenu({
  s,
  en,
  send,
  menu,
  jobs,
  checked,
  toggle,
  close
}: Props & {
  menu: JobAnchor
  jobs: Job[]
  checked: boolean
  toggle?: () => void
  close: () => void
}) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const j = jobs[0]
  const many = jobs.length > 1
  const track = s.tracks[j.trackId || j.id]
  const done = j.state === '已完成'
  const active = acceptsJob(j, 'cancel')
  const linked = done && !!j.fileName
  const media = j.kind === 'video' ? Video : j.kind === 'lyrics' ? FileText : FileMusic
  const Graphic = many ? ListChecks : media
  const heading = many ? cn('已选 ' + jobs.length + ' 项', jobs.length + ' selected') : fileOf(j)
  const status = done && !linked ? cn('未关联', 'Unlinked') : en ? states[j.state] : j.state
  const total = jobs.reduce((bytes, job) => bytes + sizeOf(job), 0)
  const summary = many
    ? [cn('批量操作', 'Batch actions'), total && describeBytes(total)]
    : [status, j.actualQuality || j.format?.toUpperCase(), total && describeBytes(total)]
  const action = (id: JobAction, text: string, icon: React.ReactNode) => {
    const valid = jobs.filter((job) => acceptsJob(job, id))
    if (!valid.length) return null
    return (
      <button
        role="menuitem"
        className={id === 'remove' ? 'recycle dl-delete' : undefined}
        data-tip={id === 'remove' ? settingHelp('removeJob', en) : undefined}
        onClick={() => send({ type: 'manageJobs', action: id, jobIds: valid.map((job) => job.id) })}
      >
        {icon}
        <span>{text}</span>
        {many && <b className="dl-menu-count">{valid.length}</b>}
      </button>
    )
  }
  const ready = !many && linked && j.kind !== 'lyrics'
  const retry = jobs.some((item) => acceptsJob(item, 'retry'))
  const cancel = jobs.some((item) => acceptsJob(item, 'cancel'))
  const remove = jobs.some((item) => acceptsJob(item, 'remove'))
  const progress = active && j.total > 0 ? Math.min(100, (j.bytes * 100) / j.total) : 0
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
      </div>
      <hr />
      {ready && (
        <button role="menuitem" onClick={() => send({ type: 'playDownload', id: j.id })}>
          <Play />
          {cn('播放下载文件', 'Play downloaded file')}
        </button>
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
      {!many && retry && !j.matchOnly && j.kind === 'music' && canMatchDownload(track) && (
        <button
          role="menuitem"
          onClick={() => send({ type: 'downloadAlternative', id: j.trackId || j.id })}
        >
          <Icon name="downloadSource" />
          {cn('换源下载', 'Download from another source')}
        </button>
      )}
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
          <Icon name="listRemove" />
        )}
    </PopupMenu>
  )
}

function DownloadRow({
  s,
  en,
  send,
  j,
  checked,
  toggle,
  menuOpen,
  openMenu,
  disabled
}: Props & {
  menuOpen: boolean
  openMenu: (at: JobAnchor['at']) => void
  j: Job
  checked: boolean
  toggle: (on: boolean, shift: boolean) => void
  disabled: boolean
}) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const track = s.tracks[j.trackId || j.id]
  const source = j.actualSource || track?.source
  const done = j.state === '已完成'
  const playable = done && j.fileName && j.kind !== 'lyrics'
  const active = acceptsJob(j, 'cancel')
  const retry = acceptsJob(j, 'retry')
  const name = fileOf(j)
  const kind = j.kind === 'video' ? 'MV' : j.kind === 'lyrics' ? cn('歌词', 'Lyrics') : cn('音频', 'Audio')
  const Media = j.kind === 'video' ? Video : j.kind === 'lyrics' ? FileText : FileMusic
  const play = () => send({ type: 'playDownload', id: j.id })
  const pct = j.total ? Math.min(100, Math.floor((j.bytes * 100) / j.total)) : undefined
  const remain = j.speed && j.total > j.bytes ? Math.ceil((j.total - j.bytes) / j.speed) : 0
  const status =
    done && !j.fileName ? cn('未关联', 'Unlinked') : (en ? states[j.state] : j.state) || j.state
  const Status = done
    ? j.fileName
      ? CheckCircle2
      : Unlink2
    : retry
      ? CircleAlert
      : j.state === '等待中'
        ? Clock3
        : active
          ? ArrowDownToLine
          : SkipForward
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
      tabIndex={-1}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        e.currentTarget.focus({ preventScroll: true })
        openMenu({ x: e.clientX, y: e.clientY })
      }}
      onKeyDown={(e) => {
        if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return
        e.preventDefault()
        e.stopPropagation()
        const b = (e.target as HTMLElement).getBoundingClientRect()
        openMenu({ x: b.left + 6, y: b.bottom })
      }}
      onDoubleClick={(e) => {
        if (playable && isRowContent(e)) play()
      }}
    >
      <Mark
        title={cn('选择', 'Select') + ' ' + j.title + ' ' + kind}
        checked={checked}
        disabled={disabled}
        toggle={toggle}
      />
      <div className="dl-track">
        {playable ? (
          <Btn
            cls="dl-art"
            title={cn('播放下载文件', 'Play downloaded file')}
            click={(e) => {
              if (e.detail < 2) play()
            }}
          >
            <Play fill="currentColor" />
          </Btn>
        ) : (
          <span className="dl-art">
            <Media />
          </span>
        )}
        <div className="job-name">
          <strong data-tip={name}>{name}</strong>
          <div className="dl-meta">
            {source && <SourceBadge en={en} source={source} />}
            {j.actualQuality && j.kind !== 'lyrics' && j.kind !== 'video' && (
              <QualityBadge download en={en} track={track || { source }} quality={j.actualQuality} />
            )}
            <span data-tip={notice || j.reason || detail}>
              {notice && <b>{cn('低于播放音质', 'Below playback quality')} · </b>}
              {j.reason || detail || kind}
            </span>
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
          {active ? <BusyIcon inline={false} /> : <Status />}
          <span>{status}</span>
          {active && pct !== undefined && <b>{pct}%</b>}
        </div>
        {active && (
          <progress
            aria-label={j.title}
            value={j.total || j.state === '等待中' ? j.bytes : undefined}
            max={j.total || 1}
          />
        )}
        {active && !!j.speed && (
          <small>
            {describeBytes(j.speed)}/s
            {remain > 0 ? ' · ' + Math.floor(remain / 60) + ':' + String(remain % 60).padStart(2, '0') : ''}
          </small>
        )}
      </div>
      <div className="dl-controls">
        {active ? (
          <Btn title={cn('取消下载', 'Cancel download')} click={() => send({ type: 'cancel', id: j.id })}>
            <Ban />
          </Btn>
        ) : (
          <>
            {retry && !j.matchOnly && j.kind === 'music' && canMatchDownload(track) && (
              <Btn
                title={cn('换源下载', 'Download from another source')}
                hint={cn(
                  '在其他来源查找可下载的同版录音',
                  'Find a downloadable copy of the same recording'
                )}
                cls="dl-match"
                click={() => send({ type: 'downloadAlternative', id: j.trackId || j.id })}
              >
                <Icon name="downloadSource" />
              </Btn>
            )}
            {retry && (
              <Btn
                title={j.matchOnly ? cn('重新查找其他来源', 'Retry other sources') : cn('重新下载', 'Retry download')}
                cls="dl-retry"
                click={() => send({ type: 'retry', id: j.id })}
              >
                <Icon name={j.matchOnly ? 'matchRecording' : 'downloadAgain'} />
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
            {done && (
              <Btn
                title={cn('关联下载文件', 'Relink file')}
                hint={settingHelp('relinkDownload', en)}
                click={() => send({ type: 'relinkDownload', id: j.id })}
              >
                <Link2 />
              </Btn>
            )}
          </>
        )}
        <button
          type="button"
          className="btn dl-more"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={cn('任务操作', 'Job actions') + ' · ' + j.title}
          data-tip={cn('更多操作', 'More actions')}
          onClick={(e) => openMenu(e.currentTarget)}
        >
          <MoreHorizontal />
        </button>
      </div>
    </div>
  )
}

export function DownloadList({ s, en, send }: Props) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const [menu, showMenu] = useState<JobAnchor | null>(null)
  const [scope, filter] = useState<Group>(() => choice('tab', 'downloads.group', groups, 'all'))
  useRecord('tab', 'downloads.group', scope)
  const [query, search] = useText('downloads.query')
  const [selection, select] = useState(new Set<string>())
  const readOrder = (group: Group) => {
    const [field, dir] = (recall('sort', 'downloads.' + group) || '').split('/')
    const key = (['title', 'size', 'status'] as Order[]).find((k) => k === field)
    return key ? { key, desc: dir === 'desc' } : undefined
  }
  const [order, sort] = useState(() => readOrder(scope))
  useRecord('sort', 'downloads.' + scope, order ? order.key + (order.desc ? '/desc' : '/asc') : '')
  const anchor = useRef('')
  const scroll = useRef<HTMLDivElement>(null)
  const terms = en
    ? ['All', 'Active', 'Complete', 'Unfinished', 'Skipped']
    : ['全部', '进行中', '已完成', '失败和中断', '已跳过']
  const { jobs, counts } = useMemo(() => {
    const q = query.trim().toLowerCase()
    const counts = { all: 0, active: 0, done: 0, retry: 0, skipped: 0 }
    const jobs = s.jobs.filter((j) => {
      if (
        q &&
        ![
          j.title,
          j.fileName,
          j.previousName,
          j.format,
          j.actualSource,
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
          (order.key === 'size'
            ? sizeOf(a) - sizeOf(b)
            : order.key === 'status'
              ? groups.indexOf(group(a)) - groups.indexOf(group(b))
              : fileOf(a).localeCompare(fileOf(b), en ? 'en' : 'zh-CN', { numeric: true }))
      )
    return { jobs, counts }
  }, [query, scope, order, s.jobs, s.tracks, en])
  const rows = useVirtualizer({
    count: jobs.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => 76,
    overscan: 6,
    getItemKey: (i) => jobs[i].id
  })
  useBrowsePosition(scroll, jobs.length ? 'downloads.' + scope + '.' + viewId(query) : '',
    listRows(jobs.length, (i) => jobs[i].id, 76))
  const selected = jobs.filter((j) => selection.has(j.id))
  const target = menu ? jobs.find((j) => j.id === menu.id) : undefined
  const inSelection = !!target && selection.has(target.id)
  const all = jobs.length > 0 && selected.length === jobs.length
  const clearSelection = () => {
    if (document.activeElement?.closest('.dl-batch')) {
      scroll.current?.querySelector<HTMLInputElement>('.dl-labels input')?.focus({ preventScroll: true })
    }
    showMenu(null)
    select(new Set())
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
  const actions = [
    ['retry', cn('重试选中', 'Retry selected'), <Icon name="downloadAgain" />],
    ['cancel', cn('取消选中下载', 'Cancel selected'), <Ban />],
    ['remove', cn('移除选中记录', 'Remove selected'), <Icon name="listRemove" />]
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
      onKeyDown={(e) => {
        if (e.key === 'Escape' && selected.length) {
          e.preventDefault()
          e.stopPropagation()
          clearSelection()
        }
        if (
          (e.ctrlKey || e.metaKey) &&
          e.key.toLowerCase() === 'a' &&
          !(e.target as Element).closest('.dl-search')
        ) {
          e.preventDefault()
          e.stopPropagation()
          chooseAll()
        }
      }}
    >
      <div className="download-tools">
        <div role="group" className="dl-tabs" aria-label={cn('筛选下载', 'Filter downloads')}>
          {groups.map((key, i) => {
            const Glyph = statusIcons[key]
            return (
              <button key={key} aria-pressed={scope === key} onClick={() => change(key)}>
                <Glyph size={15} aria-hidden="true" />
                {terms[i]}
                <small>{counts[key]}</small>
              </button>
            )
          })}
        </div>
        <div className="filter dl-search">
          <Search />
          <input
            aria-label={cn('搜索下载', 'Search downloads')}
            placeholder={cn('搜索下载', 'Search downloads')}
            value={query}
            onChange={(e) => {
              search(e.target.value)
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
          <Reveal mode="inline">
            {query && (
              <button
                aria-label={cn('清空搜索', 'Clear search')}
                onClick={() => {
                  search('')
                  reset()
                }}
              >
                <X />
              </button>
            )}
          </Reveal>
        </div>
      </div>
      {menu && target && (
        <JobMenu
          s={s}
          en={en}
          send={send}
          menu={menu}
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
      <div
        className="jobs"
        ref={scroll}
        onScroll={(e) => {
          // A row may have scrolled into view immediately before the right click.
          if (menu && menu.scrollTop !== e.currentTarget.scrollTop) showMenu(null)
        }}
      >
        <div className="dl-grid dl-labels" data-batch={!!selected.length}>
          <Mark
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
                  const valid = selected.filter((j) => acceptsJob(j, action))
                  return (
                    <Reveal key={action} mode="inline">
                      {!!valid.length && (
                        <button
                          aria-label={title}
                          data-tip={title}
                          onClick={() =>
                            send({ type: 'manageJobs', action, jobIds: valid.map((j) => j.id) })
                          }
                        >
                          {glyph}
                          <span>{title}</span>
                        </button>
                      )}
                    </Reveal>
                  )
                })}
                <button aria-label={cn('取消选择', 'Clear selection')} onClick={clearSelection}>
                  <Icon name="clearSelection" size={16} />
                </button>
              </div>
            ) : (
              <>
                {heading('title', cn('文件名称', 'File name'))}
                {heading('size', cn('文件大小', 'Size'))}
                {heading('status', cn('状态', 'Status'))}
                <span>{cn('操作', 'Actions')}</span>
              </>
            )}
          </ActionSwitch>
        </div>
        {jobs.length ? (
          <div role="list" style={{ height: rows.getTotalSize(), position: 'relative' }}>
            {rows.getVirtualItems().map((item) => {
              const j = jobs[item.index]
              return (
                <div
                  className="dl-slot"
                  key={item.key}
                  style={{ transform: 'translateY(' + item.start + 'px)' }}
                >
                  <DownloadRow
                    s={s}
                    en={en}
                    send={send}
                    j={j}
                    menuOpen={menu?.id === j.id}
                    openMenu={(at) =>
                      showMenu(
                        menu?.at === at ? null : { id: j.id, at, scrollTop: scroll.current?.scrollTop ?? 0 }
                      )
                    }
                    checked={selection.has(j.id)}
                    disabled={!selection.has(j.id) && selected.length >= limit}
                    toggle={(next, shift) => toggle(item.index, next, shift)}
                  />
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
      </div>
    </section>
  )
}
