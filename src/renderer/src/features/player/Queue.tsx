import { QueueSurface } from './QueueSurface'
import { ListViewport } from '../../ui/ListViewport'
import { captureRowClick, isRowContent, isRowDoubleClick } from '../../ui/rowActions'
import { iconHint } from '../../ui/Tooltip'
import { useState } from 'react'
import { ChevronDown, Filter } from 'lucide-react'
import type { VisitCredit } from '../../../../shared/trackCredits'
import { TrackLinks } from '../tracks/TrackLinks'
import { active, type Track } from '../../../../shared/model'
import { Btn } from '../../ui/Btn'
import type { Shared } from '../../lib/appContract'
import { Icon } from '../../ui/Controls'
import { ClearField } from '../../ui/Inputs'
import { PageTabs } from '../../ui/PageTabs'
import { ActionSwitch, Reveal } from '../../ui/Disclosure'
import { TrackCells, trackHeight } from '../tracks/TrackRow'
import { QueueNow } from './QueueNow'
import './queue.css'
import type { Tab } from './useQueueResults'
import { queueHasOther } from './queueSelection'
import { useQueueNavigation, type QueueNavigationOptions, type Expansion } from './useQueueNavigation'
import { QueueMenu, queueModeLabels } from './QueueMenu'
import { modes as modeIcon } from '../commands/playerCommands'
import { QueueSearch } from './QueueSearch'

export type { QueueContext } from './useQueueNavigation'
type Props = Pick<Shared, 's' | 'en' | 'send' | 'open'> & { details: VisitCredit }
export function Queue(props: Props & { expand: Expansion }) {
  return (
    <QueueSurface en={props.en} video={!!active(props.s)?.video} close={() => props.open('')}>
      <QueueBoard {...props} />
    </QueueSurface>
  )
}

type BoardProps = Props & QueueNavigationOptions & {
  comments?: (t: Track) => void
}

function highlight(text: string, value: string) {
  const part = value
    .trim()
    .split(/\s+/)
    .find((w) => w && !/^[@#]/.test(w) && text.toLocaleLowerCase().includes(w.toLocaleLowerCase()))
  if (!part) return text
  const i = text.toLocaleLowerCase().indexOf(part.toLocaleLowerCase())
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + part.length)}</mark>
      {text.slice(i + part.length)}
    </>
  )
}

