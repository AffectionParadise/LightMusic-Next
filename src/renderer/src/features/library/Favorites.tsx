import { useMemo, useRef, useState, useLayoutEffect } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowUpRight,
  Heart,
  ListFilter,
  Undo2,
  Check,
  CircleAlert,
  Music2,
  Clapperboard,
  ListMusic,
  Disc3,
  MicVocal,
  Radio,
  Users,
  ChartNoAxesColumn,
  ChevronDown
} from 'lucide-react'
import {
  buildFavorites,
  categories,
  favoriteIds,
  favoritePlayable,
  normalizeFavorite,
  orderFavorites,
  searchFavorites,
  suspectDuplicates,
  trackKey,
  type Category,
  type FavoriteRow,
  type FavoriteSort
} from '../../../../core/favorites'
import { shuffledIds } from '../../../../core/localMusic'
import { sourceName, supports } from '../../../../shared/catalogue'
import { active, entityKey, type State } from '../../../../shared/model'
import type { Send } from '../../App'
import { Icon } from '../../ui/Controls'
import { Choice, MenuButton, Layer, useDialogFocus } from '../../ui/Popups'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import './favorites.css'

const labels = {
  song: ['歌曲', 'Songs'],
  mv: ['MV', 'Videos'],
  playlist: ['歌单', 'Playlists'],
  album: ['专辑', 'Albums'],
  artist: ['歌手', 'Artists'],
  rank: ['榜单', 'Charts'],
  radio: ['电台', 'Radio'],
  user: ['用户', 'Users'],
  all: ['全部', 'All']
}
const icons = {
  song: Music2,
  mv: Clapperboard,
  playlist: ListMusic,
  album: Disc3,
  artist: MicVocal,
  rank: ChartNoAxesColumn,
  radio: Radio,
  user: Users,
  all: ListFilter
}
const units = {
  song: '首',
  mv: '个',
  playlist: '张',
  album: '张',
  artist: '位',
  rank: '个',
  radio: '个',
  user: '位',
  all: '项'
}
type Scope = Category | 'all'
type Mode = 'normal' | 'missing' | 'duplicates' | 'replay' | 'pins' | 'recent'
export const label = (k: Scope, en: boolean) => labels[k][Number(en)]
const countText = (k: Scope, n: number, en: boolean) =>
  en ? n + ' ' + (n === 1 ? 'item' : 'items') : n + ' ' + units[k]
const getScroll = () => document.querySelector<HTMLElement>('.favorites-page .scroll')
function resetScroll(y = 0) {
  requestAnimationFrame(() => getScroll()?.scrollTo(0, y))
}

