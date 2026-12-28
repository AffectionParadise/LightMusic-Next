import { DownloadAll } from '../tracks/DownloadAll'
import { useState, useMemo } from 'react'
import { Choice, Submenu } from '../../ui/Popups'
import { channels } from '../../../../shared/sources'
import type { Shared } from '../../lib/appContract'
import { PlaylistFiles } from './LibrarySidebar'
import type { LibraryRows } from './useLibraryRows'

type Playlist = Shared['s']['lists'][number]

export function usePlaylistSources(list: Playlist | undefined, s: Shared['s'], en: boolean) {
  const cn = (a: string, b: string) => en ? b : a
  const [laterView, setLaterView] = useState('')
  const sources = useMemo(() => {
    const counts = new Map<string, number>()
    if (list?.id === 'scratchpad') for (const id of list.ids) {
      const key = s.tracks[id]?.source || 'local'
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return counts
  }, [list, s.tracks])
  const laterSource = sources.has(laterView) ? laterView : ''
  const sourceName = (key: string) => !key ? cn('全部来源', 'All sources') :
    key === 'local' ? cn('本地音乐', 'Local music') :
      Object.hasOwn(channels, key) ? channels[key as keyof typeof channels] : key
  return { sources, sourceName, laterSource, setLaterView }
}

type Props = Pick<Shared, 's' | 'en' | 'send'> & {
  list?: Playlist
  title?: string
  rows: Pick<LibraryRows, 'tracks' | 'editList' | 'scoped' | 'hasMissing' | 'choose'>
  filter: ReturnType<typeof usePlaylistSources>
  onSource: (key: string) => void
  nested: boolean
}

export function PlaylistActions({ s, en, send, list, title, rows, filter, onSource, nested }: Props) {
  const cn = (a: string, b: string) => en ? b : a
  const { sources, sourceName, laterSource } = filter
  const { tracks, editList, scoped, hasMissing, choose } = rows
  return (
    <>
      {list && !!sources.size && (
        <Submenu icon="listFilter" label={cn('按来源查看', 'View by source')}>
          {([['', list.ids.length], ...sources] as [string, number][]).map(([key, count]) =>
            <Choice key={key} icon="listFilter" active={laterSource === key} click={() => {
              onSource(key)
            }}>
              {sourceName(key)} · {count}
            </Choice>
          )}
        </Submenu>
      )}
      {!nested && list && (
        <DownloadAll en={en} send={send} name={title || list.title}
          getIds={() => laterSource ? tracks.map(({ t }) => t.id) : list.ids}
          enabled={() => laterSource ? tracks.some(({ t }) => !!t.source) : list.ids.some(id => !!s.tracks[id]?.source)} />
      )}
      {!nested && list && <PlaylistFiles s={s} en={en} send={send} id={list.id} count={list.ids.length} />}
      <Choice icon="saveOrder" disabled={scoped || !s.prefs.sort} click={() => editList('sort')}>
        {cn('保存当前排序', 'Save current order')}
      </Choice>
      <Choice icon="reverse" disabled={scoped || !!laterSource} click={() => editList('reverse')}>
        {cn('倒序', 'Reverse')}
      </Choice>
      <hr />
      <Choice icon="deduplicate" disabled={scoped || !!laterSource} click={() => editList('dedupe')}>
        {cn('移除重复项', 'Remove duplicates')}
      </Choice>
      <Choice
        icon="reloadTags"
        disabled={!tracks.some(({ t }) => !t.source)}
        click={() => send({ type: 'refreshTracks', items: tracks.map(({ t }) => t.id) })}
      >
        {cn('重新读取标签', 'Reload tags')}
      </Choice>
      <Choice
        icon="missingFile"
        disabled={!hasMissing}
        click={() => choose(tracks.flatMap(({ t }, i) => (t.missing ? [i] : [])))}
      >
        {cn('选中失效文件', 'Select missing files')}
      </Choice>
      <hr />
      <Choice icon="playlistEmpty" danger disabled={scoped || !!laterSource} click={() => editList('clear')}>
        {cn('清空歌单', 'Clear playlist')}
      </Choice>
    </>
  )
}
