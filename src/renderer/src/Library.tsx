import { supportsSheets } from '../../shared/sheets'
import { Compass, Music2, Search, Video } from 'lucide-react'
import { compareTracks, sorts, type ListEdit } from '../../core/lists'
import { moveRows } from '../../core/queueView'
import { useRef, useState, useEffect, useLayoutEffect, useMemo, type ReactNode } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { DownloadList, DownloadActions } from './DownloadList'
import { Captions, Disc3 } from 'lucide-react'
import { useSlidingSelection } from './Interactions'
import { Layer, PopupMenu, Submenu } from './Popups'
import { TrackBadges, PlayingMark, sourceIcon } from './TrackBadges'
import { sourceName } from '../../shared/catalogue'
import { active, duration, type Entity, type Track } from '../../shared/model'
import { Icon } from './Controls'
import { Tags } from './Tags'
import { SearchPanel, programStation, searchSources, type CatalogueRequest } from './SearchPanel'
import { TrackLinks } from './TrackLinks'
import { firstParty, lyricSources } from '../../shared/sources'
import { Comments } from './Comments'
import {relatedTerm,videoParent} from '../../shared/related'
import { canComment } from '../../shared/comments'
import { canDownload } from '../../shared/download'
import { Discover } from './Discover'
import './discover.css'
import { api } from './audio'
import { Btn, type Shared } from './App'
import fallback from '../../../resources/icon/brand/cover.svg'
type FavoriteKind = 'song' | 'mv' | Entity['kind']
const favoriteTabs: [FavoriteKind, string, string][] = [
  ['song', '歌曲', 'Songs'],
  ['mv', 'MV', 'Videos'],
  ['playlist', '歌单', 'Playlists'],
  ['album', '专辑', 'Albums'],
  ['artist', '歌手', 'Artists'],
  ['rank', '榜单', 'Charts'],
  ['radio', '电台', 'Radio'],
  ['user', '用户', 'Users']
]
function canPlay(track?: Track) {
  return (
    !!track &&
    !track.restricted &&
    !(track.source === 'LZ' && track.album === '专辑') &&
    (!track.source || firstParty.includes(track.source))
  )
}
export function Library({
  s,
  en,
  send,
  set,
  open,
  playingPage,
  queueRequest
}: Shared & { playingPage: () => void; queueRequest: number }) {
  const [editing, edit] = useState<Track[]>([])
  const initialSource = (s.prefs.rememberSources && s.sourceMemory.music) || s.prefs.defaultSource
  const [albumId, albumPage] = useState(''),
    [kind, setKind] = useState(programStation(initialSource) ? 'programSearch' : 'music'),
    [catalogue, setCatalogue] = useState<CatalogueRequest>(),
    [catalogSource, pickCatalog] = useState(initialSource),
    [comments, setComments] = useState<Track>()
  const [page, go] = useState('local'),
    [favoriteTab, setFavoriteTab] = useState<FavoriteKind>('song'),
    [filter, find] = useState(''),
    [q, query] = useState(''),
    [source, pick] = useState(programStation(initialSource) ? 'ALL' : initialSource),
    [num, setPage] = useState(1)
  const [retrying, setRetrying] = useState(false)
  const [results, rows] = useState<Track[]>([]),
    [message, hint] = useState(''),
    [chosen, choose] = useState<number[]>([]),
    [menu, context] = useState<{ x: number; y: number; i: number } | null>(null)
  const sidebar = useSlidingSelection(page)
  const scroll = useRef<HTMLDivElement>(null),
    returnTo = useRef<{ y: number; index: number } | null>(null),
    input = useRef<HTMLInputElement>(null),
    request = useRef(0),
    anchor = useRef(0)
  const cn = (a: string, b: string) => (en ? b : a)
  const nav: [string, string, ReactNode][] = [
    ['local', cn('本地音乐', 'Local music'), <Icon name="local" />],
    ['liked', cn('我的收藏', 'Favorites'), <Icon name="favorite" />],
    ['history', cn('播放历史', 'History'), <Icon name="history" />],
    ['queue', cn('播放队列', 'Play queue'), <Icon name="queue" />],
    ['downloads', cn('下载管理', 'Downloads'), <Icon name="downloads" />],
    ['search', cn('搜索', 'Search'), <Search />],
    ['discover', cn('推荐', 'Discover'), <Compass />]
  ]
  const list = s.lists.find((x) => x.id === page),
    title = nav.find((x) => x[0] === page)?.[1] || list?.title
  const queue = page === 'queue',
    online = page === 'search',
    catalogSearch = online && kind !== 'music',
    showingDetail = online && !!catalogue,
    download = page === 'downloads',
    p = s.prefs
  const liked = useMemo(() => new Set(s.lists.find((l) => l.id === 'liked')?.ids), [s.lists])
  const favoriteCounts = useMemo(() => {
    const counts = new Map<FavoriteKind, number>()
    const add = (key: FavoriteKind) => counts.set(key, (counts.get(key) || 0) + 1)
    for (const id of liked) add(s.tracks[id]?.video ? 'mv' : 'song')
    for (const t of s.favorites) add(t.kind)
    return counts
  }, [liked, s.favorites, s.tracks])
  const saved = page === 'liked' && favoriteTab !== 'song'
  function change(id: string) {
    if (id === 'liked' && page !== id)
      setFavoriteTab(favoriteTabs.find(([k]) => favoriteCounts.has(k))?.[0] || 'song')
    albumPage('')
    if (page !== id && kind === 'music') {
      returnTo.current = null
      setCatalogue(undefined)
    }
    go(id)
    choose([])
    find('')
    context(null)
    scroll.current?.scrollTo(0, 0)
  }
  useEffect(() => {
    if (queueRequest) change('queue')
  }, [queueRequest])
  const tracks = useMemo(() => {
    const ids = list?.ids || (queue ? s.queue.map((e) => e.id) : page === 'history' ? s.history : [])
    const values = online
      ? results
      : ids.map((id) => s.tracks[id]).filter((t) => t && (page !== 'liked' || !t.video))
    const filtered = values
      .map((t, i) => ({ t, i }))
      .filter(
        ({ t }) =>
          queue ||
          [t.title, t.artist, t.album].join(' ').toLocaleLowerCase().includes(filter.toLocaleLowerCase())
      )
    if (list && p.sort) {
      const compare = compareTracks(p.sort, p.desc)
      filtered.sort((a, b) => compare(a.t, b.t))
    }
    return filtered
  }, [page, s.tracks, list, queue, s.queue, s.history, results, p.sort, p.desc, filter, online])
  const v = useVirtualizer({
    count: tracks.length,
    scrollPaddingEnd: 135,
    getScrollElement: () => scroll.current,
    estimateSize: () => (p.compact ? 46 : 64),
    overscan: 8
  })
  useEffect(() => {
    v.measure()
  }, [p.compact, v])
  useLayoutEffect(() => {
    if (!online || catalogue || !returnTo.current || !scroll.current) return
    const { y, index } = returnTo.current
    returnTo.current = null
    scroll.current.scrollTop = y
    requestAnimationFrame(() =>
      scroll.current
        ?.querySelector<HTMLElement>('[data-row="' + index + '"]')
        ?.focus({ preventScroll: true })
    )
  }, [online, catalogue])
  useEffect(() => {
    if (!title) change('local')
  }, [title])
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if (
        page === 'discover' ||
        document.querySelector('.popup-layer:not([inert]) > .backdrop,.popup-menu') ||
        document.querySelector('.library-wrap[hidden]')
      )
        return
      if (e.ctrlKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        input.current?.focus()
      }
      if (saved || showingDetail) return
      if (e.key === 'Escape') {
        if (menu) context(null)
        else if (chosen.length) choose([])
        else find('')
      }
      if (e.target instanceof HTMLInputElement) return
      if (e.ctrlKey && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        choose(tracks.map((_, i) => i))
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [tracks, chosen, menu, page, saved, showingDetail])
  useEffect(() => {
    const program = programStation(initialSource)
    if (!program) pick(initialSource)
    if (kind !== 'music' && kind !== 'programSearch') return
    const nextKind = program ? 'programSearch' : 'music'
    if (nextKind === kind && initialSource === (program ? catalogSource : source)) return
    if (program) pickCatalog(initialSource)
    setKind(nextKind)
    clearResults()
  }, [p.defaultSource, p.rememberSources])
  function play(i: number, doubleClick = false) {
    const row = tracks[i]?.t
    if (row?.source === 'LZ' && row.album === '专辑') {
      albumPage(row.resourceId || '')
      go('discover')
      return
    }
    if (row?.source && (row.restricted || !firstParty.includes(row.source))) {
      send({ type: 'sourcePage', id: row.id })
      return
    }
    if (queue) {
      const item = s.queue[tracks[i]?.i]
      if (item) send({ type: 'select', id: item.key })
    } else {
      const valid = (row: (typeof tracks)[number]) => canPlay(row.t)
      send({
        type: 'play',
        doubleClick,
        ids: tracks.filter(valid).map((x) => x.t.id),
        index: tracks.slice(0, i).filter(valid).length
      })
    }
    if (tracks[i]?.t.video) playingPage()
  }
  function clearResults() {
    returnTo.current = null
    setRetrying(false)
    request.current++
    rows([])
    choose([])
    setCatalogue(undefined)
    setPage(1)
    hint('')
    context(null)
  }
  function changeKind(key: string, quick = false) {
    if (key === kind) return
    const options = searchSources(key)
    const remembered = p.rememberSources && s.sourceMemory[key]
    const prior = kind === 'music' ? source : catalogSource
    const preferred = key === 'music' ? source : remembered
    const next =
      !quick && preferred && options.includes(preferred)
        ? preferred
        : options.includes(prior)
          ? prior
          : options[0]
    if (key === 'music') pick(next)
    else pickCatalog(next)
    clearResults()
    setKind(key)
    if (!quick) input.current?.focus()
    if (quick && q.trim() && (catalogue || results.length || message)) void search(q.trim(), 1, next, key)
  }
  function changeSource(key: string) {
    const mode = kind === 'music' && programStation(key) ? 'programSearch' : kind
    clearResults()
    setKind(mode)
    if (mode === 'music') pick(key)
    else pickCatalog(key)
    if (p.rememberSources) send({ type: 'rememberSource', id: mode, name: key })
    if (q.trim() || (mode === 'music' && ['LZ', 'FA'].includes(key))) void search(q.trim(), 1, key, mode)
  }
  async function retrySite(site: string) {
    if (!site || source !== 'ALL' || !s.partial.includes(site) || retrying) return
    const token = ++request.current
    setRetrying(true)
    hint(cn('正在重试 ', 'Retrying ') + site)
    try {
      const restored = await api.search(q, site, num, true)
      if (token !== request.current) return
      rows((current) => [...current, ...restored])
      hint(restored.length ? '' : site + cn(' 没有匹配结果', ' returned no matches'))
    } catch {
      if (token === request.current)
        hint(site + cn(' 仍不可用，可再次重试', ' remains unavailable. Try again.'))
    } finally {
      if (token === request.current) setRetrying(false)
    }
  }
  async function search(term: string, n = 1, src = kind === 'music' ? source : catalogSource, mode = kind) {
    setRetrying(false)
    if (mode !== 'music') {
      if (term.trim()) {
        query(term)
        setCatalogue({ kind: mode, term, source: src, id: ++request.current })
      }
      return
    }
    if (!term.trim() && !['LZ', 'FA'].includes(src)) return
    returnTo.current = null
    setCatalogue(undefined)
    const token = ++request.current
    setRetrying(true)
    hint(cn('搜索中…', 'Searching…'))
    query(term)
    choose([])
    try {
      const items = await api.search(term || src, src, n)
      if (token !== request.current) return
      if (!items.length) {
        if (n === 1) rows([])
        hint(cn('没有更多结果', 'No more results'))
        return
      }
      hint('')
      rows(items)
      setPage(n)
      scroll.current?.scrollTo(0, 0)
    } catch (e) {
      if (token !== request.current) return
      if (n === 1) rows([])
      const messages: Record<string, string> = {
        timeout: cn('请求超时，请重试', 'Request timed out'),
        restricted: cn('平台限制访问，请在原站查看', 'Access restricted. Check the original site.'),
        certificate: cn('来源证书验证失败，连接已停止', 'Source certificate validation failed'),
        limited: cn('请求过于频繁，请稍后重试', 'Rate limited. Try later.'),
        offline: cn('平台接口已下线或地址失效', 'Endpoint unavailable'),
        format: cn('暂时无法解析平台响应', 'Unexpected response format')
      }
      hint(
        messages[/search-(\w+)/.exec(String(e))?.[1] || ''] ||
          cn('音源暂时无法访问，请重试', 'Source unavailable. Try again.')
      )
    } finally {
      if (token === request.current) setRetrying(false)
    }
  }
  function locate(index: number) {
    if (index < 0) return
    choose([index])
    anchor.current = index
    v.scrollToIndex(index, { align: 'center' })
  }
  function nextMatch(value: string, after = -1) {
    if (!value.trim()) return
    const matches = tracks
      .map(({ t }, i) =>
        [t.title, t.artist, t.album]
          .join(' ')
          .toLocaleLowerCase()
          .includes(value.trim().toLocaleLowerCase())
          ? i
          : -1
      )
      .filter((i) => i >= 0)
    if (matches.length) locate(matches.find((i) => i > after) ?? matches[0])
    else choose([])
  }
  const selected = chosen.filter((i) => tracks[i]),
    ids = selected.map((i) => tracks[i].t.id)
  const editList = (action: ListEdit['action'], positions?: number[], target?: number) => {
    if (!list) return
    send({ type: 'listEdit', id: list.id, action, snapshot: list.ids, positions, target })
    choose([])
    context(null)
  }
  const action = (type: 'append' | 'insert' | 'like' | 'remove' | 'unqueue' | 'addTo', target = page) => {
    if (type === 'remove' && list)
      return editList(
        'remove',
        selected.map((i) => tracks[i].i)
      )
    send({
      type,
      ids: type === 'unqueue' ? selected.map((i) => s.queue[tracks[i].i].key) : ids,
      list: target
    })
    context(null)
    choose([])
  }
  const songList = !!list && !saved
  const localSelection = songList && selected.some((i) => !tracks[i].t.source)
  const current = active(s)
  const add = (
    <>
      <button className="pill primary" onClick={() => send({ type: 'files', list: page })}>
        <Icon name="file" />
        {cn('添加歌曲文件', 'Add files')}
      </button>
      <button className="pill" onClick={() => send({ type: 'folder', list: page })}>
        <Icon name="folder" />
        {cn('添加文件夹', 'Add folder')}
      </button>
    </>
  )
  return (
    <div className="library" data-import-list={songList ? page : undefined}>
      <aside ref={sidebar} className="sliding">
        <i className="slide-mark" aria-hidden="true" />
        <div className="caption">{cn('我的音乐', 'LIBRARY')}</div>
        {nav.map(([id, name, icon], i) => (
          <div key={id}>
            {i === 5 && <div className="caption">{cn('在线音乐', 'ONLINE')}</div>}
            <button
              aria-current={id === page ? 'page' : undefined}
              aria-label={id === 'liked' ? name : undefined}
              className={'nav ' + (id === page ? 'selected' : '')}
              onClick={() => change(id)}
            >
              {icon}
              {name}
              {id === 'liked' && liked.size + s.favorites.length > 0 && (
                <small>{liked.size + s.favorites.length}</small>
              )}
            </button>
          </div>
        ))}
        <div className="caption row">
          {cn('我的歌单', 'PLAYLISTS')}
          <div className="grow" />
          <Btn title={cn('新建歌单', 'New playlist')} click={() => open('create')}>
            <Icon name="create" />
          </Btn>
        </div>
        {s.lists.slice(2).map((l) => {
          const count = l.ids.length
          const description = en ? count + (count === 1 ? ' track' : ' tracks') : count + ' 首'
          return (
            <button
              className={'nav playlist-nav' + (l.id === page ? ' selected' : '')}
              key={l.id}
              aria-label={l.title}
              aria-description={description}
              data-tip={l.title + ' · ' + description}
              aria-current={l.id === page ? 'page' : undefined}
              onClick={() => change(l.id)}
            >
              <Icon name="collectionFolder" />
              <span>{l.title}</span>
              <small>{count}</small>
            </button>
          )
        })}
      </aside>
      <section
        className={
          'content' +
          (online
            ? ' search-page'
            : page === 'discover'
              ? ' discover-page'
              : page === 'liked'
                ? ' favorites-page'
                : '')
        }
      >
        {online && (
          <SearchPanel
            s={s}
            en={en}
            send={send}
            input={input}
            kind={kind}
            q={q}
            source={catalogSearch ? catalogSource : source}
            hasResults={!!(catalogue || results.length || message)}
            changeKind={changeKind}
            changeSource={changeSource}
            edit={(text) => {
              query(text)
              clearResults()
            }}
            submit={(text) => void search(text)}
          />
        )}
        {page === 'discover' ? (
          <Discover
            open={open}
            s={s}
            send={send}
            en={en}
            album={albumId}
            playingPage={playingPage}
            back={() => change(albumId ? 'search' : 'local')}
          />
        ) : catalogSearch || showingDetail ? (
          catalogue && (
            <Discover
              open={open}
              key={catalogue.id}
              s={s}
              send={send}
              en={en}
              playingPage={playingPage}
              request={catalogue}
              back={catalogSearch ? clearResults : () => setCatalogue(undefined)}
            />
          )
        ) : (
          <>
            {!online && (
              <div className="row heading">
                <h1>{title}</h1>
                <span className="count">
                  {page === 'liked'
                    ? liked.size + s.favorites.length
                    : download
                      ? s.jobs.length
                      : tracks.length}
                </span>
                <div className="grow" />
                {list && page !== 'local' && page !== 'liked' && (
                  <Btn title={cn('管理歌单', 'Edit playlist')} click={() => open('rename:' + page)}>
                    <Icon name="more" />
                  </Btn>
                )}
                {download ? (
                  <DownloadActions s={s} en={en} send={send} />
                ) : (
                  <div className="filter">
                    <Icon name="search" />
                    <input
                      ref={input}
                      placeholder={
                        queue
                          ? cn('查找队列 · 回车下一个', 'Find in queue · Enter for next')
                          : cn('搜索列表', saved ? 'Filter favorites' : 'Filter tracks')
                      }
                      value={filter}
                      onChange={(e) => {
                        choose([])
                        find(e.target.value)
                        if (queue) nextMatch(e.target.value)
                      }}
                      onKeyDown={(e) => {
                        if (!e.nativeEvent.isComposing && queue && e.key === 'Enter')
                          nextMatch(filter, chosen[0] ?? -1)
                      }}
                    />
                    {filter && (
                      <Btn
                        title={cn('清除输入', 'Clear input')}
                        click={() => {
                          find('')
                          choose([])
                          input.current?.focus()
                        }}
                      >
                        <Icon name="close" />
                      </Btn>
                    )}
                  </div>
                )}
              </div>
            )}
            {page === 'liked' && (
              <nav className="browse-nav favorite-tabs" aria-label={cn('收藏分类', 'Favorite categories')}>
                {favoriteTabs.map(([key, zh, english]) => (
                  <button
                    key={key}
                    aria-current={favoriteTab === key ? 'page' : undefined}
                    aria-label={cn(zh, english)}
                    onClick={() => {
                      if (favoriteTab === key) return
                      choose([])
                      context(null)
                      find('')
                      setFavoriteTab(key)
                    }}
                  >
                    {cn(zh, english)}
                    <small>{favoriteCounts.get(key) || 0}</small>
                  </button>
                ))}
              </nav>
            )}
            {saved ? (
              <Discover
                open={open}
                key={favoriteTab}
                s={s}
                send={send}
                en={en}
                playingPage={playingPage}
                saved={{ kind: favoriteTab, filter, find }}
                back={() => setFavoriteTab('song')}
              />
            ) : download ? (
              <DownloadList s={s} en={en} send={send} />
            ) : (
              <>
                {!!(tracks.length || filter || queue) && (
                  <div className="row toolbar">
                    {ids.length ? (
                      <>
                        <button
                          className="pill primary"
                          disabled={!ids.some((id) => canPlay(s.tracks[id]))}
                          onClick={() =>
                            send({
                              type: 'play',
                              ids: ids.filter((id) => canPlay(s.tracks[id]))
                            })
                          }
                        >
                          <Icon name="play" />
                          {cn('播放所选', 'Play')} · {ids.length}
                        </button>
                        <Btn title={cn('追加到队尾', 'Append')} click={() => action('append')}>
                          <Icon name="append" />
                        </Btn>
                        <Btn title={cn('切换收藏', 'Toggle favorite')} click={() => action('like')}>
                          <Icon name="favorite" />
                        </Btn>
                        {!online && (
                          <Btn
                            title={cn('移除', 'Remove')}
                            click={() => action(queue ? 'unqueue' : 'remove')}
                          >
                            <Icon name="remove" />
                          </Btn>
                        )}
                        <button className="pill" onClick={() => choose([])}>
                          <Icon name="clearSelection" />
                          {cn('取消选择', 'Cancel')}
                        </button>
                      </>
                    ) : (
                      <>
                        <button className="pill primary" disabled={!tracks.length} onClick={() => play(0)}>
                          <Icon name="playAll" />
                          {filter
                            ? cn('播放筛选结果', 'Play results') + ' · ' + tracks.length
                            : cn('播放全部', 'Play all')}
                        </button>
                        {songList && add}
                        {songList && (
                          <Btn
                            title={cn('检查本地文件', 'Check local files')}
                            click={() => send({ type: 'checkFiles', list: page })}
                          >
                            <Icon name="refresh" />
                          </Btn>
                        )}
                        {current && (
                          <Btn
                            title={cn('定位当前曲目', 'Locate current track')}
                            click={() =>
                              locate(
                                tracks.findIndex(({ t, i }) =>
                                  queue ? s.queue[i]?.key === s.current : t.id === current.id
                                )
                              )
                            }
                          >
                            <Icon name="findTrack" />
                          </Btn>
                        )}
                        {queue && (
                          <>
                            <button
                              className="pill"
                              disabled={!!filter}
                              onClick={() => send({ type: 'dedupe' })}
                            >
                              <Icon name="deduplicate" />
                              {cn('去重', 'Deduplicate')}
                            </button>
                            <button
                              className="pill"
                              disabled={!!filter}
                              onClick={() => send({ type: 'reverse' })}
                            >
                              <Icon name="reverse" />
                              {cn('倒序', 'Reverse')}
                            </button>
                            <Btn title="Undo" disabled={!s.canUndo} click={() => send({ type: 'undo' })}>
                              <Icon name="back" />
                            </Btn>
                          </>
                        )}
                        <div className="grow" />
                        {(queue || page === 'history') && (
                          <Btn
                            title={cn('清空', 'Clear')}
                            disabled={!!filter}
                            click={() => send({ type: queue ? 'clear' : 'clearHistory' })}
                          >
                            <Icon name="clear" />
                          </Btn>
                        )}
                        {list && (
                          <>
                            <select
                              aria-label={cn('歌曲排序', 'Sort tracks')}
                              value={p.sort}
                              disabled={!!filter}
                              onChange={(e) => set({ sort: e.target.value })}
                            >
                              <option value="">{cn('默认顺序', 'Default')}</option>
                              {sorts.map(([key, , zh, eng]) => (
                                <option key={key} value={key}>
                                  {cn(zh, eng)}
                                </option>
                              ))}
                            </select>
                            <Btn
                              title={
                                p.desc
                                  ? cn('改为升序', 'Sort ascending')
                                  : cn('改为降序', 'Sort descending')
                              }
                              disabled={!p.sort || !!filter}
                              click={() => set({ desc: !p.desc })}
                            >
                              <Icon name="sort" />
                            </Btn>
                            <select
                              value=""
                              aria-label={cn('歌单操作', 'Playlist actions')}
                              onChange={(e) => {
                                const action = e.target.value
                                if (action === 'missing')
                                  choose(tracks.flatMap(({ t }, i) => (t.missing ? [i] : [])))
                                else if (action === 'refresh')
                                  send({ type: 'refreshTracks', items: tracks.map(({ t }) => t.id) })
                                else if (
                                  action === 'reverse' ||
                                  action === 'dedupe' ||
                                  action === 'clear' ||
                                  action === 'sort'
                                )
                                  editList(action)
                              }}
                            >
                              <option value="" disabled>
                                {cn('更多', 'More')}
                              </option>
                              <option value="sort" disabled={!!filter || !p.sort}>
                                {cn('保存当前排序', 'Save current order')}
                              </option>
                              <option value="reverse" disabled={!!filter}>
                                {cn('倒序', 'Reverse')}
                              </option>
                              <option value="dedupe" disabled={!!filter}>
                                {cn('移除重复项', 'Remove duplicates')}
                              </option>
                              <option value="refresh" disabled={!tracks.some(({ t }) => !t.source)}>
                                {cn('重新读取标签', 'Reload tags')}
                              </option>
                              <option value="missing" disabled={!tracks.some(({ t }) => t.missing)}>
                                {cn('选中失效文件', 'Select missing files')}
                              </option>
                              <option value="clear" disabled={!!filter}>
                                {cn('清空歌单', 'Clear playlist')}
                              </option>
                            </select>
                          </>
                        )}
                        {online && (
                          <>
                            <Btn
                              title="Previous"
                              disabled={num === 1}
                              click={() => void search(q, num - 1)}
                            >
                              <Icon name="pagePrevious" />
                            </Btn>
                            {num}
                            <Btn title="Next" click={() => void search(q, num + 1)}>
                              <Icon name="pageNext" />
                            </Btn>
                          </>
                        )}
                      </>
                    )}
                  </div>
                )}
                {online && source === 'ALL' && results.length > 0 && !!s.partial.length && (
                  <select
                    aria-label={cn('单独重试', 'Retry source')}
                    className="partial-retry"
                    value=""
                    disabled={retrying}
                    onChange={(e) => void retrySite(e.target.value)}
                  >
                    <option disabled value="">
                      {cn('重试未响应的音源', 'Retry unavailable sources')} · {s.partial.length}
                    </option>
                    {s.partial.map((k) => (
                      <option key={k} value={k} className="source-option" style={sourceIcon(k)}>
                        {sourceName(k)}
                      </option>
                    ))}
                  </select>
                )}
                {online && message && (
                  <span className="search-status" role="status">
                    {message}
                  </span>
                )}
                {!tracks.length ? (
                  online ? null : (
                    <div className="empty">
                      <div className="discArt">
                        <div>
                          <Disc3 />
                        </div>
                      </div>
                      <h2>
                        {songList && !filter
                          ? cn('把喜欢的音乐带进来', 'Bring your music in')
                          : cn('这里还没有歌曲', 'No tracks here')}
                      </h2>
                      <p>
                        {songList && !filter
                          ? cn(
                              '将歌曲或文件夹拖到这里，也可以从电脑中选择',
                              'Drop files or folders here, or select them below'
                            )
                          : filter
                            ? cn('尝试其他关键词', 'Try another keyword')
                            : cn('从本地音乐或推荐页添加歌曲', 'Add songs from your library or Discover')}
                      </p>
                      {songList && !filter && (
                        <>
                          <div className="row">{add}</div>
                          <button className="link" onClick={() => open('guide')}>
                            {cn('首次使用指南', 'Quick start')}
                          </button>
                        </>
                      )}
                    </div>
                  )
                ) : (
                  <>
                    <div className="track titles">
                      <span>#</span>
                      <span>{cn('歌曲', 'Track')}</span>
                      <span>{cn('歌手', 'Artist')}</span>
                      <span>{cn('专辑', 'Album')}</span>
                      <span />
                      {cn('时长', 'Time')}
                    </div>
                    <div className="scroll" ref={scroll}>
                      <div style={{ height: v.getTotalSize(), position: 'relative' }}>
                        {v.getVirtualItems().map((item) => {
                          const i = item.index,
                            { t, i: at } = tracks[i]
                          const on = queue ? s.queue[at]?.key === s.current : t.id === current?.id
                          return (
                            <div
                              key={item.key}
                              className={
                                'track item ' +
                                (on ? 'current ' : '') +
                                (chosen.includes(i) ? 'selected' : '')
                              }
                              data-track={t.title}
                              data-row={i}
                              aria-current={on ? 'true' : undefined}
                              style={{ transform: 'translateY(' + item.start + 'px)', height: item.size }}
                              tabIndex={0}
                              draggable={(queue || (!!list && !p.sort)) && !filter}
                              onDragStart={(e) =>
                                e.dataTransfer.setData('application/x-lightmusic-row', String(i))
                              }
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={(e) => {
                                if (filter || (!queue && (!list || p.sort))) return
                                const from = e.dataTransfer.getData('application/x-lightmusic-row')
                                if (!/^\d+$/.test(from) || +from >= tracks.length) return
                                e.stopPropagation()
                                e.preventDefault()
                                const positions = selected.includes(+from) ? selected : [+from]
                                if (list) return editList('move', positions, i)
                                const keys = s.queue.map((x) => x.key)
                                send({
                                  type: 'reorder',
                                  ids: moveRows(
                                    keys,
                                    positions.map((j) => keys[j]),
                                    keys[i]
                                  )
                                })
                                choose([])
                              }}
                              onKeyDown={(e) => {
                                if (e.target !== e.currentTarget) return
                                if (e.key === 'Enter') play(i)
                                if (
                                  e.key === 'ArrowDown' ||
                                  e.key === 'ArrowUp' ||
                                  e.key === 'Home' ||
                                  e.key === 'End'
                                ) {
                                  e.preventDefault()
                                  e.stopPropagation()
                                  const to =
                                    e.key === 'Home'
                                      ? 0
                                      : e.key === 'End'
                                        ? tracks.length - 1
                                        : Math.min(
                                            tracks.length - 1,
                                            Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1))
                                          )
                                  if (!e.shiftKey) anchor.current = to
                                  const from = Math.min(anchor.current, to)
                                  choose(
                                    Array.from(
                                      { length: Math.abs(anchor.current - to) + 1 },
                                      (_, n) => n + from
                                    )
                                  )
                                  v.scrollToIndex(to, { align: 'auto' })
                                  requestAnimationFrame(() =>
                                    scroll.current
                                      ?.querySelector<HTMLElement>('[data-row="' + to + '"]')
                                      ?.focus({ preventScroll: true })
                                  )
                                }
                                if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
                                  e.preventDefault()
                                  const r = e.currentTarget.getBoundingClientRect()
                                  if (!chosen.includes(i)) choose([i])
                                  context({ x: r.left + 42, y: r.top + r.height / 2, i })
                                }
                              }}
                              onDoubleClick={(e) => {
                                if (!(e.target as Element).closest('button')) play(i, true)
                              }}
                              onClick={(e) => {
                                if ((e.target as Element).closest('button')) return
                                if (e.shiftKey)
                                  choose(
                                    tracks
                                      .map((_, j) => j)
                                      .filter(
                                        (j) =>
                                          j >= Math.min(anchor.current, i) &&
                                          j <= Math.max(anchor.current, i)
                                      )
                                  )
                                else {
                                  anchor.current = i
                                  choose(
                                    e.ctrlKey
                                      ? chosen.includes(i)
                                        ? chosen.filter((j) => j !== i)
                                        : [...chosen, i]
                                      : [i]
                                  )
                                }
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault()
                                if (!chosen.includes(i)) choose([i])
                                e.currentTarget.focus({ preventScroll: true })
                                context({ x: e.clientX, y: e.clientY, i })
                              }}
                            >
                              <button
                                className="number"
                                aria-label={cn('播放 ', 'Play ') + t.title}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  play(i)
                                }}
                              >
                                {on ? (
                                  <PlayingMark playing={s.playing} />
                                ) : (
                                  <span>{chosen.includes(i) ? <Icon name="apply" /> : i + 1}</span>
                                )}
                                <Icon name="play" cls="hoverPlay" />
                              </button>
                              <div className="trackTitle">
                                <img
                                  src={t.cover || fallback}
                                  onError={(e) => {
                                    if (e.currentTarget.getAttribute('src') !== fallback)
                                      e.currentTarget.src = fallback
                                  }}
                                />
                                <div>
                                  <strong data-tip={t.title}>{t.title}</strong>
                                  <TrackBadges
                                    track={t}
                                    quality={on ? s.actualQuality : undefined}
                                    en={en}
                                  />
                                </div>
                              </div>
                              {online ? (
                                <TrackLinks
                                  track={t}
                                  en={en}
                                  columns
                                  navigate={(target) => {
                                    returnTo.current = { y: scroll.current?.scrollTop || 0, index: i }
                                    setCatalogue({ ...target, id: ++request.current })
                                    setRetrying(false)
                                    context(null)
                                  }}
                                />
                              ) : (
                                <>
                                  <span data-tip={t.artist}>{t.artist || '—'}</span>
                                  <span data-tip={t.album}>{t.album || '—'}</span>
                                </>
                              )}
                              <button
                                className="favorite"
                                aria-label="Favorite"
                                aria-pressed={liked.has(t.id)}
                                data-tip={liked.has(t.id) ? cn('取消收藏', 'Unlike') : cn('收藏', 'Like')}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  send({ type: 'like', ids: [t.id] })
                                }}
                              >
                                <Icon
                                  name={liked.has(t.id) ? 'favorited' : 'favorite'}
                                  cls={liked.has(t.id) ? 'on' : ''}
                                />
                              </button>
                              <small>{duration(t.duration)}</small>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  </>
                )}
              </>
            )}
          </>
        )}
      </section>
      <Layer portal>
        {comments && <Comments track={comments} close={() => setComments(undefined)} en={en} />}
      </Layer>
      <Layer portal>
        {!!editing.length && <Tags tracks={editing} send={send} close={() => edit([])} en={en} />}
      </Layer>
      {menu && tracks[menu.i] && (
        <PopupMenu
          anchor={menu}
          label={cn('歌曲操作', 'Track actions')}
          close={() => context(null)}
          cls="track-menu"
        >
          <button role="menuitem" onClick={() => play(menu.i)}>
            <Icon name="play" />
            {cn('播放', 'Play')}
          </button>
          <button role="menuitem" onClick={() => action('insert')}>
            <Icon name="playNext" />
            {cn('下一首播放', 'Play next')}
          </button>
          <button role="menuitem" onClick={() => action('append')}>
            <Icon name="append" />
            {cn('追加到队尾', 'Append')}
          </button>
          <button role="menuitem" onClick={() => action('like')}>
            <Icon name="favorite" />
            {cn('切换收藏', 'Toggle favorite')}
          </button>
          {s.lists.length > 2 && (
            <Submenu label={cn('添加到歌单', 'Add to playlist')}>
              {s.lists.slice(2).map((l) => (
                <button role="menuitem" key={l.id} title={l.title} onClick={() => action('addTo', l.id)}>
                  <Icon name="collectionFolder" />
                  <span>{l.title}</span>
                </button>
              ))}
            </Submenu>
          )}
          <hr />
          {!tracks[menu.i].t.source && !tracks[menu.i].t.video && (
            <button
              role="menuitem"
              onClick={() => edit(selected.map((i) => tracks[i].t).filter((t) => !t.source && !t.video))}
            >
              <Icon name="edit" />
              {cn('编辑文件标签', 'Edit file tags')}
            </button>
          )}
          {!tracks[menu.i].t.video && (
            <button role="menuitem" onClick={() => open('mv:' + tracks[menu.i].t.id)}>
              <Video />
              {cn('查找 MV', 'Find music videos')}
            </button>
          )}
          {supportsSheets(tracks[menu.i].t) && (
            <button role="menuitem" onClick={() => open('sheets:' + tracks[menu.i].t.id)}>
              <Music2 />
              {cn('查看曲谱', 'Sheet music')}
            </button>
          )}
          {tracks[menu.i].t.source ? (
            <>
              {online && (['related','partsId'] as const).map(kind=>{
                const track=tracks[menu.i].t
                const term=kind==='partsId'?videoParent(track):relatedTerm(track)
                const name=kind==='partsId'?cn('视频分集','Video parts'):cn('相关推荐','Related')
                return term&&track.source?<button role="menuitem" key={kind} onClick={()=>{
                  returnTo.current={y:scroll.current?.scrollTop||0,index:menu.i}
                  setCatalogue({kind,term,source:track.source!,name:name+' · '+track.title,id:++request.current})
                  setRetrying(false)
                  context(null)
                }}><Icon name="append"/>{name}</button>:null
              })}
              {canComment(tracks[menu.i].t) && (
                <button role="menuitem" onClick={() => setComments(tracks[menu.i].t)}>
                  <Icon name="comment" />
                  {cn(tracks[menu.i].t.video ? '视频评论' : '歌曲评论', 'Comments')}
                </button>
              )}
              {tracks[menu.i].t.source && (
                <button
                  role="menuitem"
                  onClick={() => send({ type: 'sourcePage', id: tracks[menu.i].t.id })}
                >
                  <Icon name="external" />
                  {cn('打开来源网页', 'Open original page')}
                </button>
              )}
              {ids.some((id) => canDownload(s.tracks[id])) && (
                <button
                  role="menuitem"
                  onClick={() =>
                    ids
                      .filter((id) => canDownload(s.tracks[id]))
                      .forEach((id) => send({ type: 'download', id }))
                  }
                >
                  <Icon name="download" />
                  {tracks[menu.i].t.video ? cn('下载视频', 'Download video') : cn('下载歌曲', 'Download')}
                </button>
              )}
              {ids.some(
                (id) => !s.tracks[id]?.video && lyricSources.includes(s.tracks[id]?.source || '')
              ) && (
                <button
                  role="menuitem"
                  onClick={() =>
                    ids
                      .filter(
                        (id) => !s.tracks[id]?.video && lyricSources.includes(s.tracks[id]?.source || '')
                      )
                      .forEach((id) => send({ type: 'downloadLyric', id }))
                  }
                >
                  <Captions />
                  {cn('仅下载歌词', 'Lyrics only')}
                </button>
              )}
            </>
          ) : (
            <button role="menuitem" onClick={() => send({ type: 'reveal', id: tracks[menu.i].t.id })}>
              <Icon name="locateFile" />
              {cn('打开所在位置', 'Show in folder')}
            </button>
          )}
          {!online && (
            <button role="menuitem" onClick={() => action(queue ? 'unqueue' : 'remove')}>
              <Icon name="remove" />
              {cn('从列表移除', 'Remove')}
            </button>
          )}
          {localSelection && !tracks[menu.i].t.source && (
            <button role="menuitem" onClick={() => send({ type: 'refreshTracks', items: ids })}>
              <Icon name="refresh" />
              {cn('重新读取标签', 'Reload tags')}
            </button>
          )}
          {localSelection && <hr />}
          {localSelection && (
            <button
              role="menuitem"
              className="recycle"
              onClick={() => {
                send({ type: 'recycle', ids })
                context(null)
              }}
            >
              <Icon name="clear" />
              {cn('将本地文件移到回收站', 'Move local files to Recycle Bin')}
            </button>
          )}
        </PopupMenu>
      )}
    </div>
  )
}