export function useFavorites(
  s: State,
  on: boolean,
  start: Category | undefined,
  filter: string,
  find: (q: string) => void,
  reset: () => void
) {
  const [tab, setTab] = useState<Category>(start ?? 'song')
  const [mixed, mix] = useState(false)
  const [mode, modeTo] = useState<Mode>('normal')
  const [limit, limitTo] = useState(60)
  const [target, point] = useState('')
  const remembered = useRef<Category | undefined>(start)
  const before = useRef<
    { tab: Category; y: number; mode: Mode; mixed: boolean; limit: number } | undefined
  >(undefined)
  const term = on ? normalizeFavorite(filter) : ''
  const all = useMemo(
    () => (on ? buildFavorites(s) : []),
    [on, s.tracks, s.lists, s.favorites, s.favoriteMeta]
  )
  const matched = useMemo(() => searchFavorites(all, term), [all, term])
  const scope: Scope = mixed ? 'all' : tab
  const counts = useMemo(() => {
    const n = new Map<Scope, number>([['all', matched.length]])
    for (const r of matched) n.set(r.kind, (n.get(r.kind) ?? 0) + 1)
    return n
  }, [matched])
  const sort = s.favoriteViews?.[tab] ?? 'manual'
  const replayAllowed =
    !!s.prefs.historyLimit &&
    s.prefs.historyEnabled &&
    !s.prefs.historyPrivate &&
    !s.privateSession &&
    s.prefs.historyReports
  const rows = useMemo(() => {
    let result = mixed ? matched : matched.filter((r) => r.kind === tab)
    if (mode === 'missing') result = result.filter((r) => !favoritePlayable(r.track))
    if (mode === 'duplicates') {
      const dup = suspectDuplicates(result)
      result = result.filter((r) => dup.has(r.key))
    }
    if (mode === 'replay') {
      const ids = new Set(
        replayAllowed && s.favoriteReplay?.revision === s.historyRevision ? s.favoriteReplay?.ids : []
      )
      result = result.filter((r) => r.track && ids.has(r.track.id))
    }
    if (mode === 'pins') result = result.filter((r) => r.pinned)
    if (mode === 'recent') return result.slice().sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
    return orderFavorites(result, sort, !!term || mixed)
  }, [mixed, matched, tab, sort, mode, s.favoriteReplay, s.historyRevision, replayAllowed, term])
  const visible = useMemo(() => rows.slice(0, limit), [rows, limit])
  const narrowed = !!term || mode !== 'normal'
  function clearSelection() {
    reset()
    limitTo(60)
    point('')
  }
  function entry(key?: string, guide = false) {
    clearSelection()
    mix(false)
    modeTo('normal')
    before.current = undefined
    if (key) {
      const target = (on ? all : buildFavorites(s)).find((r) => r.key === key)
      if (target) {
        setTab(target.kind)
        point(target.key)
        limitTo(Math.max(60, target.position + 1))
        return
      }
    }
    if (guide) {
      setTab('song')
      return
    }
    if (!remembered.current) {
      const kinds = new Set<Category>(s.favorites.map((e) => e.kind))
      for (const id of favoriteIds(s)) {
        const track = s.tracks[id]
        if (track) kinds.add(track.video ? 'mv' : 'song')
        if (kinds.has('song')) break
      }
      remembered.current = categories.find((k) => kinds.has(k)) ?? 'song'
    }
    setTab(remembered.current)
  }
  function select(k: Scope) {
    clearSelection()
    mix(k === 'all')
    if (k !== 'all') {
      setTab(k)
      if (!term) remembered.current = k
    }
    modeTo('normal')
    resetScroll()
  }
  function search(q: string) {
    const next = normalizeFavorite(q)
    if (next && !term) before.current = { tab, y: getScroll()?.scrollTop || 0, mode, mixed, limit }
    clearSelection()
    find(q)
    if (next) {
      if (!term) mix(true)
      modeTo('normal')
      resetScroll()
    } else if (before.current) {
      setTab(before.current.tab)
      mix(before.current.mixed)
      modeTo(before.current.mode)
      limitTo(before.current.limit)
      resetScroll(before.current.y)
      before.current = undefined
    } else {
      mix(false)
      modeTo('normal')
      resetScroll()
    }
  }
  function show(next: Mode) {
    clearSelection()
    modeTo(next)
    mix(next === 'recent' || next === 'pins')
    resetScroll()
  }
  function changeOrder(order: FavoriteSort, send: Send) {
    clearSelection()
    send({ type: 'favoriteSort', kind: tab, sort: order })
    resetScroll()
  }
  return {
    on,
    tab,
    scope,
    term,
    all,
    rows,
    matched,
    visible,
    more: () => limitTo((n) => n + 60),
    counts,
    sort,
    mode,
    narrowed,
    mixed,
    replayAllowed,
    entry,
    select,
    search,
    show,
    changeOrder,
    target,
    point
  }
}
type View = ReturnType<typeof useFavorites>
type Props = { s: State; send: Send; en: boolean; view: View }
export function FavoriteTabs({ view: v, en }: Pick<Props, 'view' | 'en'>) {
  const kinds: readonly Scope[] = v.term ? ['all', ...categories] : categories
  const current = v.mode === 'recent' || v.mode === 'pins' ? undefined : v.scope
  const selected = current ? kinds.indexOf(current) : -1
  const nav = useRef<HTMLElement>(null)
  const [limit, setLimit] = useState(kinds.length)
  const folded = limit < kinds.length

  // The inner spans keep their natural width even when their buttons move out of the row.
  useLayoutEffect(() => {
    const row = nav.current!
    const cells = Array.from(row.querySelectorAll<HTMLElement>('.fav-tab-content'))
    function measure() {
      if (!row.clientWidth) return
      const css = getComputedStyle(row)
      const gap = parseFloat(css.columnGap)
      const widths = cells.map((el) => el.getBoundingClientRect().width + gap)
      const more = widths.pop()!
      let space = row.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) + gap - 1
      let count = widths.length
      if (widths.reduce((sum, width) => sum + width, 0) > space) {
        space -= more + (widths[selected] ?? 0)
        count = 0
        while (count < widths.length) {
          if (count !== selected) {
            if (widths[count] > space) break
            space -= widths[count]
          }
          count++
        }
      }
      // Transfer focus before hiding its button. Resizing while searching must not move focus.
      const focused = cells.findIndex((cell) => cell.parentElement === document.activeElement)
      const hideTab = focused >= count && focused < widths.length && focused !== selected
      const hideMore =
        count === widths.length &&
        (focused === widths.length || document.activeElement?.closest('.fav-category-menu'))
      if (hideTab || hideMore) (cells[selected] ?? cells[0]).parentElement?.focus({ preventScroll: true })
      setLimit(count)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    cells.forEach((cell) => observer.observe(cell))
    return () => observer.disconnect()
  }, [kinds.length, selected, folded, en, v.counts])

  return (
    <nav
      ref={nav}
      className="favorite-tabs"
      aria-label={en ? 'Favorite categories' : '收藏分类'}
      data-folded={folded || undefined}
      onKeyDown={(e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || !e.currentTarget.contains(e.target as Node)) return
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
        const buttons = Array.from(e.currentTarget.querySelectorAll('button')).filter(
          (button) => button.checkVisibility({ visibilityProperty: true })
        )
        const i = buttons.indexOf(e.target as HTMLButtonElement)
        if (i < 0) return
        e.preventDefault()
        e.stopPropagation()
        const step = e.key === 'ArrowRight' ? 1 : -1
        const next = (i + step + buttons.length) % buttons.length
        const index = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : next
        buttons[index].focus({ preventScroll: true })
      }}
    >
      {kinds.map((k, i) => {
        const Glyph = icons[k]
        const n = v.counts.get(k) ?? 0
        return (
          <button
            key={k}
            aria-current={k === current ? 'page' : undefined}
            aria-label={label(k, en)}
            aria-description={countText(k, n, en)}
            data-hidden={(i >= limit && k !== current) || undefined}
            onClick={() => v.select(k)}
          >
            <span className="fav-tab-content">
              <Glyph size={17} aria-hidden />
              {label(k, en)}
              {n > 0 && <small>{n}</small>}
            </span>
          </button>
        )
      })}
      <MenuButton
        key={folded ? 'overflow' : 'measure'}
        cls="fav-other"
        menuClass="library-actions fav-category-menu"
        title={en ? 'More categories' : '更多分类'}
        content={kinds.map((k) => {
          const Glyph = icons[k]
          const n = v.counts.get(k) ?? 0
          return (
            <button
              key={k}
              role="menuitem"
              aria-label={label(k, en) + ' · ' + n}
              aria-current={k === current ? 'page' : undefined}
              onClick={() => v.select(k)}
            >
              <Glyph size={17} aria-hidden />
              <span>{label(k, en)}</span>
              {k === current && <Check size={15} aria-hidden />}
              <small>{n}</small>
            </button>
          )
        })}
      >
        <span className="fav-tab-content">
          {en ? 'More' : '更多'}
          <ChevronDown size={15} aria-hidden />
        </span>
      </MenuButton>
    </nav>
  )
}

