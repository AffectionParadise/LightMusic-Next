import { useMemo } from 'react'
import { Check } from 'lucide-react'
import type { VisitCredit } from '../../../../shared/trackCredits'
import { CreditChoices } from '../tracks/TrackLinks'
import { active, type Track } from '../../../../shared/model'
import type { QueueCommand } from '../../../../core/queueEdits'
import type { Shared } from '../../lib/appContract'
import { DownloadAll } from '../tracks/DownloadAll'
import { TrackShortcuts, SelectionDownloads } from '../tracks/TrackShortcuts'
import { Icon } from '../../ui/Controls'
import { type MenuAnchor, PopupMenu, Submenu } from '../../ui/Popups'
import { askUser } from '../../ui/DecisionDialog'
import type { QueueResults, QueueReview } from './useQueueResults'
import { modes as modeIcon } from '../commands/playerCommands'

export type MenuState = {
  anchor: MenuAnchor
  key?: string
  batch?: boolean
  type: 'row' | 'edit' | 'mode' | 'saved'
}

type MenuProps = Pick<Shared, 's' | 'en' | 'send' | 'open'> & {
  menu: MenuState
  results: QueueResults
  editMenu: string
  close: () => void
  edit: (action: QueueCommand['action'], keys?: string[], extra?: Partial<QueueCommand>) => void
  run: (action: QueueCommand['action'], keys: string[]) => void
  locateCurrent: () => void
  invert: () => void
  inspect: (review?: QueueReview) => void
  nameSnapshot: () => void
  details: VisitCredit
  comments?: (track: Track) => void
}

const modes = ['单曲播放', '单曲循环', '顺序播放', '列表循环', '随机播放']
const english = ['Play once', 'Repeat one', 'In order', 'Repeat all', 'Shuffle']

export const queueModeLabels = (en: boolean) => en ? english : modes

