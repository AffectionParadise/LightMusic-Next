import { ResourceMenu } from '../../ui/ResourceTools'
import { TrackShortcuts, SelectionDownloads } from '../tracks/TrackShortcuts'
import { supportsSheets } from '../../../../shared/sheets'
import { PopupMenu, Submenu } from '../../ui/Popups'
import type { Track } from '../../../../shared/model'
import { Icon } from '../../ui/Controls'
import { relatedTerm, songVideoTerm, videoParent } from '../../../../shared/related'
import { Btn } from '../../ui/Btn'
import type { Shared } from '../../lib/appContract'
import { FavoritePinChoice, useFavorites } from './Favorites'
import type { MusicState } from './useMusic'
import type { LibrarySearch } from './useLibrarySearch'
import type { LibraryRows } from './useLibraryRows'

type SelectionProps = Pick<Shared, 's' | 'send' | 'en'> & {
  rows: LibraryRows
  local: boolean
  online: boolean
  music: MusicState
  title?: string
}

export function SelectionTools({ s, en, send, rows, local, online, music, title }: SelectionProps) {
  const cn = (a: string, b: string) => (en ? b : a)
  const { ids, action, available, allLiked, clearSelection, invert, likeIcon, playable } = rows
  const playSelection = cn('播放所选', 'Play') + ' · ' + ids.length
  const cancelSelection = cn('取消选择', 'Cancel')
  return (
    <>
      <button
        className="pill primary"
        data-count={online ? ids.length : undefined}
        aria-label={online ? playSelection : undefined}
        data-tip={online ? playSelection : undefined}
        disabled={!ids.some((id) => available(s.tracks[id]))}
        onClick={() =>
          send({
            type: 'play',
            ids: playable(),
            list: local ? 'local' : undefined,
            origin: local ? (music.rule?.name || music.current?.name || title)?.slice(0, 180) : undefined
          })
        }
      >
        <Icon name="playSelection" />
        <span>{playSelection}</span>
      </button>
      <Btn
        title={
          s.prefs.queuePlacement === 'insert' ? cn('下一首播放', 'Play next') : cn('追加到队尾', 'Append')
        }
        click={() => action(s.prefs.queuePlacement === 'insert' ? 'insert' : 'append')}
      >
        <Icon name={s.prefs.queuePlacement === 'insert' ? 'playNext' : 'append'} />
      </Btn>
      {local && (
        <Btn title={cn('音乐资料与维护', 'Details and library care')} click={() => music.show('details')}>
          <Icon name="musicDetails" />
        </Btn>
      )}
      <Btn
        pressed={allLiked}
        title={allLiked ? cn('取消收藏', 'Remove favorite') : cn('收藏', 'Favorite')}
        click={() => action('like')}
      >
        <Icon name={likeIcon} />
      </Btn>
      {!online && (
        <Btn title={cn('移除', 'Remove')} click={() => action('remove')}>
          <Icon name="listRemove" />
        </Btn>
      )}
      <Btn title={cn('反选当前列表', 'Invert selection')} click={invert}>
        <Icon name="invertSelection" />
      </Btn>
      <button
        className="pill"
        onClick={clearSelection}
        aria-label={online ? cancelSelection : undefined}
        data-tip={online ? cancelSelection : undefined}
      >
        <Icon name="clearSelection" />
        <span>{cancelSelection}</span>
      </button>
    </>
  )
}

type MenuProps = SelectionProps & Pick<Shared, 'open'> & {
  fav: ReturnType<typeof useFavorites>
  lookup: LibrarySearch
  visitFavorite: (destination: string, mode?: string, term?: string) => void
  edit: (items: Track[]) => void
  setComments: (track: Track) => void
  songList: boolean
}