const modes = {
  normal: ['全部', 'All'],
  duplicates: ['疑似重复', 'Similar titles'],
  missing: ['暂不可用', 'Unavailable'],
  replay: ['30 天未听', '30+ days ago'],
  recent: ['最近收藏', 'Recently saved'],
  pins: ['已置顶', 'Pinned']
}
function CopyFavorites({
  s,
  en,
  send,
  items,
  close
}: Omit<Props, 'view'> & { items: string[]; close: () => void }) {
  const ref = useDialogFocus<HTMLElement>('favorites', '.favorites-page .filter input')
  const [target, pick] = useState(''),
    [name, edit] = useState('')
  const title = (en ? 'Add to playlist · ' : '加入歌单 · ') + items.length
  return (
    <Layer>
      <div
        className="backdrop"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) close()
        }}
      >
        <section
          ref={ref}
          className="dialog fav-copy"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          tabIndex={-1}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
              e.stopPropagation()
              close()
            }
          }}
        >
          <h2>{title}</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!target && !name.trim()) return
              send({ type: 'favoriteCopy', items, ...(target ? { target } : { name: name.trim() }) })
              close()
            }}
          >
            <select
              aria-label={en ? 'Destination' : '目标歌单'}
              value={target}
              onChange={(e) => pick(e.target.value)}
            >
              <option value="">{en ? 'New playlist' : '新建歌单'}</option>
              {s.lists
                .filter((l) => !['local', 'liked'].includes(l.id))
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
            </select>
            {!target && (
              <input
                aria-label={en ? 'Playlist name' : '歌单名称'}
                maxLength={100}
                placeholder={en ? 'Playlist name' : '输入歌单名称'}
                value={name}
                onChange={(e) => edit(e.target.value)}
              />
            )}
            <p>
              {en
                ? 'Existing tracks are skipped. Favorites stay intact.'
                : '自动跳过已有歌曲，保留原收藏。'}
            </p>
            <div className="row">
              <button className="pill" type="button" onClick={close}>
                <Icon name="close" size={15} />
                {en ? 'Cancel' : '取消'}
              </button>
              <button className="pill primary" disabled={!target && !name.trim()}>
                <Icon name="addToPlaylist" size={15} />
                {en ? 'Add' : '加入歌单'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </Layer>
  )
}

