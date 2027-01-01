import { useMemo, type RefObject } from 'react'
import { Search, History, CalendarClock, CirclePlay } from 'lucide-react'
import { historyOn, privateMode, type HistoryEvent as Row } from '../../../../shared/playHistory'
import { active } from '../../../../shared/model'
import type { Shared } from '../../lib/appContract'
import { Icon } from '../../ui/Controls'
import { FieldClear, FilterInput } from '../../ui/Inputs'
import { PageTabs } from '../../ui/PageTabs'
import { Reveal } from '../../ui/Disclosure'
import { batchExit } from '../../ui/modalMotion'
import { AccountLink } from '../accounts/AccountNavigation'
import { HistoryOverview } from './HistoryOverview'
import { HistoryFilters, labels, type FilterChange } from './HistoryFilters'
import type { Menu, useHistoryActions } from './useHistoryActions'
import type { HistoryMemory, useHistoryMemory } from './useHistoryMemory'
import type { useHistoryResults } from './useHistoryResults'
import type { useHistoryReport } from './useHistoryReport'

const viewIcons = { recent: History, timeline: CalendarClock, resume: CirclePlay }

type HeaderProps = Pick<Shared, 's' | 'en' | 'send' | 'set'> & {
  memory: HistoryMemory
  state: Pick<ReturnType<typeof useHistoryMemory>, 'f' | 'expanded' | 'expand' | 'gather' | 'group'>
  results: Pick<ReturnType<typeof useHistoryResults>,
    'data' | 'week' | 'today' | 'progress' | 'busy' | 'retained' | 'filtering' | 'waiting' | 'rows' | 'available'>
  actions: Pick<ReturnType<typeof useHistoryActions>,
    'selected' | 'chosen' | 'playable' | 'overLimit' | 'playChosen' | 'checkAll' | 'invert' | 'remove'>
  reports: ReturnType<typeof useHistoryReport>
  search: RefObject<HTMLInputElement | null>
  locate: RefObject<((key: string) => void) | null>
  returnReport: () => void
  menu?: Menu
  show: (menu?: Menu) => void
  save: (rows: Row[]) => void
  change: FilterChange
}

