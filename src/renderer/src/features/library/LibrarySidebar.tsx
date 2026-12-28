import { ListViewport } from '../../ui/ListViewport'
import { listMemoryKey } from '../../../../core/browseMemory'
import { recall } from '../../ui/browseMemory'
import { DownloadAll } from '../tracks/DownloadAll'
import { compareTracks } from '../../../../core/lists'
import { useState, useEffect, type ReactNode } from 'react'
import { DownloadStatus } from './DownloadTools'
import { SlidingMark } from '../../ui/SlidingMark'
import { Choice, Submenu } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import { ListPlayback } from './ListPlayback'
import { LinkedPlaylistActions } from './PlaylistLinks'
import { Icon } from '../../ui/Controls'
import { AccountSidebar } from '../accounts/AccountNavigation'
import { useCompactLibrary, useNarrowAccount } from '../accounts/accountViewport'
import { canAttemptPlayback as canPlay } from '../../../../shared/sources'
import { Btn } from '../../ui/Btn'
import type { Shared } from '../../lib/appContract'
import type { useFavorites } from './Favorites'
import { buildFavorites, favoritePlayable, orderFavorites } from '../../../../core/favorites'
import { playlistOrder } from './playlistOrder'

export function libraryNavigation(s: Shared['s'], en: boolean) {
  const cn = (a: string, b: string) => (en ? b : a)
  const nav: [string, string, ReactNode][] = [
    ['local', cn('本地音乐', 'Local music'), <Icon name="local" />],
    ['liked', cn('我的收藏', 'Favorites'), <Icon name="likedLibrary" />],
    ['history', cn('播放历史', 'History'), <Icon name="history" />],
    ['queue', cn('播放队列', 'Play queue'), <Icon name="queue" />],
    ['downloads', cn('下载管理', 'Downloads'), <Icon name="downloads" />]
  ]
  const tabs = s.prefs
  if (tabs.annualTabEnabled) nav.push(['annual', cn('听歌报告', 'Listening report'), <Icon name="annual" />])
  nav.push(['search', cn('搜索', 'Search'), <Icon name="search" />])
  if (tabs.recommendTabEnabled) nav.push(['discover', cn('推荐', 'Discover'), <Icon name="hall" />])
  if (tabs.rankTabEnabled) nav.push(['discover:rank', cn('榜单', 'Charts'), <Icon name="charts" />])
  if (tabs.playlistTabEnabled) nav.push(['discover:hot', cn('歌单', 'Playlists'), <Icon name="playlists" />])
  if (tabs.albumTabEnabled) nav.push(['discover:newAlbum', cn('专辑', 'Albums'), <Icon name="albums" />])
  if (tabs.artistTabEnabled) nav.push(['discover:singers', cn('歌手', 'Artists'), <Icon name="artists" />])
  if (tabs.radioTabEnabled) nav.push(['discover:hotRadio', cn('电台', 'Radio'), <Icon name="radios" />])
  if (tabs.mvTabEnabled) nav.push(['discover:mvTop', 'MV', <Icon name="mvTop" />])
  if (tabs.userTabEnabled) nav.push(['find-user', cn('用户', 'Users'), <Icon name="users" />])
  return nav
}

type SidebarProps = Pick<Shared, 's' | 'en' | 'send' | 'open'> & {
  sidebar: React.RefObject<HTMLElement | null>
  account: boolean
  nav: ReturnType<typeof libraryNavigation>
  page: string
  selectedPage: string
  navigate: (id: string) => void
  liked: Set<string>
  defaultOrder: string
  fav: ReturnType<typeof useFavorites>
  openFavorite: (mode: 'recent' | 'pins') => void
  listActions?: () => ReactNode
}

