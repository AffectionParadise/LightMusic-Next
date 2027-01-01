import { BusyIcon } from '../../ui/BusyIcon'
import { MusicActions, MusicAdd } from './MusicTools'
import { ActionSwitch, Reveal } from '../../ui/Disclosure'
import { ExcludedSearch, LookupSummary, ResultBack } from '../catalogue/LookupSummary'
import { RefreshCw as ActionRefreshCw } from 'lucide-react'
import { helpTip, settingHelp } from '../settings/settingHelp'
import { sorts } from '../../../../core/lists'
import type { ReactNode } from 'react'
import { MenuButton } from '../../ui/Popups'
import { active } from '../../../../shared/model'
import { Icon } from '../../ui/Controls'
import { Btn } from '../../ui/Btn'
import type { MusicProps } from './MusicTools'
import type { LibrarySearch } from './useLibrarySearch'
import type { LibraryRows } from './useLibraryRows'
import { SelectionTools } from './LibraryTrackMenu'

type Props = {
  musicProps: MusicProps
  rows: LibraryRows
  lookup: LibrarySearch
  page: string
  title?: string
  songList: boolean
  favorite: boolean
  playlistActions: () => ReactNode
  add: ReactNode
  inGuide: boolean
}

export function LibraryToolbar({
  musicProps, rows, lookup, page, title, songList, favorite, playlistActions, add, inGuide
}: Props) {
  const { s, en, send, set, music, query: filter, search: find } = musicProps
  const { ids, tracks, scoped, canEditList, available, play, locate } = rows
  const {
    report, message, source, submitted, results, retrying, originalOrder, retrySite,
    backToSearch, keepOrder, search, kind, q
  } = lookup
  const p = s.prefs
  const local = page === 'local'
  const online = page === 'search'
  const current = active(s)
  const cn = (a: string, b: string) => (en ? b : a)
  const selectionTools = ids.length
    ? <SelectionTools s={s} en={en} send={send} rows={rows} local={local} online={online} music={music} title={title} />
    : null
  const locateCurrent = () => locate(tracks.findIndex(({ t }) => t.id === current?.id))
  return (
    <>
      {!online && <Reveal key={page} mode="block" className="track-toolbar">
        {!favorite && !music.browsing && !!(tracks.length || scoped) && (
          <ActionSwitch selected={!!ids.length} className="row toolbar">
            {selectionTools ? (
              <div className="music-toolbar-group music-selection-group" role="group" aria-label={cn('已选歌曲操作', 'Selected track actions')}>
                {selectionTools}
              </div>
            ) : (
              <>
                <div className="music-toolbar-group music-playback-group" role="group" aria-label={cn('播放控制', 'Playback')}>
                  <button
                    className="pill primary music-play-all"
                    disabled={local ? !tracks.some(({t}) => available(t)) : !tracks.length}
                    onClick={() => play(local ? tracks.findIndex(({t}) => available(t)) : 0, false, true)}
                  >
                    <Icon name={scoped ? 'playResults' : 'playAll'} />
                    {scoped
                      ? cn('播放筛选结果', 'Play results') + ' · ' + tracks.length
                      : cn('播放全部', 'Play all')}
                  </button>
                </div>
                <div className="music-toolbar-group music-library-group" role="group" aria-label={cn('曲库工具', 'Library tools')}>
                  {local ? <><MusicActions {...musicProps} playable={()=>tracks.filter(({t})=>available(t)).map(({t})=>t.id)}/><MusicAdd {...musicProps}/></> : songList && add}
                  {songList && !local && (
                    <Btn
                      title={cn('检查本地文件', 'Check local files')}
                      click={() => send({ type: 'checkFiles', list: page })}
                    >
                      <Icon name="checkFiles" />
                    </Btn>
                  )}
                </div>
                {current && (
                  <div className="music-toolbar-group music-current-group" role="group" aria-label={cn('当前曲目', 'Current track')}>
                    <Btn
                      title={cn('定位当前曲目', 'Locate current track')}
                      click={locateCurrent}
                    >
                      <Icon name="locatePlaying" />
                    </Btn>
                  </div>
                )}
                <div className="grow" />
                {canEditList && (
                  <div className="music-toolbar-group music-sort-group" role="group" aria-label={cn('排序与更多', 'Sort and more')}>
                    <select
                      className="music-sort-select"
                      aria-label={cn('歌曲排序', 'Sort tracks')}
                      {...helpTip('sort', en)}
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
                      hint={settingHelp('desc', en)}
                      disabled={!p.sort || !!filter}
                      click={() => set({ desc: !p.desc })}
                    >
                      <Icon name={p.desc ? 'sortAscending' : 'sort'} />
                    </Btn>
                    <MenuButton
                      title={cn('歌单操作', 'Playlist actions')}
                      hint={settingHelp('playlistActions', en)}
                      cls="list-more"
                      align="end"
                      menuClass="library-actions"
                      content={playlistActions()}
                    >
                      <Icon name="playlistActions" size={17} />
                      <span>{cn('更多', 'More')}</span>
                    </MenuButton>
                  </div>
                )}
              </>
            )}
          </ActionSwitch>
        )}
      </Reveal>}
      {online && report && (
        <LookupSummary back={backToSearch} term={submitted.current} source={source} kind="music" count={results.length}
          en={en} loading={retrying} original={originalOrder} failures={source === 'ALL' ? s.partial : []}
          pending={s.partialPages} issues={report.issues} retry={retrySite}
          sort={() => {
            keepOrder(!originalOrder)
            void search(submitted.current, 1, source, kind, !originalOrder)
          }}>
          {filter && <button className="link" onClick={() => find('')}><Icon name="clearFilters" size={15} />{cn('清除筛选','Clear filter')} · {filter}</button>}
          {!!tracks.length && (
            <ActionSwitch selected={!!ids.length} className="lookup-tools">
              {selectionTools ?? (
                <>
                  <Btn title={cn('播放全部', 'Play all')} click={() => play(0, false, true)}>
                    <Icon name="playAll" />
                  </Btn>
                  {current && tracks.some(({ t }) => t.id === current.id) && (
                    <Btn
                      title={cn('定位当前曲目', 'Locate current track')}
                      click={locateCurrent}
                    >
                      <Icon name="locatePlaying" />
                    </Btn>
                  )}
                </>
              )}
            </ActionSwitch>
          )}
        </LookupSummary>
      )}
      {online && report?.sourcesExcluded && <ExcludedSearch s={s} send={send} en={en} />}
      {online && message && !report?.sourcesExcluded && (
          <div className="search-feedback" aria-busy={retrying && !report}>
            {!report && <ResultBack back={backToSearch} en={en} />}
            <span className="search-status" role="status">
              {retrying && !report && <BusyIcon />}
              {message}
              {!retrying && (!report || ((source !== 'ALL' || (inGuide && !report.responded)) && !!report.failed.length)) && <button className="link" onClick={()=>void search(submitted.current||q)}><ActionRefreshCw size={15} aria-hidden="true" className="action-symbol" />{cn('重试','Retry')}</button>}
            </span>
          </div>
      )}
      {online && retrying && !report && (
        <div className="search-placeholder" aria-hidden="true" inert>
          {Array.from({length: 9}, (_, i) => <i key={i} />)}
        </div>
      )}
    </>
  )
}