export function FavoriteTools({
  s,
  en,
  send,
  view: v,
  selected,
  choose,
  locate
}: Props & { selected: string[]; choose: (indices: number[]) => void; locate: (i: number) => void }) {
  const tr = (a: string, b: string) => (en ? b : a)
  const [copy, copyTo] = useState<string[]>()
  const song = v.scope === 'song'
  const { rows, ids, playable, pinned, selection } = useMemo(() => {
    const selection = new Set(selected)
    const rows = selected.length ? v.rows.filter((r) => r.track && selection.has(r.track.id)) : v.rows
    const ids = song ? rows.flatMap((r) => (r.track ? [r.track.id] : [])) : []
    return {
      rows,
      ids,
      selection,
      playable: ids.filter((id) => favoritePlayable(s.tracks[id])),
      pinned: rows.some((r) => r.pinned)
    }
  }, [selected, v.rows, song, s.tracks])
  const n = rows.length
  const skipped = ids.length - playable.length
  const total = countText(v.scope, n, en)
  const current = active(s)
  const mode = modes[v.mode][Number(en)]
  const cancel = () => choose([])
  const text = selected.length
    ? tr('播放所选', 'Play selection')
    : v.narrowed
      ? tr('播放匹配歌曲', 'Play matches')
      : tr('播放全部', 'Play all')
  return (
    <>
      <div className="fav-tools" role="group" aria-label={tr('收藏操作', 'Favorite actions')}>
        {song && !!n && (
          <button
            type="button"
            className="pill primary"
            disabled={!playable.length}
            onClick={() => send({ type: 'play', ids: playable })}
          >
            <Icon name="playList" />
            {text}
            {v.narrowed || selected.length ? ' · ' + playable.length : ''}
          </button>
        )}
        <span className="fav-tally" role="status">
          {selected.length ? tr('已选 ', 'Selected ') : v.term ? tr('匹配 ', 'Found ') : ''}
          {total}
          {!!skipped && tr(' · ' + skipped + ' 首不可用', ' · ' + skipped + ' unavailable')}
        </span>
        {v.mode !== 'normal' && (
          <button className="pill fav-scope" onClick={() => v.show('normal')}>
            {mode}
            <Icon name="close" />
          </button>
        )}
        <div className="grow" />
        {selected.length ? (
          <>
            <button className="pill" onClick={() => copyTo(ids)}>
              <Icon name="addToPlaylist" />
              {tr('加入歌单', 'Add to playlist')}
            </button>
            <button className="pill" onClick={() => send({ type: 'like', ids, value: false })}>
              <Icon name="favorited" size={15} />
              {tr('取消收藏 ', 'Remove ') + n + tr(' 首', '')}
            </button>
            <button className="pill" onClick={cancel}>
              <Icon name="clearSelection" size={15} />
              {tr('取消选择', 'Deselect')}
            </button>
          </>
        ) : (
          <>
            {!v.mixed && !v.term && (
              <select
                aria-label={song ? tr('歌曲排序', 'Sort tracks') : tr('收藏排序', 'Sort favorites')}
                value={v.sort}
                onChange={(e) => v.changeOrder(e.target.value as FavoriteSort, send)}
              >
                <option value="manual">
                  {song ? tr('手动顺序', 'Manual order') : tr('默认顺序', 'Default order')}
                </option>
                <option value="recent">{tr('收藏时间', 'Date saved')}</option>
                <option value="title">{tr('名称', 'Name')}</option>
                <option value="artist">{song ? tr('歌手', 'Artist') : tr('作者', 'Creator')}</option>
              </select>
            )}
          </>
        )}
        {(!v.term || (song && !!n)) && (
          <MenuButton
            cls="fav-menu"
            menuClass="library-actions"
            title={tr('管理收藏', 'Manage favorites')}
            content={
              <>
                {song && !!n && (
                  <>
                    <Choice
                      icon="shufflePlay"
                      disabled={!playable.length}
                      click={() => send({ type: 'play', ids: shuffledIds(playable) })}
                    >
                      {tr('随机播放', 'Shuffle')}
                    </Choice>
                    <Choice
                      icon="append"
                      disabled={!playable.length}
                      click={() => send({ type: 'append', ids: playable })}
                    >
                      {tr('追加到队尾', 'Append')}
                    </Choice>
                    <Choice icon="selectAll" click={() => choose(v.rows.map((_, i) => i))}>
                      {tr('全选当前结果', 'Select results') + ' · ' + v.rows.length}
                    </Choice>
                    {selected.length > 0 && (
                      <Choice
                        icon="invertSelection"
                        click={() =>
                          choose(v.rows.flatMap((r, i) => (!selection.has(r.track!.id) ? [i] : [])))
                        }
                      >
                        {tr('反选当前结果', 'Invert selection')}
                      </Choice>
                    )}
                    {current && ids.includes(current.id) && (
                      <Choice
                        icon="locatePlaying"
                        click={() => locate(v.rows.findIndex((r) => r.track?.id === current.id))}
                      >
                        {tr('定位当前曲目', 'Locate current track')}
                      </Choice>
                    )}
                    {selected.length === 1 && (
                      <Choice
                        icon={pinned ? 'unpin' : 'pin'}
                        click={() => send({ type: 'favoritePin', key: trackKey(ids[0]), value: !pinned })}
                      >
                        {pinned ? tr('取消置顶', 'Unpin') : tr('置顶', 'Pin')}
                      </Choice>
                    )}
                    {!selected.length && (
                      <Choice icon="savePlaylist" click={() => copyTo(ids)}>
                        {tr('另存为歌单', 'Save as playlist')}
                      </Choice>
                    )}
                  </>
                )}
                {!v.term && !selected.length && (
                  <>
                    {song && !!n && <hr />}
                    <Choice icon="recentLikes" click={() => v.show('recent')}>
                      {tr('最近收藏', 'Recently saved')}
                    </Choice>
                    <Choice icon="pinnedItems" click={() => v.show('pins')}>
                      {tr('查看置顶', 'View pinned')}
                    </Choice>
                    {song && (
                      <>
                        <Choice
                          icon="rediscover"
                          disabled={!v.replayAllowed}
                          click={() => {
                            send({ type: 'favoriteReplay' })
                            v.show('replay')
                          }}
                        >
                          {tr('30 天未听', '30+ days ago')}
                        </Choice>
                        <Choice icon="unavailableTrack" click={() => v.show('missing')}>
                          {tr('查看暂不可用', 'Unavailable tracks')}
                        </Choice>
                        <Choice icon="compareTracks" click={() => v.show('duplicates')}>
                          {tr('比较同名歌曲', 'Compare similar titles')}
                        </Choice>
                        <hr />
                        <Choice icon="checkFiles" click={() => send({ type: 'checkFiles', list: 'liked' })}>
                          {tr('检查本地文件', 'Check local files')}
                        </Choice>
                        {!v.narrowed && (
                          <>
                            <Choice icon="file" click={() => send({ type: 'files', list: 'liked' })}>
                              {tr('添加歌曲文件', 'Add files')}
                            </Choice>
                            <Choice icon="addFolder" click={() => send({ type: 'folder', list: 'liked' })}>
                              {tr('添加文件夹', 'Add folder')}
                            </Choice>
                            {v.sort !== 'manual' && (
                              <Choice
                                icon="saveOrder"
                                click={() =>
                                  send({ type: 'favoriteOrder', items: ids, snapshot: favoriteIds(s) })
                                }
                              >
                                {tr('保存为手动顺序', 'Save as manual order')}
                              </Choice>
                            )}
                            <hr />
                            <Choice
                              icon="clearLikes"
                              danger
                              disabled={!n}
                              click={() =>
                                send({
                                  type: 'listEdit',
                                  id: 'liked',
                                  snapshot: favoriteIds(s),
                                  action: 'clear'
                                })
                              }
                            >
                              {tr('清空歌曲收藏', 'Clear favorite songs')}
                            </Choice>
                          </>
                        )}
                      </>
                    )}
                  </>
                )}
              </>
            }
          >
            <Icon name="more" />
          </MenuButton>
        )}
      </div>
      {copy && <CopyFavorites s={s} en={en} send={send} items={copy} close={() => copyTo(undefined)} />}
    </>
  )
}