export function PlaylistFiles({ s, en, send, id, count }: Pick<Shared, 's' | 'en' | 'send'> & {
  id: string
  count: number
}) {
  const cn = (a: string, b: string) => (en ? b : a)
  return <>
    <LinkedPlaylistActions list={s.lists.find(l=>l.id===id)} s={s} en={en} send={send} />
    <Choice icon="playlistFileImport" click={() => send({ type: 'playlistFile', action: 'import' })}>
      {cn('导入歌单文件', 'Import playlist file')}
    </Choice>
    <Choice icon="playlistFileExport" disabled={!count}
      click={() => send({ type: 'playlistFile', action: 'export', list: id })}>
      {cn('导出完整歌单', 'Export entire playlist')}
    </Choice>
  </>
}

export function LibrarySidebar({
  s, en, send, open, sidebar, account, nav, page, selectedPage, navigate,
  liked, defaultOrder, fav, openFavorite, listActions
}: SidebarProps) {
  const cn = (a: string, b: string) => (en ? b : a)
  const sidebarMenu = useItemMenu()
  const narrowAccount = useNarrowAccount()
  const compact = useCompactLibrary()
  const sidebarLabels = s.prefs.showTabText && !compact && !(account && narrowAccount)
  const p = s.prefs
  function navigationMenu(id: string, name: string, playlist = false) {
    return sidebarMenu.render(id, name, () => {
      const group = s.lists.find((l) => l.id === id)
      const playable = (key: string) => {
        const t = s.tracks[key]
        return t && !t.missing && (id === 'liked' ? !t.video && favoritePlayable(t) : canPlay(t))
      }
      function getIds() {
        if (id === 'liked') {
          const songs = (fav.on ? fav.all : buildFavorites(s)).filter((r) => r.kind === 'song')
          return orderFavorites(songs, s.favoriteViews?.song ?? 'manual')
            .flatMap((r) => r.track && playable(r.track.id) ? [r.track.id] : [])
        }
        const ids = group?.ids.filter(playable) ?? []
        const saved = id !== page && p.rememberSort
          ? recall('sort', listMemoryKey(id)) ?? defaultOrder
          : undefined
        const { sort, desc } = playlistOrder(saved ?? (p.sort + (p.desc ? '/desc' : '/asc')))
        if (!sort) return ids
        const compare = compareTracks(sort, desc)
        return ids.sort((a, b) => compare(s.tracks[a], s.tracks[b]))
      }
      return (
        <>
          <Choice icon="open" click={() => navigate(id)}>{cn('打开', 'Open')}</Choice>
          {group && (
            <ListPlayback
              list={id} origin={name} send={send} en={en}
              available={group.ids.some(playable)} getIds={getIds}
            />
          )}
          {group && (
            <DownloadAll en={en} send={send} name={name} getIds={() => group.ids}
              enabled={() => group.ids.some(key => !!s.tracks[key]?.source)} />
          )}
          {id === 'liked' && (
            <>
              <Choice icon="recentLikes" click={() => openFavorite('recent')}>
                {cn('最近收藏', 'Recently saved')}
              </Choice>
              <Choice icon="pinnedItems" click={() => openFavorite('pins')}>
                {cn('查看置顶', 'View pinned')}
              </Choice>
            </>
          )}
          {group && <PlaylistFiles s={s} en={en} send={send} id={id} count={group.ids.length} />}
          {(id === 'local' || playlist) && (
            <>
              <hr />
              <Choice icon="file" click={() => send({ type: 'files', list: id })}>
                {cn('添加文件', 'Add files')}
              </Choice>
              <Choice icon="addFolder" click={() => send({ type: 'folder', list: id })}>
                {cn('添加文件夹', 'Add folder')}
              </Choice>
            </>
          )}
          {id === page && listActions && (
            <Submenu icon="playlistActions" label={cn('歌单操作', 'Playlist actions')}>
              {listActions()}
            </Submenu>
          )}
          {playlist ? (
            <Choice icon="managePlaylist" click={() => open('rename:' + id)}>
              {cn('管理歌单', 'Edit playlist')}
            </Choice>
          ) : (
            <>
              <hr />
              {id === 'local' && (
                <Choice icon="librarySettings" click={() => open('settings:local')}>
                  {cn('本地曲库设置', 'Local library settings')}
                </Choice>
              )}
              <Choice icon="appearanceSettings" click={() => open('settings:query:' + cn('侧栏', 'Sidebar'))}>
                {cn('侧栏与快捷入口', 'Sidebar & shortcuts')}
              </Choice>
            </>
          )}
        </>
      )
    })
  }
  return (
    <ListViewport as="aside" en={en} ref={sidebar} className={'sliding' + (sidebarLabels ? '' : ' icons-only')}>
      <SlidingMark />
      <div className="caption">{cn('我的音乐', 'LIBRARY')}</div>
      {nav.map(([id, name, icon]) => (
        <div key={id}>
          {id === 'search' && <AccountSidebar en={en} labels={sidebarLabels} login={() => open('sourceLogin')} />}
          {id === 'search' && <div className="caption">{cn('在线音乐', 'ONLINE')}</div>}
          <button
            aria-current={!account && id === selectedPage ? 'page' : undefined}
            aria-label={name}
            data-tip={!sidebarLabels ? name : undefined}
            className={'nav ' + (!account && id === selectedPage ? 'selected' : '')}
            {...sidebarMenu.bind(id)}
            onClick={() => navigate(id)}
          >
            {navigationMenu(id, name)}
            {icon}
            {sidebarLabels && name}
            {id==='downloads'&&<DownloadStatus jobs={s.jobs} en={en} small={!sidebarLabels}/>}
            {sidebarLabels && id === 'liked' && liked.size + s.favorites.length > 0 && (
              <small>{liked.size + s.favorites.length}</small>
            )}
          </button>
        </div>
      ))}
      <div className="caption row">
        {sidebarLabels && cn('我的歌单', 'PLAYLISTS')}
        <div className="grow" />
        <Btn title={cn('新建歌单', 'New playlist')} click={() => open('create')}>
          <Icon name="newPlaylist" />
        </Btn>
      </div>
      {s.lists.slice(2).map((l) => {
        const count = l.ids.length
        const description = en ? count + (count === 1 ? ' track' : ' tracks') : count + ' 首'
        return (
          <button
            className={'nav playlist-nav' + (!account && l.id === page ? ' selected' : '')}
            key={l.id}
            aria-label={l.title}
            aria-description={description}
            data-tip={l.title + ' · ' + description}
            aria-current={!account && l.id === page ? 'page' : undefined}
            {...sidebarMenu.bind(l.id)}
            onClick={() => navigate(l.id)}
          >
            {navigationMenu(l.id, l.title, true)}
            {sidebarLabels ? (
              <>
                <Icon name="playlistFolder" />
                <span>{l.title}</span>
                <small>{count}</small>
              </>
            ) : (
              <span className="playlist-initial">{Array.from(l.title)[0]}</span>
            )}
          </button>
        )
      })}
      {p.showMotto&&sidebarLabels&&<SidebarMotto en={en}/>}
    </ListViewport>
  )
}

function SidebarMotto({ en }: { en: boolean }) {
  const [text, show] = useState('')
  const [revision, reload] = useState(0)
  const [busy, wait] = useState(true)
  useEffect(() => {
    let live = true
    wait(true)
    void window.light
      .send({ type: 'motto' })
      .then((v) => {
        if (live && v) show(v)
      })
      .finally(() => {
        if (live) wait(false)
      })
    return () => {
      live = false
    }
  }, [revision])
  return (
    <section
      className="sidebar-motto"
      style={{
        padding: '14px 10px',
        color: 'var(--muted)',
        fontSize: 12,
        lineHeight: 1.6,
        overflowWrap: 'anywhere'
      }}
    >
      <div>{text || (busy ? '…' : en ? 'Quote unavailable' : '一言暂不可用')}</div>
      <div className="row">
        <Btn title={en ? 'Next quote' : '下一条格言'} disabled={busy} click={() => reload((i) => i + 1)}>
          <Icon name="nextMotto" size={15} />
        </Btn>
      </div>
    </section>
  )
}
