import type { ReactNode } from 'react'
import { BusyIcon } from '../../ui/BusyIcon'
import { ChevronRight, Search, Disc3 } from 'lucide-react'
import { Icon } from '../../ui/Controls'
import type { MusicProps } from './MusicTools'
import { StartCard } from './QuickStart'
import type { Guide } from './useQuickStart'

type EmptyProps = {
  musicProps: MusicProps
  filtered: boolean
  guide: Guide
  invite: boolean
  songList: boolean
  add: ReactNode
}

export function LibraryEmpty({ musicProps, filtered, guide, invite, songList, add }: EmptyProps) {
  const { s, en, send, open, music, query: filter, search, reset } = musicProps
  const cn = (a: string, b: string) => (en ? b : a)
  function clearFilters() {
    music.activate(undefined)
    music.setConditions({})
    music.pick(undefined)
    music.switchView('songs')
    search('')
    reset()
  }
  if (filtered) {
    return (
      <div className="empty">
        {music.searching ? <BusyIcon size={28} inline={false} /> : <Search aria-hidden="true" />}
        <h2>{music.searching ? cn('正在匹配拼音和简繁体…', 'Checking spelling and transliterations…') : cn('没有匹配的音乐', 'No matching tracks')}</h2>
        <button className="pill" onClick={clearFilters}>
          <Icon name="clearFilters" size={15} />{cn('清除筛选', 'Clear filters')}
        </button>
      </div>
    )
  }
  if (invite) {
    return (
      <div className="empty qs-empty">
        <StartCard s={s} en={en} send={send} guide={guide} open={() => open('guide')} />
      </div>
    )
  }
  return (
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
          <button
            className="guide-launch"
            onClick={() => open('guide')}
            aria-label={cn('首次使用指南', 'Quick start')}
          >
            <Icon name="settingsGuide" />
            <strong>{cn('首次使用指南', 'Quick start')}</strong>
            <small>{cn('3 步学会播放和看歌词', 'Play music and find lyrics in 3 steps')}</small>
            <ChevronRight aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  )
}