export function FavoriteEmpty({
  s,
  en,
  view: v,
  send,
  visit
}: Props & { visit: (page: string, kind?: string, term?: string) => void }) {
  const tr = (a: string, b: string) => (en ? b : a)
  const t = active(s),
    all = !v.all.length
  const name = label(v.scope, en)
  const title = v.term
    ? tr('收藏中没有匹配的内容', 'No matching favorites')
    : v.mode !== 'normal'
      ? tr('此范围内暂无收藏', 'No favorites in this view')
      : all
        ? tr('把想再听的音乐留在这里', 'Keep music you love here')
        : tr('暂未收藏' + name, 'No saved ' + name.toLowerCase() + ' yet')
  const hint = v.term
    ? tr('试试其他关键词，或切换分类。', 'Try another keyword or category.')
    : v.mode === 'replay'
      ? tr(
          '仅显示有实际收听记录且已超过 30 天的歌曲。',
          'Only tracks with recorded listening at least 30 days ago are included.'
        )
      : v.mode !== 'normal'
        ? tr('可返回原分类查看其他收藏。', 'Return to the category to see more.')
        : all
          ? tr('播放歌曲时，点亮底栏的爱心就能收藏。', 'Use the heart in the player to save a favorite.')
          : tr(
              '其他分类还有 ' + v.all.length + ' 项收藏。',
              v.all.length + ' favorites in other categories.'
            )
  const hasLocal = s.lists.some((l) => l.id === 'local' && l.ids.length)
  const first = categories.find((k) => v.counts.get(k))
  return (
    <div className="empty fav-empty">
      <Heart size={36} aria-hidden />
      <h2>{title}</h2>
      <p>{hint}</p>
      <div className="row">
        {v.term ? (
          <>
            {!!v.matched.length && (
              <button className="pill primary" onClick={() => v.select('all')}>
                <Icon name="showMatches" size={15} />
                {tr('查看全部匹配项', 'All matches') + ' · ' + v.matched.length}
              </button>
            )}
            <button className="pill" onClick={() => v.search('')}>
              <Icon name="clear" size={15} />
              {tr('清除搜索', 'Clear search')}
            </button>
            <button className="pill" onClick={() => visit('search', 'music', v.term)}>
              <Icon name="search" size={15} />
              {tr('在线搜索', 'Search online')}
            </button>
          </>
        ) : v.mode !== 'normal' ? (
          <button className="pill" onClick={() => v.show('normal')}>
            <Icon name="clearFilters" size={15} />
            {tr('清除筛选', 'Clear filters')}
          </button>
        ) : (
          <>
            {all && t && (
              <button
                className="pill primary"
                onClick={() => send({ type: 'like', ids: [t.id], value: true })}
              >
                <Icon name="favorite" size={15} />
                {tr('收藏当前歌曲', 'Save current track')}
              </button>
            )}
            {first && (
              <button className="pill" onClick={() => v.select(first)}>
                {tr('查看', 'View ') + label(first, en)}
              </button>
            )}
            {v.tab === 'song' && hasLocal && (
              <button className="pill" onClick={() => visit('local')}>
                <Icon name="local" size={15} />
                {tr('去本地音乐', 'Local music')}
              </button>
            )}
            <button
              className="pill primary"
              onClick={() => visit('search', v.tab === 'song' ? 'music' : v.tab)}
            >
              <Icon name="search" size={15} />
              {tr('去找' + name, 'Find ' + name.toLowerCase())}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
export function FavoritePin({ row, send, en }: { row: FavoriteRow; send: Send; en: boolean }) {
  const title = row.pinned ? (en ? 'Unpin' : '取消置顶') : en ? 'Pin' : '置顶'
  return (
    <button
      className="fav-pin"
      aria-label={title + ' · ' + row.title}
      data-tip={title}
      aria-pressed={!!row.pinned}
      onClick={() => send({ type: 'favoritePin', key: row.key, value: !row.pinned })}
    >
      <Icon name={row.pinned ? 'unpin' : 'pin'} size={15} />
    </button>
  )
}
export function FavoriteResults({
  view: v,
  send,
  en,
  detail,
  playingPage
}: Props & {
  detail: (kind: string, id: string, src: string, name: string) => void
  playingPage: () => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({
    count: v.rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => 66,
    overscan: 6
  })
  const tr = (a: string, b: string) => (en ? b : a)
  return (
    <div className="scroll fav-results" ref={scroller}>
      <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
        {virtual.getVirtualItems().map((i) => {
          const r = v.rows[i.index],
            e = r.entity,
            t = r.track
          const art = t?.cover || (e?.image ? 'light://art/tile-' + entityKey(e) : fallback)
          const date = r.at
            ? new Date(r.at).toLocaleDateString(en ? 'en-US' : 'zh-CN')
            : tr('更早收藏 · 时间未知', 'Earlier · date unknown')
          const by = [r.by, r.source ? sourceName(r.source) : tr('本地音乐', 'Local'), t?.version]
            .filter(Boolean)
            .join(' · ')
          const external =
            e && ((r.source === 'DB' && /^(?:book|game)_/.test(e.id)) || !supports(r.source, e.kind + 'Id'))
          return (
            <div
              key={r.key}
              data-favorite-key={r.key}
              className="fav-result"
              style={{ transform: 'translateY(' + i.start + 'px)', height: i.size }}
            >
              <button
                className="fav-open"
                onClick={() => {
                  if (e) {
                    if (external) send({ type: 'sourcePage', id: entityKey(e) })
                    else detail(e.kind + 'Id', e.id, r.source, e.name)
                  } else if (t) {
                    if (!favoritePlayable(t)) {
                      v.select(r.kind)
                      v.point(r.key)
                      return
                    }
                    send({ type: 'play', ids: [t.id] })
                    if (t.video) playingPage()
                  }
                }}
              >
                <img
                  src={art}
                  alt=""
                  loading="lazy"
                  onError={(ev) => {
                    if (ev.currentTarget.src !== fallback) ev.currentTarget.src = fallback
                  }}
                />
                <span className="fav-lines">
                  <strong data-tip={r.title}>{r.title}</strong>
                  <small data-tip={by}>
                    {t && !favoritePlayable(t) ? tr('暂不可用 · ', 'Unavailable · ') : ''}
                    {by}
                  </small>
                </span>
                {external && <ArrowUpRight size={14} aria-hidden />}
                {v.mode === 'recent' && <small className="fav-date">{date}</small>}
                <span className="fav-type">{label(r.kind, en)}</span>
              </button>
              <FavoritePin row={r} en={en} send={send} />
              <button
                className="fav-heart"
                aria-label={tr('取消收藏', 'Remove favorite') + ' · ' + r.title}
                aria-pressed="true"
                data-tip={tr('取消收藏', 'Remove favorite')}
                onClick={() => send({ type: 'favoriteRemove', keys: [r.key] })}
              >
                <Icon name="favorited" size={17} />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
export function FavoriteToast({
  s,
  en,
  send,
  visit
}: Omit<Props, 'view'> & { visit: (key: string) => void }) {
  const notice = s.favoriteNotice
  const ref = useRef<HTMLDivElement>(null)
  const pause = () => {
    if (notice?.undo) send({ type: 'favoriteUndo', id: notice.undo, hold: true })
  }
  const resume = () => {
    if (notice?.undo)
      requestAnimationFrame(() => {
        if (!ref.current?.matches(':hover,:focus-within'))
          send({ type: 'favoriteUndo', id: notice.undo!, hold: false })
      })
  }
  useLayoutEffect(() => {
    const node = ref.current
    if (node?.matches(':hover,:focus-within')) pause()
    return () => {
      if (notice?.undo && node?.matches(':hover,:focus-within'))
        send({ type: 'favoriteUndo', id: notice.undo, hold: false })
    }
  }, [notice?.id])
  const Glyph = notice?.error ? CircleAlert : Check
  return (
    <div
      ref={ref}
      className={notice ? 'toast favorite-toast' : 'fav-idle'}
      data-kind={notice?.error ? 'error' : 'success'}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocus={pause}
      onBlur={resume}
    >
      {notice && <Glyph size={16} aria-hidden />}
      <span role="status" aria-atomic="true">
        {notice?.message}
      </span>
      {notice?.key && (
        <button className="toast-source" onClick={() => visit(notice.key!)}>
          {en ? 'View' : '查看'}
        </button>
      )}
      {notice?.undo && (
        <button className="toast-source" onClick={() => send({ type: 'favoriteUndo', id: notice.undo! })}>
          <Undo2 size={14} aria-hidden />
          {en ? 'Undo' : '撤销'}
        </button>
      )}
    </div>
  )
}