export function LibraryTrackMenu({
  s, send, en, open, rows, local, online, music, title, fav, lookup, visitFavorite, edit, setComments, songList
}: MenuProps) {
  const cn = (a: string, b: string) => (en ? b : a)
  const {
    menu, context, picked, ids, selected, selectAll, canQueue, available,
    tracks, play, action, allLiked, likeIcon, rememberRow, clearSelection, playable
  } = rows
  if (!menu || !tracks[menu.i] || !picked.has(menu.i)) return null
  const song = tracks[menu.i].t
  const localSelection = songList && !fav.on && selected.some((i) => !tracks[i].t.source)
  return (
    <PopupMenu
      anchor={menu.anchor}
      label={cn('歌曲操作', 'Track actions')}
      close={() => context(null)}
      cls="track-menu"
    >
      <button role="menuitem" onClick={() => play(menu.i)}>
        {fav.on && !available(song) ? (
          song.missing ? (
            <><Icon name="inspectFile" />{cn('检查本地文件', 'Check local files')}</>
          ) : (
            <><Icon name="external" />{cn('在来源网站打开', 'Open source page')}</>
          )
        ) : (
          <><Icon name="play" />{cn('播放', 'Play')}</>
        )}
      </button>
      <button role="menuitem" disabled={!canQueue} onClick={() => action('insert')}>
        <Icon name="playNext" />
        {cn('下一首播放', 'Play next')}
      </button>
      <button role="menuitem" disabled={!canQueue} onClick={()=>{send({type:'queueEdit',action:'addLast',keys:fav.on ? playable() : ids});context(null);clearSelection()}}>
        <Icon name="requestEnd" />{cn('加到点播末尾','End of requests')}
      </button>
      <button role="menuitem" disabled={!canQueue} onClick={() => action('append')}>
        <Icon name="append" />
        {cn('追加到队尾', 'Append')}
      </button>
      <button role="menuitem" onClick={() => action('like')}>
        <Icon name={likeIcon} />
        {allLiked ? cn('取消收藏', 'Remove favorite') : cn('收藏', 'Favorite')}
      </button>
      <button role="menuitem" onClick={selectAll}>
        <Icon name="selectAll" />
        {cn('全选当前列表', 'Select all visible tracks')}
      </button>
      {local&&<button role="menuitem" onClick={()=>music.show('details')}><Icon name="musicDetails" size={17} />{cn('音乐资料与维护','Details and library care')}</button>}
      {fav.on && <FavoritePinChoice favoriteKey={fav.rows[menu.i].key} s={s} send={send} en={en} />}
      {fav.on&&<button role="menuitem" onClick={()=>visitFavorite('search','music',song.title+' '+song.artist)}>
        <Icon name="findTrack" />
        {cn('查找其他版本','Find other versions')}
      </button>}
      <ResourceMenu item={song} en={en}/>
      {s.lists.length > 2 && (
        <Submenu icon="addToPlaylist" label={cn('添加到歌单', 'Add to playlist')}>
          {s.lists.slice(2).map((l) => (
            <button role="menuitem" key={l.id} data-tip={l.title} onClick={() => action('addTo', l.id)}>
              <Icon name="playlistAdd" />
              <span>{l.title}</span>
            </button>
          ))}
        </Submenu>
      )}
      <hr />
      {!song.source && !song.video && (
        <button
          role="menuitem"
          onClick={() => edit(selected.map((i) => tracks[i].t).filter((t) => !t.source && !t.video))}
        >
          <Icon name="editTags" />
          {cn('编辑文件标签', 'Edit file tags')}
        </button>
      )}
      {!song.video && (
        <button role="menuitem" onClick={() => open('mv:' + song.id)}>
          <Icon name="videoSearch" />
          {cn('查找 MV', 'Find music videos')}
        </button>
      )}
      {supportsSheets(song) && (
        <button role="menuitem" onClick={() => open('sheets:' + song.id)}>
          <Icon name="sheetMusic" />
          {cn('查看曲谱', 'Sheet music')}
        </button>
      )}
      {song.source ? (
        <>
          {online &&
            (['related', 'songVideosId', 'partsId', 'biliInfoId'] as const).map((kind) => {
              const track = song
              const term = kind==='biliInfoId' ? (track.source==='BI' && track.resourceId) :
                kind === 'partsId'
                  ? videoParent(track)
                  : kind === 'songVideosId'
                    ? songVideoTerm(track)
                    : relatedTerm(track)
              const name = kind==='biliInfoId' ? cn('哔哩哔哩详情','Bilibili details') :
                kind === 'partsId'
                  ? cn('视频分集', 'Video parts')
                  : kind === 'songVideosId'
                    ? cn('相关视频', 'Related videos')
                    : cn('相关推荐', 'Related')
              return term && track.source ? (
                <button
                  role="menuitem"
                  key={kind}
                  onClick={() => {
                    rememberRow(menu.i)
                    if (kind === 'biliInfoId') {
                      void window.light.openBiliDetails(term, track.title.slice(0, 240))
                      lookup.setRetrying(false)
                      context(null)
                      return
                    }
                    lookup.openRelated({
                      kind,
                      term,
                      source: track.source!,
                      name: name + ' · ' + track.title
                    })
                    context(null)
                  }}
                >
                  <Icon
                    name={
                      kind === 'biliInfoId' ? (track.video?'videoInfo':'songInfo') : kind === 'partsId'
                        ? 'videoParts'
                        : kind === 'songVideosId'
                          ? 'relatedVideos'
                          : 'relatedItems'
                    }
                  />
                  <span>{name}</span>
                </button>
              ) : null
            })}
          {ids.length === 1 ? (
            <TrackShortcuts track={song} en={en} send={send} open={open} jobs={s.jobs} onComments={setComments} />
          ) : (
            <SelectionDownloads s={s} en={en} send={send} ids={ids} name={title} />
          )}
          {song.source && (
            <button
              role="menuitem"
              onClick={() => send({ type: 'sourcePage', id: song.id })}
            >
              <Icon name="external" />
              {cn('打开来源网页', 'Open original page')}
            </button>
          )}
        </>
      ) : (
        <button role="menuitem" onClick={() => send({ type: 'reveal', id: song.id })}>
          <Icon name="locateFile" />
          {cn('打开所在位置', 'Show in folder')}
        </button>
      )}
      {!online && !fav.on && (
        <button role="menuitem" onClick={() => action('remove')}>
          <Icon name="listRemove" />
          {cn('从列表移除', 'Remove')}
        </button>
      )}
      {localSelection && !song.source && (
        <button role="menuitem" onClick={() => send({ type: 'refreshTracks', items: ids })}>
          <Icon name="reloadTags" />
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
          <Icon name="remove" />
          {cn('将本地文件移到回收站', 'Move local files to Recycle Bin')}
        </button>
      )}
    </PopupMenu>
  )
}