export function QueueMenu({
  s, en, send, open, menu, results, editMenu, close, edit, run, locateCurrent,
  invert, inspect, nameSnapshot, details, comments
}: MenuProps) {
  const cn = (a: string, b: string) => (en ? b : a)
  const { queue, tracks, current, queueView: view } = s
  const { all, keys, bad, upcoming, dup, pins, tails, byKey, stats, other, liked, picked, selected } = results
  const mode = s.prefs.mode
  const video = !!active(s)?.video
  const menuTrack = menu.key ? byKey.get(menu.key)?.track : undefined
  const group = menu.key && picked.has(menu.key) ? selected : menu.key ? [menu.key] : selected
  const ids = useMemo(() => menu.type === 'row'
    ? group.map((k) => byKey.get(k)?.track?.id).filter((id): id is string => !!id)
    : [], [menu.type, group, byKey])
  const allLiked = menu.type === 'row' && ids.length > 0 && ids.every((id) => liked.has(id))
  async function confirmClear() {
    const result = await askUser({
      kind: 'remove',
      title: cn('停止播放并清空队列？', 'Stop and clear the queue?'),
      description: cn(
        '将移出 ' + all.length + ' 项，保留音乐文件。撤销会恢复至暂停状态。',
        'Remove ' + all.length + ' entries. Files are kept. Undo restores paused playback.'
      ),
      confirm: cn('停止并清空', 'Stop and clear')
    })
    if (result === 'confirm') edit('clear')
  }

  return (
    <PopupMenu anchor={menu.anchor} label={editMenu} close={close} cls="qb-menu">
      {menu.type === 'mode' ? (
        <>
          {modes.map((m, i) => {
            const modeName = modeIcon[i]
            return (
              <button
                key={m}
                role="menuitem"
                onClick={() => send({ type: 'settings', patch: { mode: i + 100 } })}
              >
                <Icon name={modeName} />
                {en ? english[i] : m}
                {mode === i + 100 && <Check />}
              </button>
            )
          })}
          {mode === 104 && (
            <button role="menuitem" onClick={() => edit('shuffle')}>
              <Icon name="queueShuffle" />
              {cn('重新随机待播', 'Reshuffle upcoming')}
            </button>
          )}
        </>
      ) : menu.type === 'row' ? (
        <>
          {group.length === 1 && menuTrack && (
            <button role="menuitem" onClick={() => send({ type: 'select', id: group[0] })}>
              <Icon name="play" />
              {cn('播放', 'Play')}
            </button>
          )}
          {group.some((k) => k !== current) && (
            <>
              <button role="menuitem" onClick={() => run('next', group)}>
                <Icon name="queueMoveNext" />
                {cn('下一首播放', 'Play next')}
              </button>
              <button role="menuitem" onClick={() => run('pinLast', group)}>
                <Icon name="requestEnd" />
                {cn('加到点播末尾', 'End of requests')}
              </button>
              <button role="menuitem" onClick={() => run('tail', group)}>
                <Icon name="queueMoveEnd" />
                {cn('移至队尾', 'Move to end')}
              </button>
              {group.some((k) => pins.has(k) || tails.has(k)) && (
                <button role="menuitem" onClick={() => run('release', group)}>
                  <Icon name="releasePriority" />
                  {cn('取消优先或延后', 'Release priority or delay')}
                </button>
              )}
            </>
          )}
          {group.length === 1 && group[0] === current && !video && (
            <>
              <button role="menuitem" onClick={() => edit('done')}>
                <Icon name={view?.retire ? 'keepAfter' : 'removeAfter'} />
                {view?.retire
                  ? cn('取消播完移出', 'Keep after playing')
                  : cn('播完移出', 'Remove after playing')}
              </button>
              <button role="menuitem" onClick={() => edit('skip')}>
                <Icon name="removeSkip" />
                {cn('立即移出并切歌', 'Remove and skip')}
              </button>
            </>
          )}
          {menuTrack?.source && group.length === 1 && group[0] === current && !video && (
            <button role="menuitem" onClick={() => open('sourceChoice')}>
              <Icon name="sourceSwitch" />
              {cn('选择播放版本', 'Switch source')}
            </button>
          )}
          {menuTrack && !menuTrack.source && group.length === 1 && bad.has(group[0]) && (
            <button
              role="menuitem"
              onClick={() => {
                const job = s.jobs.find((j) => j.trackId === menuTrack.id && j.kind !== 'lyrics')
                send(job ? { type: 'relinkDownload', id: job.id } : { type: 'relinkFolder' })
              }}
            >
              <Icon name="linkFile" />
              {cn('重新定位文件', 'Relink file')}
            </button>
          )}
          {group.some((k) => bad.has(k)) && (
            <button
              role="menuitem"
              onClick={() =>
                edit(
                  'retry',
                  group.filter((k) => bad.has(k))
                )
              }
            >
              <Icon name="queueRetry" />
              {cn('重试失败项', 'Retry failed tracks')}
            </button>
          )}
          <button role="menuitem" onClick={() => send({ type: 'like', ids })}>
            <Icon name={allLiked ? 'favorited' : 'favorite'} />
            {allLiked ? cn('取消收藏', 'Unlike') : cn('收藏', 'Favorite')}
          </button>
          <Submenu label={cn('加入歌单', 'Add to playlist')} icon="addToPlaylist">
            {s.lists
              .filter((l) => l.kind === 'local')
              .map((l) => (
                <button
                  key={l.id}
                  role="menuitem"
                  onClick={() => send({ type: 'addTo', list: l.id, ids })}
                >
                  <Icon name="playlistAdd" />
                  <span>{l.title}</span>
                </button>
              ))}
          </Submenu>
          {menuTrack && group.length === 1 && (
            <>
              <CreditChoices track={menuTrack} en={en} navigate={details} />
              <TrackShortcuts track={menuTrack} onComments={comments} en={en} send={send} open={open} jobs={s.jobs} />
            </>
          )}
          {group.length > 1 && <SelectionDownloads ids={ids} s={s} en={en} send={send} />}
          {group.some((k) => k !== current) && (
            <button role="menuitem" className="qb-danger" onClick={() => run('remove', group)}>
              <Icon name={group.includes(current) ? 'queueKeepOnly' : 'queueRemove'} />
              {group.includes(current)
                ? cn('移出其余项，保留当前', 'Remove others, keep current')
                : cn('移出队列', 'Remove from queue')}
            </button>
          )}
        </>
      ) : (
        <>
          <button role="menuitem" disabled={!current} onClick={locateCurrent}>
            <Icon name="locatePlaying" />
            {cn('定位当前曲目', 'Locate current track')}
          </button>
          <button role="menuitem" disabled={!keys.length} onClick={invert}>
            <Icon name="invertSelection" />
            {cn('反选队列', 'Invert selection')}
          </button>
          {other > 0 && (
            <button
              role="menuitem"
              onClick={() => inspect()}
            >
              <Icon name="revealSelection" />
              {cn('显示全部选中项', 'Reveal entire selection')}
            </button>
          )}
          <Submenu label={cn('分组与检查', 'Group and inspect')} icon="queueInspect">
            {(['source', 'versions', 'issues'] as const).map((k) => (
              <button
                key={k}
                role="menuitem"
                onClick={() => inspect(k)}
              >
                {k === 'versions' ? <Icon name="compareTracks" /> : k === 'issues' ? <Icon name="queueFaults" /> : <Icon name="queueSource" />}
                {k === 'versions'
                  ? cn('预览疑似重复', 'Preview similar versions')
                  : k === 'issues'
                    ? cn('失效与缺失', 'Failed or missing') + ' · ' + (stats ? bad.size : '…')
                    : cn('按音源分组', 'Group by source')}
              </button>
            ))}
          </Submenu>
          {!!bad.size && (
            <button role="menuitem" onClick={() => edit('retry', [...bad])}>
              <Icon name="queueRetry" />
              {cn('重试失败项', 'Retry failed entries')} · {bad.size}
            </button>
          )}
          <DownloadAll en={en} send={send} name={cn('播放队列', 'Play queue')}
            enabled={queue.some(e => !!tracks[e.id]?.source)} getIds={() => queue.map(e => e.id)} />
          <button role="menuitem" disabled={!all.length} onClick={() => open('saveQueue')}>
            <Icon name="saveQueue" />
            {cn('队列另存为歌单', 'Save queue as playlist')}
          </button>
          <button
            role="menuitem"
            disabled={!all.length || (view?.saved?.length ?? 0) >= 5}
            onClick={nameSnapshot}
          >
            <Icon name="saveSnapshot" />
            {cn('保存本地快照', 'Save local snapshot')}
          </button>
          {view?.saved?.map((item) => (
            <Submenu key={item} label={item} icon="queueSnapshot">
              <button role="menuitem" onClick={() => edit('restore', [], { name: item })}>
                <Icon name="restoreQueue" />
                {cn('恢复并暂停', 'Restore paused')}
              </button>
              <button
                role="menuitem"
                onClick={async () => {
                  const ok = await askUser({
                    kind: 'remove',
                    title: cn('删除队列快照？', 'Delete queue snapshot?'),
                    description: item,
                    confirm: cn('删除', 'Delete')
                  })
                  if (ok === 'confirm') edit('forget', [], { name: item })
                }}
              >
                <Icon name="deleteSnapshot" />
                {cn('删除快照', 'Delete snapshot')}
              </button>
            </Submenu>
          ))}
          <button role="menuitem" disabled={!dup} onClick={() => edit('dedupe')}>
            <Icon name="deduplicate" />
            {cn('队列去重', 'Deduplicate queue')} · {stats ? dup : '…'}
          </button>
          <button role="menuitem" disabled={all.length < 2} onClick={() => edit('reverse')}>
            <Icon name="reverse" />
            {cn('队列倒序', 'Reverse queue')}
          </button>
          <button role="menuitem" disabled={!upcoming.length} onClick={() => edit('keep')}>
            <Icon name="keepCurrent" />
            {cn('清空待播，保留当前', 'Clear upcoming, keep current')}
          </button>
          <button role="menuitem" className="qb-danger" disabled={!all.length} onClick={confirmClear}>
            <Icon name="queueClear" />
            {cn('停止并清空全部', 'Stop and clear all')}
          </button>
        </>
      )}
    </PopupMenu>
  )
}
