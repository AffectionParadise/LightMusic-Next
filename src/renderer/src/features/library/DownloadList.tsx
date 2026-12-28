import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowDown, ArrowDownToLine, ArrowUp, Ban, Check, ChevronDown, ChevronRight, CircleAlert, CircleCheck,
  ListChecks, ListFilter as ActionListFilter, ListFilterPlus, Search, SkipForward
} from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { viewId } from '../../../../core/browseMemory'
import { canManage, jobGroup } from '../../../../shared/downloadCenter'
import { blockedShortcut, editingShortcut } from '../../../../shared/keys'
import type { VisitCredit } from '../../../../shared/trackCredits'
import type { Shared } from '../../lib/appContract'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import { choice, recall, useRecord, useText } from '../../ui/browseMemory'
import { Icon } from '../../ui/Controls'
import { ActionSwitch, Reveal } from '../../ui/Disclosure'
import { FieldClear, FilterInput } from '../../ui/Inputs'
import { ListCheckbox } from '../../ui/ListCheckbox'
import { listDelete, listPrimary, rowDestination } from '../../ui/listKeys'
import { ListViewport } from '../../ui/ListViewport'
import { PageTabs } from '../../ui/PageTabs'
import { Choice, MenuButton } from '../../ui/Popups'
import { useBrowsePosition, listRows, useListViewport } from '../../ui/useBrowsePosition'
import { useItemMenu } from '../../ui/useItemMenu'
import { JobMenu, type JobAnchor } from './DownloadActions'
import { jobAction } from './downloadJob'
import {
  downloadBatches, downloadOrder, downloadResults, groups, selectDownloadRange,
  selectionLimit as limit, type Group, type Order, type SelectionMode
} from './downloadListModel'
import { useJobs } from './downloadProgress'
import { DownloadRow } from './DownloadRow'
import { DownloadDetails, DownloadSummary, JobTools, ScheduleBar } from './DownloadTools'
import './downloads.css'

export { DownloadActions } from './DownloadActions'

type Props = Pick<Shared, 's' | 'en' | 'send' | 'open'>
const statusIcons = {
  all: ListChecks,
  active: ArrowDownToLine,
  done: CircleCheck,
  retry: CircleAlert,
  skipped: SkipForward
}
const readOrder = (group: Group) => downloadOrder(recall('sort', 'downloads.' + group))

export function DownloadList({ open, s, en, send, searchInput, navigate }: Props & {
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
  const [order, sort] = useState(() => readOrder(scope))
  useRecord('sort', 'downloads.' + scope, order ? order.key + (order.desc ? '/desc' : '/asc') : '')
  const [multi, setMulti] = useState(false)
  const [details, expand] = useState<{ id: string; keyboard: boolean }>()
  const opened = details?.id
  const [folded, fold] = useState(new Set<string>())
  const [scheduled, schedule] = useState<string[]>([])
  // 手柄排序限于列表内部，避免原生拖动被窗口管理器取消或虚拟化时丢失原行。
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
  const { jobs, counts } = useMemo(
    () => downloadResults(sortable, s.tracks, query, scope, order, en),
    [sortable, s.tracks, query, scope, order, en]
  )
  const sections = scope === 'all' && !order
  const view = useMemo(() => downloadBatches(jobs, folded, sections), [jobs, folded, sections])
  const { batches, visible, keyOf, collapsed } = view
  const rows = useVirtualizer({
    count: visible.length,
    // 吸顶标签在文档流中位于虚拟行之前，测量高行后处理键盘跳转须计入标签偏移。
    paddingStart: top,
    scrollPaddingStart: top,
    scrollPaddingEnd: bottom,
    getScrollElement: () => scroll.current,
    estimateSize: () => (compact ? 56 : 76),
    overscan: 6,
    getItemKey: (i) => visible[i].id + (compact ? '-compact' : '')
  })
  // 可见范围只偏移一次，详情卡片变高时各行仍在常规布局流内。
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
  const selected = useMemo(() => jobs.filter((j) => selection.has(j.id)), [jobs, selection])
  const removeSelected = useMemo(() => jobAction(selected, 'remove', send), [selected, send])
  const target = menu ? visible.find((j) => j.id === menu.id && !collapsed(j)) : undefined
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
  const pick = (index: number, shift: boolean, mode: SelectionMode) => {
    const next = selectDownloadRange(view, index, shift ? anchor.current : '', selected, mode)
    if (!next) return
    anchor.current = next.anchor
    select(next.ids)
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
          pick(to, true, 'replace')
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
                ? () => pick(visible.indexOf(target), false, 'check')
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
          // 右击前该行可能刚滚入视口。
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
              const batch = keyOf(j)
              const section =
                sections && (!item.index || jobGroup(visible[item.index - 1]) !== jobGroup(j))
              const { members = [], completed = 0 } = batches.get(batch) ?? {}
              const isFolded = collapsed(j)
              function toggleGroup() {
                const next = new Set(folded)
                if (isFolded) next.delete(batch)
                else next.add(batch)
                fold(next)
              }
              function selectGroup(header: HTMLElement) {
                if (members.length > limit) return
                anchor.current = isFolded ? '' : j.id
                select(new Set(members.map((x) => x.id)))
                // 折叠分组的键盘目标保留在标题。
                header.closest('.dl-slot')?.querySelector<HTMLElement>('.job')?.focus({ preventScroll: true })
              }
              const movable = !order && canManage(j, 'move') && !isFolded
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
                    <div className="dl-section" data-state={jobGroup(j)}>
                      {terms[groups.indexOf(jobGroup(j))]} <small>{counts[jobGroup(j)]}</small>
                    </div>
                  )}
                  {members.length > 1 && members[0] === j && (
                    <div className="dl-group" {...groupMenu.bind(batch)}>
                      {groupMenu.render(batch, j.batchName || cn('批量下载', 'Batch'), (header) => (
                        <>
                          <button role="menuitem" onClick={toggleGroup}>
                            {isFolded ? <ChevronRight /> : <ChevronDown />}
                            <span>{isFolded ? cn('展开分组', 'Expand group') : cn('收起分组', 'Collapse group')}</span>
                          </button>
                          <Choice icon="selectGroup" disabled={members.length > limit} click={() => selectGroup(header)}>
                            {cn('选择整组', 'Select group')}
                          </Choice>
                        </>
                      ))}
                      <button aria-expanded={!isFolded} onClick={toggleGroup}>
                        <ChevronRight aria-hidden />
                        <b>{j.batchName || cn('批量下载', 'Batch')}</b>
                        <span>
                          {completed} / {members.length}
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
                  {!isFolded && (
                    <DownloadRow
                      navigate={navigate}
                      expanded={opened === j.id}
                      expand={(keyboard) => expand(opened === j.id ? undefined : { id: j.id, keyboard })}
                      s={s}
                      en={en}
                      send={send}
                      j={j}
                      movable={movable}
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
                      toggle={(next, shift) => pick(item.index, shift, next ? 'check' : 'uncheck')}
                      pick={(shift, additive) => pick(item.index, shift, additive ? 'toggle' : 'replace')}
                    />
                  )}
                  <Reveal
                    mode="details"
                    className="dl-detail-reveal"
                    keepTriggerVisible={opened === j.id && details?.keyboard}
                  >
                    {!isFolded && opened === j.id && (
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
