import type { ReactNode, RefObject } from 'react'
import { compositionKey } from '../../../../shared/keys'
import { FieldClear, FilterInput } from '../../ui/Inputs'
import { ResultBack } from '../catalogue/LookupSummary'
import { useItemMenu } from '../../ui/useItemMenu'
import { Btn } from '../../ui/Btn'
import { Icon } from '../../ui/Controls'
import { DownloadActions } from './DownloadActions'
import type { useFavorites } from './Favorites'
import { MusicSummary, type MusicProps } from './MusicTools'

type HeadingProps = {
  musicProps: MusicProps
  fav: ReturnType<typeof useFavorites>
  page: string
  input: RefObject<HTMLInputElement | null>
  list: boolean
  title?: string
  count: number
  canClearFavorites: boolean
  playlistActions?: () => ReactNode
  applyFilter: (text: string) => void
  back?: () => void
}

export function LibraryHeading({
  musicProps, fav, page, input, list, title, count, canClearFavorites, playlistActions, applyFilter, back
}: HeadingProps) {
  const { s, en, send, open, music, query: filter } = musicProps
  const headingMenu = useItemMenu()
  const cn = (a: string, b: string) => (en ? b : a)
  const local = page === 'local'
  const download = page === 'downloads'
  return (
    <div className="row heading" {...(playlistActions && headingMenu.bind(page))}>
      {playlistActions && headingMenu.render(page, cn('歌单操作', 'Playlist actions'), playlistActions, 'library-actions')}
      {back && <ResultBack en={en} back={back}/>}
      {local?<div className="music-heading"><h1>{title}</h1><MusicSummary music={music} en={en}/></div>:<h1 data-tip={list ? title : undefined}>{title}</h1>}
      {!local && <span className="count">
        {page === 'liked'
          ? fav.all.length + cn(' 项',' items')
          : download
            ? s.jobs.length
            : count}
      </span>}
      <div className="grow" />
      {list && page !== 'local' && page !== 'liked' && (
        <Btn title={cn('管理歌单', 'Edit playlist')} click={() => open('rename:' + page)}>
          <Icon name="managePlaylist" />
        </Btn>
      )}
      {local && !music.source.rows.length && <Btn title={cn('选择扫描条件','Import options')} click={()=>music.show('import')}><Icon name="scanOptions" /></Btn>}
      {local && <Btn title={cn('曲库维护','Library care')} click={()=>music.show('care')}><Icon name="libraryCare" /></Btn>}
      {local && (
        <Btn title={cn('本地曲库设置', 'Local library settings')} click={() => open('settings:local')}>
          <Icon name="librarySettings" />
        </Btn>
      )}
      {download ? (
        <DownloadActions s={s} en={en} send={send} />
      ) : (
        <div className="filter">
          <Icon name="search" />
          <FilterInput
            ref={input}
            placeholder={
              fav.on?cn('搜索全部收藏','Search all favorites'):cn('搜索列表','Filter tracks')
            }
            value={filter}
            aria-label={fav.on?cn('搜索全部收藏','Search all favorites'):local?cn('搜索本地音乐','Search local music'):undefined}
            onValue={applyFilter}
            onKeyDown={(e) => {
              if (canClearFavorites && e.key === 'Escape' && !compositionKey(e.nativeEvent)) {
                e.preventDefault()
                e.stopPropagation()
                applyFilter('')
                return
              }
            }}
          />
          <FieldClear
            visible={!!filter}
            label={cn('清除输入', 'Clear input')}
            onClear={() => applyFilter('')}
          />
        </div>
      )}
    </div>
  )
}