export function HistoryHeader({
  s, en, send, set, memory, state, results, actions, reports, search, locate, returnReport,
  menu, show, save, change
}: HeaderProps) {
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const l = labels(en)
  const { f, expanded, expand, gather, group } = state
  const { data, week, today, progress, busy, retained, filtering, waiting, rows, available } = results
  const { selected, chosen, playable, overLimit, playChosen, checkAll, invert, remove } = actions
  const { mode, caption, reportHint, reportIcon, disabled, openPeriod, openReport, limitHint, updatingHint } = reports
  const playingId = active(s)?.id
  const playingRow = useMemo(
    () => (playingId ? rows.find((e) => e.id === playingId) : undefined),
    [rows, playingId]
  )
  const hidden = privateMode(s),
    paused = !historyOn(s.prefs)
  const privacy = hidden
    ? t('退出隐私播放', 'Exit private playback')
    : t('本次启动隐私播放', 'Play privately for this session')
  const title = t('播放历史', 'History')
  const allChecked = rows.length > 0 && selected.length === rows.length
  const checkLabel = allChecked ? t('取消全选', 'Deselect') : t('全选', 'Select all')
  const playLabel = selected.length ? t('播放所选', 'Play selected') : t('播放全部', 'Play all')
  const playHint = busy
    ? updatingHint
    : overLimit
      ? limitHint
      : !playable
        ? t('当前范围内没有可播放的曲目', 'No playable tracks in this selection')
        : playLabel
  const revive = () => {
    if (s.prefs.historyPrivate) set({ historyPrivate: false })
    if (s.privateSession) send({ type: 'history', action: 'privacy', enabled: false })
  }
  const line = hidden
    ? t(
        '隐私播放中，暂停记录历史、报告和续听进度。',
        'Private playback pauses history, reports and resume positions.'
      )
    : paused
      ? t('已暂停记录，已有历史与报告将保留。', 'Recording paused. History and reports are kept.')
      : !s.prefs.historyReports
        ? t('新播放不计入听歌报告。', 'New plays are excluded from reports.')
        : ''
  const removeName =
    f.view === 'timeline'
      ? t('删除所选播放明细', 'Delete selected plays')
      : f.view === 'resume'
        ? t('从继续收听隐藏', 'Hide from Continue')
        : t('从最近播放移除', 'Remove from recent')
  return (
    <div className="hist-header" data-expanded={expanded} data-refreshing={retained}>
      <div className="hist-head">
        {memory.returnTo && (
          <button
            className="hist-back"
            aria-label={t('回到原报告', 'Return to originating report')}
            data-tip={t('回到原报告', 'Return to originating report')}
            onClick={returnReport}
          >
            <Icon name="back" />
          </button>
        )}
        <h1>{title}</h1>
        <AccountLink section={2} en={en} />
        <button
          className="hist-report-alt"
          data-visible={!!line || expanded}
          onClick={openReport}
          disabled={disabled}
          aria-label={caption}
          data-tip={reportHint}
        >
          <Icon name={reportIcon} size={16} />
        </button>
        <label className="hist-search" data-searching={filtering}>
          <Search size={16} />
          <FilterInput
            type="search"
            aria-label={t('搜索历史', 'Search history')}
            placeholder={t('歌曲、歌手、专辑、来源…', 'Track, artist, album…')}
            ref={search}
            value={f.search}
            onValue={(text) => change({ search: text })}
          />
          <FieldClear
            visible={!!f.search}
            label={t('清空搜索', 'Clear search')}
            size={14}
            onClear={() => change({ search: '' })}
          />
        </label>
        <button
          aria-pressed={hidden}
          data-tip={privacy}
          aria-label={privacy}
          onClick={() =>
            hidden ? revive() : send({ type: 'history', action: 'privacy', enabled: true })
          }
        >
          <Icon name={hidden ? 'privateOn' : 'privateOff'} />
        </button>
        <button
          disabled={busy}
          aria-label={t('管理历史', 'Manage history')}
          data-tip={t('管理历史', 'Manage history')}
          onClick={(e) => show({ anchor: e.currentTarget, manage: true })}
        >
          <Icon name="manageHistory" size={19} />
        </button>
      </div>
      <div className="hist-overview" inert={expanded && !line}>
        {line ? (
          <div className="hist-notice" role="status">
            <span>{line}</span>
            <button
              onClick={() =>
                hidden
                  ? revive()
                  : paused
                    ? set({ historyEnabled: true, historyLimit: s.prefs.historyLimit || 500 })
                    : set({ historyReports: true })
              }
            >
              <Icon name={hidden ? 'privateOn' : paused ? 'historyResume' : 'restoreReports'} size={15} />
              {hidden ? t('退出隐私', 'Exit') : paused ? t('恢复记录', 'Resume') : t('恢复报告', 'Enable reports')}
            </button>
          </div>
        ) : (
          <HistoryOverview
            en={en}
            today={today}
            data={data}
            week={week}
            comparable={!busy && memory.revision === s.historyRevision}
            actions={
              selected.length && (!busy || retained) ? (
                <div
                  ref={batchExit}
                  className="hist-batch"
                  inert={busy}
                  role="group"
                  aria-label={t('批量操作', 'Batch actions')}
                >
                  <button
                    onClick={invert}
                    aria-label={t('反选当前列表', 'Invert selection')}
                    data-tip={t('反选当前列表', 'Invert selection')}
                  >
                    <Icon name="invertSelection" size={16} />
                    <span>{t('反选', 'Invert')}</span>
                  </button>
                  <button
                    disabled={!playable || overLimit}
                    onClick={() => send({ type: 'append', ids: chosen.filter(available).map((e) => e.id) })}
                    aria-label={t('添加到队列', 'Add to queue')}
                    data-tip={t('添加到队列', 'Add to queue')}
                  >
                    <Icon name="append" size={16} />
                    <span>{t('加入队列', 'Queue')}</span>
                  </button>
                  <button
                    disabled={overLimit}
                    onClick={() => save(selected)}
                    aria-label={t('保存为歌单', 'Save as playlist')}
                    data-tip={t('保存为歌单', 'Save as playlist')}
                  >
                    <Icon name="saveSelection" size={16} />
                    <span>{t('存为歌单', 'Playlist')}</span>
                  </button>
                  <button
                    disabled={overLimit}
                    onClick={remove}
                    aria-label={removeName}
                    data-tip={removeName}
                  >
                    <Icon
                      name={
                        f.view === 'timeline'
                          ? 'historyDelete'
                          : f.view === 'resume'
                            ? 'hideResume'
                            : 'listRemove'
                      }
                      size={16}
                    />
                  </button>
                </div>
              ) : null
            }
            rows={chosen}
            f={f}
            mode={mode}
            caption={caption}
            reportHint={reportHint}
            reportIcon={reportIcon}
            disabled={disabled}
            change={change}
            openPeriod={openPeriod}
            periodDisabled={busy || overLimit}
            searching={waiting}
            openReport={openReport}
          />
        )}
      </div>
      <div className="hist-navigation">
        <PageTabs
          className="hist-tabs"
          label={t('历史视图', 'History views')}
          en={en}
          current={f.view}
          items={(['recent', 'timeline', 'resume'] as const).map((id) => {
            const total = progress && id === 'timeline' ? progress.total : data[id].length
            const count =
              f.view === id && filtering
                ? '…'
                : f.view === id && rows.length !== total
                  ? rows.length + ' / ' + total
                  : total
            return { id, label: l[id], icon: viewIcons[id], count }
          })}
          onChange={(view) =>
            change({
              view,
              discover: undefined,
              reportOnly: view === 'timeline' ? f.reportOnly : false
            })
          }
        />
        <div className="hist-selection" role="group" aria-label={t('选择与播放', 'Selection and playback')}>
          <Reveal mode="inline" className="hist-selection-menu">
            {!!selected.length && (
              <button
                disabled={busy || overLimit}
                className="hist-count"
                aria-haspopup="menu"
                aria-expanded={!!menu?.fromCount}
                aria-label={t('已选操作', 'Selection actions')}
                aria-description={t('已选 ', 'Selected ') + selected.length}
                data-tip={overLimit ? limitHint : t('已选操作', 'Selection actions') + ' · ' + selected.length}
                onClick={(ev) => show(menu?.fromCount ? undefined : { anchor: ev.currentTarget, fromCount: true })}
                onKeyDown={(ev) => {
                  if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return
                  ev.preventDefault()
                  ev.stopPropagation()
                  show({ anchor: ev.currentTarget, fromCount: true })
                }}
              >
                {selected.length}
                <Icon name="selectionMenu" size={15} />
              </button>
            )}
          </Reveal>
          <div className="hist-pick">
            <Reveal mode="inline">
              {playingRow && (
                <button
                  disabled={busy}
                  className="hist-locate"
                  aria-label={t('定位当前曲目', 'Locate current track')}
                  data-tip={t('定位当前曲目', 'Locate current track')}
                  onClick={() => locate.current?.(playingRow.key)}
                >
                  <Icon name="locatePlaying" size={17} />
                </button>
              )}
            </Reveal>
            <button
              className="hist-check"
              aria-label={checkLabel}
              data-tip={checkLabel}
              disabled={busy || !rows.length}
              onClick={checkAll}
            >
              <Icon name={allChecked ? 'clearSelection' : 'selectAll'} size={16} />
              <span>{checkLabel}</span>
            </button>
          </div>
          <button
            className="pill primary hist-play"
            disabled={busy || !playable || overLimit}
            aria-label={playLabel}
            data-tip={playHint}
            onClick={playChosen}
          >
            <Icon name={selected.length ? 'playSelection' : 'playAll'} size={17} />
            <span>{playLabel}</span>
          </button>
        </div>
      </div>
      <HistoryFilters
        en={en}
        data={data}
        f={f}
        change={change}
        today={today}
        expanded={expanded}
        toggle={() => expand((open) => !open)}
        track={f.track && s.tracks[f.track]?.title}
        gather={gather}
        group={() => group(!gather)}
        repeatMinutes={s.prefs.historyRepeatMinutes}
        changeRepeatMinutes={historyRepeatMinutes => set({ historyRepeatMinutes })}
      />
    </div>
  )
}
