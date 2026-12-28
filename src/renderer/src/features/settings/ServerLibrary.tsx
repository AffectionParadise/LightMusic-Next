import type { AccountState, ConnectionAction, LibraryView } from '../../../../shared/connections'
import type { Tr } from './useConnections'
import { useState, useEffect } from 'react'
import { Reveal } from '../../ui/Disclosure'
import { Choices, Button } from './ConnectionCards'
import { ClearField } from '../../ui/Inputs'
import { Search, StarOff, Star, ListPlus, ListMinus } from 'lucide-react'
import { ListViewport } from '../../ui/ListViewport'
import { MenuButton, Choice } from '../../ui/Popups'
import { Icon as ControlIcon } from '../../ui/Controls'

export function ServerLibrary({
  account,
  en,
  tr,
  working,
  run
}: {
  account: AccountState
  en: boolean
  tr: Tr
  working: boolean
  run: (action: ConnectionAction) => Promise<void>
}) {
  const { library, server, items } = account
  const [query, search] = useState(library?.value ?? '')
  const [kind, choose] = useState<LibraryView>('songs')
  const [playlistName, rename] = useState('')
  useEffect(() => rename(''), [library?.value, library?.view, account.host])
  const searchKinds: [LibraryView, string][] = [
    ['songs', tr('歌曲', 'Songs')],
    ['albums', tr('专辑', 'Albums')],
    ['artists', tr('歌手', 'Artists')],
    ['playlists', tr('歌单', 'Playlists')]
  ]
  const groups: [LibraryView, string][] = [
    ['newest', tr('最近添加', 'Recently added')],
    ['recent', tr('最近播放', 'Recently played')],
    ['alphabeticalByName', tr('所有专辑', 'All albums')],
    ['starred', tr('星标歌曲', 'Starred songs')],
    ['random', tr('随机歌曲', 'Random songs')]
  ]
  const browse = (view: LibraryView, value = '', page = 0) => run({ type: 'library', view, value, page })
  const name = library?.title || [...groups, ...searchKinds].find(([id]) => id === library?.view)?.[1]
  return (
    <>
      <Reveal>
        {server && (
          <small>
            {[
              server.server,
              server.version && 'Subsonic ' + server.version,
              server.stream === false && tr('无播放权限', 'Streaming denied'),
              server.download === false && tr('无下载权限', 'Downloads denied'),
              server.download === true && tr('允许下载', 'Downloads allowed'),
              server.folders.join(', '),
              server.extensions.join(', ')
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        )}
      </Reveal>
      <div className="cx-actions">
        {groups.map(([id, label]) => (
          <button
            key={id}
            className="pill"
            disabled={working}
            aria-pressed={library?.view === id}
            onClick={() => void browse(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="cx-actions">
        <label>
          <input
            type="checkbox"
            checked={!!account.reporting}
            disabled={working}
            onChange={(e) => void run({ type: 'serverReports', enabled: e.target.checked })}
          />
          {tr('本次连接上报正在播放和收听记录', 'Report playback and listens for this connection')}
        </label>
        <button className="pill" disabled={working} onClick={() => void run({ type: 'serverTargets' })}>
          {tr('载入我创建的歌单', 'Load my playlists')}
        </button>
        <Reveal>
          {account.owned && (
            <small>
              {account.owned.length
                ? tr('从歌曲的更多菜单添加到歌单。', 'Add tracks from their More menu.')
                : tr('未找到本人创建的歌单。', 'No playlists owned by you.')}
            </small>
          )}
        </Reveal>
        <Reveal>
          {account.reportFailed && (
            <small role="status">
              {tr('上报失败，播放不受影响。', 'Reporting failed. Playback continues.')}
            </small>
          )}
        </Reveal>
      </div>
      <Choices
        label={tr('搜索类别', 'Search category')}
        items={searchKinds}
        value={kind}
        select={(next) => choose(next as LibraryView)}
      />
      <form
        className="cx-find"
        onSubmit={(e) => {
          e.preventDefault()
          if (!working) void browse(kind, query)
        }}
      >
        <ClearField
          aria-label={tr('搜索服务器曲库', 'Search server library')}
          placeholder={tr('输入关键词', 'Enter keywords')}
          value={query}
          maxLength={180}
          change={search}
          clearLabel={tr('清空关键词', 'Clear keywords')}
        />
        <button className="pill" disabled={working}>
          <Search size={14} />
          {tr('搜索', 'Search')}
        </button>
      </form>
      <div className="cx-actions">
        <Reveal>
          {account.canGoBack && (
            <button className="pill" disabled={working} onClick={() => void run({ type: 'libraryBack' })}>
              {tr('返回', 'Back')}
            </button>
          )}
        </Reveal>
        <Reveal>{library?.cover && <img alt="" width={48} height={48} src={library.cover} />}</Reveal>
        <b>{name}</b>
      </div>
      <Reveal>
        {library && (library.view === 'playlists' || library.revision) && (
          <form
            className="cx-find"
            onSubmit={(e) => {
              e.preventDefault()
              if (working || !playlistName.trim()) return
              void run(
                library.revision
                  ? { type: 'serverRename', playlist: library.value, name: playlistName.trim() }
                  : { type: 'serverCreate', name: playlistName.trim() }
              )
            }}
          >
            <ClearField
              value={playlistName}
              maxLength={180}
              change={rename}
              aria-label={tr('服务器歌单名', 'Server playlist name')}
              placeholder={tr('新歌单名', 'New playlist name')}
              clearLabel={tr('清空歌单名', 'Clear playlist name')}
            />
            <button className="pill" disabled={working || !playlistName.trim()}>
              {library.revision ? tr('重命名', 'Rename') : tr('新建歌单', 'Create playlist')}
            </button>
            <Reveal>
              {library.revision && (
                <button
                  type="button"
                  className="pill"
                  disabled={working}
                  onClick={() => void run({ type: 'serverDelete', playlist: library.value })}
                >
                  {tr('删除歌单', 'Delete playlist')}
                </button>
              )}
            </Reveal>
          </form>
        )}
      </Reveal>
      <ListViewport
        en={en}
        className="cx-songs scroll"
        key={JSON.stringify([library?.view, library?.value, library?.page])}
      >
        {library?.entries.map((row) => (
          <div key={row.id}>
            <div>
              <b data-tip={row.title}>{row.title}</b>
              <small data-tip={row.artist}>{row.artist}</small>
            </div>
            <button className="pill" disabled={working} onClick={() => void browse(row.view, row.id)}>
              {tr('查看', 'Open')}
            </button>
          </div>
        ))}
        {items?.map((song) => (
          <div key={JSON.stringify([song.id, song.index])}>
            <div>
              <b data-tip={song.title}>{song.title}</b>
              <small data-tip={[song.artist, song.album].filter(Boolean).join(' · ')}>
                {[song.artist, song.album].filter(Boolean).join(' · ')}
              </small>
            </div>
            <Button
              icon="play"
              disabled={working || server?.stream === false}
              click={() => run({ type: 'listen', value: song.id })}
            >
              {tr('播放', 'Play')}
            </Button>
            <Button
              icon="remoteImport"
              disabled={working || server?.download === false}
              click={() => run({ type: 'import', value: song.id })}
            >
              {tr('导入', 'Import')}
            </Button>
            <MenuButton
              title={tr('更多', 'More') + ' · ' + song.title}
              disabled={working}
              content={
                <>
                  <Choice
                    icon={song.starred ? StarOff : Star}
                    click={() =>
                      void run({
                        type: 'serverStar',
                        song: song.id,
                        index: song.index,
                        value: !song.starred
                      })
                    }
                  >
                    {song.starred
                      ? tr('取消服务器星标', 'Unstar on server')
                      : tr('在服务器上星标', 'Star on server')}
                  </Choice>
                  {account.owned?.map((target) => (
                    <Choice
                      key={target.id}
                      icon={ListPlus}
                      click={() =>
                        void run({
                          type: 'serverAdd',
                          playlist: target.id,
                          song: song.id,
                          index: song.index
                        })
                      }
                    >
                      {tr('添加到 ', 'Add to ') + target.name}
                    </Choice>
                  ))}
                  {library?.revision && song.index !== undefined && (
                    <Choice
                      icon={ListMinus}
                      danger
                      click={() =>
                        void run({
                          type: 'serverRemove',
                          playlist: library.value,
                          song: song.id,
                          index: song.index!
                        })
                      }
                    >
                      {tr('移出服务器歌单', 'Remove from server playlist')}
                    </Choice>
                  )}
                </>
              }
            >
              <ControlIcon name="more" size={16} />
            </MenuButton>
          </div>
        ))}
        <Reveal>
          {!items?.length && !library?.entries.length && (
            <small>{tr('当前没有结果，试试其他关键词。', 'No results. Try a different query.')}</small>
          )}
        </Reveal>
      </ListViewport>
      <Reveal>
        {library && (library.more || library.page > 0) && (
          <div className="cx-actions">
            <button
              className="pill"
              disabled={working || !library.page}
              onClick={() => void browse(library.view, library.value, library.page - 1)}
            >
              {tr('上一页', 'Previous')}
            </button>
            <span>{library.page + 1}</span>
            <button
              className="pill"
              disabled={working || !library.more}
              onClick={() => void browse(library.view, library.value, library.page + 1)}
            >
              {tr('下一页', 'Next')}
            </button>
          </div>
        )}
      </Reveal>
    </>
  )
}