export function QueueBoard(props: BoardProps) {
  const { s, en, send, open, expand, comments, details } = props
  const full = !expand
  const cn = (a: string, b: string) => (en ? b : a)
  const { current, prefs, queueView: view } = s
  const mode = prefs.mode,
    video = !!active(s)?.video,
    single = mode === 100 || mode === 101
  const now = active(s),
    modeGlyph = modeIcon[mode - 100] ?? 'endAfterTrack'
  const size = trackHeight(prefs.compact)
  const [name, text] = useState('')
  const {
    root, list, search, tab, setTab, review, query, input, filter, only, cursor,
    menu, popup, show, rowMenu, naming, namePanel, closeNaming, results, v, groupHeight,
    edit, run, pick, invert, clear, locateCurrent, go, focusSearch, handoff, keyDown, reorder
  } = useQueueNavigation(props, size, video)
  const {
    all, byKey, hasPlays, pins, tails, bad, liked, base, matches, hits, keys, groupAt, picked,
    allPicked, selected, index, hit, isSearching, randomOpen, stop, loop, heard, strategy,
    next, nextKey, time, other
  } = results
  const canEditSelected = queueHasOther(selected, current)
  const tabIcons = { plan: 'queuePlan', all: 'queueEntries', played: 'queuePlayed' } as const
  const tabs: [Tab, string][] = [
    ['plan', cn('接下来', 'Up next')],
    ['all', cn('全部', 'All')],
    ['played', cn('已播', 'Played')]
  ]
  const title = cn('播放队列', 'Play queue')
  const editMenu = cn('整理队列', 'Manage queue')
  const renderRows = v.getVirtualItems()
  return (
    <div className={'queue-board' + (full ? ' queue-full' : '')} ref={root} onKeyDown={keyDown}>
      <div className="row queue-heading">
        <h2>{title}</h2>
        <span className="muted">{all.length}</span>
        <span className="grow" />
        {!video && (
          <button
            className="qb-mode"
            aria-haspopup="menu"
            onClick={(e) => show(e, 'mode')}
            data-tip={cn('切换播放模式', 'Playback mode')}
          >
            <Icon name={modeGlyph} />
            <span>{queueModeLabels(en)[mode - 100]}</span>
            <ChevronDown />
          </button>
        )}
        <button
          className="btn qb-manage"
          data-tip={editMenu}
          aria-label={editMenu}
          aria-haspopup="menu"
          onClick={(e) => show(e, 'edit')}
        >
          <Icon name="manageQueue" />
        </button>
        {expand && (
          <>
            <Btn title={cn('打开完整队列', 'Open full queue')} click={handoff}>
              <Icon name="expandQueue" />
            </Btn>
            <Btn title={cn('关闭队列', 'Close queue')} click={() => open('')}>
              <Icon name="close" />
            </Btn>
          </>
        )}
      </div>
      {now && (
        <QueueNow track={now} en={en} playing={s.playing} failed={!!s.error} strategy={strategy}
          credit={<>
            <TrackLinks track={now} en={en} compact navigate={details} />
            {next && tab !== 'plan' && (
              <span>{now.artist || now.album ? ' · ' : ''}{cn('下一首 ', 'Next ')}{next.title}</span>
            )}
          </>}>
          {single && !stop && !loop && !video && (
            <button className="pill qb-once" onClick={() => edit('once')} aria-pressed={!!view?.once}>
              <Icon name={view?.once ? 'cancelOnce' : 'queueOnce'} size={15} />
              {view?.once ? cn('取消接播', 'Cancel') : cn('接播一次', 'Once')}
            </button>
          )}
          {s.error ? (
            <button className="pill" onClick={() => send({ type: 'toggle' })}>
              <Icon name="retryPlay" />
              {cn('重试', 'Retry')}
            </button>
          ) : (
            <button
              className="qb-skip"
              data-tip={cn('下一首', 'Next') + (next ? ' · ' + next.title : '')}
              aria-label={cn('下一首', 'Next track')}
              onClick={() => send({ type: 'next' })}
            >
              <Icon name="next" />
              <span>{cn('下一首', 'Next')}</span>
            </button>
          )}
          <button
            className="btn"
            {...iconHint(cn('定位当前曲目', 'Locate current track'))}
            onClick={locateCurrent}
          >
            <Icon name="locatePlaying" />
          </button>
        </QueueNow>
      )}
      <ActionSwitch selected={naming} className="queue-top">
        {naming ? (
          <form
            className="qb-name row"
            onSubmit={(e) => {
              e.preventDefault()
              if (name.trim()) {
                edit('save', [], { name: name.trim() })
                closeNaming()
                text('')
              }
            }}
          >
            <ClearField
              autoFocus
              value={name}
              change={text}
              maxLength={48}
              placeholder={cn('本地队列快照名称', 'Snapshot name')}
              aria-label={cn('快照名称', 'Snapshot name')}
              clearLabel={cn('清空快照名称', 'Clear snapshot name')}
            />
            <button className="pill" type="submit" disabled={!name.trim()}>
              <Icon name="saveSnapshot" size={15} />
              {cn('保存', 'Save')}
            </button>
            <button
              className="btn"
              type="button"
              onClick={closeNaming}
              aria-label={cn('取消', 'Cancel')}
            >
              <Icon name="cancelEdit" />
            </button>
          </form>
        ) : (
          <div className="row queue-bar">
            <PageTabs
              className="qb-tabs"
              en={en}
              label={cn('队列视图', 'Queue views')}
              items={tabs.map(([id, label]) => ({ id, label, icon: tabIcons[id] }))}
              current={tab}
              onChange={(id) => {
                setTab(id)
                list.current?.scrollTo(0, 0)
              }}
            />
            <QueueSearch en={en} search={search} query={query} input={input} go={go}
              searching={isSearching} count={matches.length} hit={hit} tab={tab}
              showAll={() => { setTab('all'); focusSearch() }} />
            <button
              className="btn qb-matches"
              {...iconHint(cn('仅看匹配', 'Matches only'))}
              disabled={!isSearching}
              aria-pressed={isSearching && filter}
              onClick={() => only(!filter)}
            >
              <Filter />
            </button>
          </div>
        )}
      </ActionSwitch>
      <Reveal>
        {review && (
          <button className="qb-note" onClick={() => setTab('all')}>
            {review === 'versions'
              ? cn('疑似重复 · 仅预览', 'Similar versions · preview')
              : review === 'source'
                ? cn('按音源分组', 'By source')
                : cn('失效与缺失', 'Failed or missing')}
            {' · ' + base.length + '　'}
            {cn('退出预览', 'Exit preview')} <Icon name="close" size={14} />
          </button>
        )}
      </Reveal>
      <ListViewport en={en}
        className="queue-list scroll"
        role="grid"
        aria-label={title}
        aria-rowcount={keys.length}
        aria-multiselectable="true"
        tabIndex={0}
        ref={list}
        aria-activedescendant={
          renderRows.some((i) => i.index === index) ? (full ? 'q-page-' : 'q-pop-') + index : undefined
        }
      >
        {!keys.length ? (
          <div className="queue-empty">
            <Icon name="queue" />
            {review && !base.length
              ? cn('没有符合条件的曲目', 'Nothing to review')
              : isSearching && filter
                ? cn('无匹配项', 'No matches')
                : !all.length
                  ? cn('播放队列为空', 'Queue is empty')
                  : tab === 'played'
                    ? cn('还没有已播曲目', 'No previously played tracks')
                    : strategy}
            {all.length > 0 && tab !== 'all' && (
              <button
                className="pill"
                onClick={() => {
                  input('')
                  setTab('all')
                }}
              >
                <Icon name="showQueue" size={15} />
                {cn('查看全部', 'Show all')}
              </button>
            )}
            {!full && !all.length && (
              <button className="pill" onClick={() => open('')}>
                <Icon name="returnLibrary" size={15} />
                {cn('返回选歌', 'Browse music')}
              </button>
            )}
          </div>
        ) : (
          <div style={{ height: v.getTotalSize(), position: 'relative' }}>
            {renderRows.map(({ index: i, start }, slot) => {
              const heading = groupAt.get(i)
              const key = keys[i],
                row = byKey.get(key, all.length - keys.length + i),
                track = row?.track
              if (!track) return null
              const on = key === current,
                p = allPicked || picked.has(key),
                pin = pins.has(key)
              const status =
                (s.error && on) || track.missing || bad.has(key)
                  ? cn('失败', 'Failed')
                  : on
                    ? cn('当前', 'Current')
                    : key === nextKey
                      ? cn('下一首', 'Next')
                      : pin
                        ? cn('点播', 'Priority')
                        : tails.has(key)
                          ? cn('队尾', 'Last')
                          : heard.has(key)
                            ? cn('已播', 'Played') + (heard.get(key)! > 1 ? ' ×' + heard.get(key) : '')
                            : ''
              return (
                <div
                  key={v.reuse ? 'scroll-' + slot : key}
                  role="row"
                  aria-rowindex={i + 1}
                  data-index={i}
                  data-key={key}
                  aria-label={[i + 1, heading, track.title, track.artist, status]
                    .filter(Boolean)
                    .join(' · ')}
                  id={(full ? 'q-page-' : 'q-pop-') + i}
                  data-track={track.title}
                  aria-selected={p}
                  aria-current={on}
                  data-focus={key === cursor || undefined}
                  data-hit={(key === cursor && hits.has(key)) || undefined}
                  className={'queue-entry' + (p ? ' selected' : '') + (on ? ' current' : '')}
                  style={{
                    transform: 'translateY(' + (start + (heading ? groupHeight : 0)) + 'px)',
                    height: size
                  }}
                  onClick={(e) => {
                    if (!isRowContent(e)) return
                    pick(key, e.shiftKey, e.ctrlKey || e.metaKey)
                    list.current?.focus({ preventScroll: true })
                  }}
                  onClickCapture={(e) => captureRowClick(e, key)}
                  onDoubleClick={(e) => {
                    if (isRowDoubleClick(e, key)) send({ type: 'select', id: key })
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    rowMenu(key, { x: e.clientX, y: e.clientY, origin: e.currentTarget })
                  }}
                  {...reorder.row(key, track.title, p)}
                >
                  {heading && (
                    <span
                      aria-hidden="true"
                      className="qb-group"
                      style={{ height: groupHeight, top: -groupHeight }}
                    >
                      {heading}
                    </span>
                  )}
                  <div
                    role="gridcell"
                    className={'track track-line item' + (on ? ' current' : '')}
                    data-extra
                    data-plays={hasPlays || undefined}
                  >
                    <TrackCells
                      navigate={details}
                      deferCover={v.fast}
                      s={s}
                      en={en}
                      track={track}
                      current={on}
                      liked={liked.has(track.id)}
                      selected={p}
                      index={tab === 'all' ? row.i : i}
                      send={(cmd) => {
                        if (cmd.type === 'playMv' && !full) open('')
                        send(cmd)
                      }}
                      play={() => send({ type: 'select', id: key })}
                      more={(button) => rowMenu(key, button)}
                      closeMore={menu?.key === key && !menu.batch && menu.anchor instanceof HTMLElement ? () => popup(undefined) : undefined}
                      queueTitle={hits.has(key) ? highlight(track.title, query) : undefined}
                      queueStatus={
                        status && (
                          <small className={'qb-label' + (bad.has(key) ? ' qb-error' : '')}>{status}</small>
                        )
                      }
                      queueAction={
                        !on &&
                        !video && (
                          <button
                            className="qb-pin"
                            aria-pressed={pin}
                            {...iconHint(pin ? cn('取消优先', 'Release priority') : cn('下一首播放', 'Play next'))}
                            onClick={() => edit(pin ? 'release' : 'next', [key])}
                          >
                            {pin ? <Icon name="releasePriority" /> : <Icon name="queueMoveNext" />}
                          </button>
                        )
                      }
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </ListViewport>
      <ActionSwitch selected={!!picked.size} className="row queue-foot">
        {picked.size ? (
          <>
            <span className="grow" data-tip={time}>
              {cn('已选 ', 'Selected ') + selected.length}
              {other > 0 ? ' · ' + other + cn(' 项未显示', ' hidden') : ''}
              <span className="qb-clock"> · {time}</span>
            </span>
            <button
              className="btn"
              disabled={!selected.length}
              {...iconHint(cn('批量操作', 'Selection actions'))}
              onClick={(e) => {
                if (menu?.anchor === e.currentTarget) popup(undefined)
                else rowMenu(selected[0], e.currentTarget, true)
              }}
            >
              <Icon name="selectionMenu" />
            </button>
            <button className="pill" onClick={clear} data-tip={cn('取消选择', 'Deselect')}>
              <Icon name="clearSelection" />
              {cn('取消选择', 'Deselect')}
            </button>
            <button className="pill" disabled={!canEditSelected} onClick={() => run('next')}>
              <Icon name="queueMoveNext" />
              {cn('下一首', 'Next')}
            </button>
            <button
              className="pill"
              disabled={!canEditSelected}
              onClick={() => run('remove')}
            >
              <Icon name={selected.includes(current) ? 'queueKeepOnly' : 'queueRemove'} />
              {selected.includes(current)
                ? cn('移出其余 ' + (selected.length - 1) + ' 项', 'Remove others')
                : cn('移出队列', 'Remove')}
            </button>
          </>
        ) : (
          <>
            <span className="grow" role="status">
              {reorder.count
                ? cn('移动 ', 'Move ') +
                  reorder.count +
                  (tab === 'plan' ? cn(' 项至优先播放', ' to priority') : cn(' 项', ' entries'))
                : randomOpen && tab === 'plan'
                  ? cn('其余随机播放', 'Remaining tracks random')
                  : keys.length + cn(' 首 · ', ' tracks · ') + time}
            </span>
            <Btn
              title={cn('撤销队列修改', 'Undo queue change')}
              disabled={!s.canUndo}
              click={() => edit('undo')}
            >
              <Icon name="undoOrder" />
            </Btn>
            <Btn
              title={cn('重做队列修改', 'Redo queue change')}
              disabled={!view?.canRedo}
              click={() => edit('redo')}
            >
              <Icon name="redoOrder" />
            </Btn>
          </>
        )}
      </ActionSwitch>
      {menu && (
        <QueueMenu s={s} en={en} send={send} open={open} menu={menu} results={results}
          editMenu={editMenu} edit={edit} run={run} invert={invert} locateCurrent={locateCurrent}
          close={() => popup(undefined)} comments={comments} details={details}
          nameSnapshot={() => namePanel(true)}
          inspect={kind => {
            input('')
            setTab('all', kind)
            if (kind) list.current?.scrollTo(0, 0)
          }}
        />
      )}
    </div>
  )
}
