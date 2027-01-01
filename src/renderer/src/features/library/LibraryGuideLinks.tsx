import { Search, ChevronRight, FolderInput } from 'lucide-react'
import { NavigationRow } from '../../ui/NavigationRow'

type GuideLinks = {
  en: boolean
  empty?: boolean
  busy?: boolean
  search: () => void
  migrate: () => void
}

type SettingsLink = {
  en: boolean
  page: 'local' | 'shortcuts'
  settings: (page: 'local' | 'shortcuts') => void
}

export function GuideSettingsLink({ en, page, settings }: SettingsLink) {
  const recover = page === 'local'
  return (
    <NavigationRow
      compact
      className={recover ? 'guide-recover' : undefined}
      label={recover
        ? (en ? 'Check subfolder and duration settings' : '检查子文件夹和最短时长设置')
        : (en ? 'Shortcut settings' : '快捷键设置')}
      onClick={() => settings(page)}
    />
  )
}

export function LibraryGuideLinks({ en, empty, busy, search, migrate }: GuideLinks) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  return (
    <div className="guide-links">
      <button disabled={busy} onClick={search}>
        <Search />
        <span>
          <strong>{cn('在线搜索', 'Search online')}</strong>
          <small>
            {empty
              ? cn('没有本地音乐？输入歌名或歌手找歌', 'No local files? Find a song by title or artist.')
              : cn('输入歌名或歌手，按回车搜索', 'Enter a title or artist and press Enter')}
          </small>
        </span>
        <ChevronRight />
      </button>
      <button className="legacy-link" disabled={busy} onClick={migrate}>
        <FolderInput />
        <span>
          <strong>{cn(empty ? '从旧版迁移' : '导入旧版数据', 'Import a previous library')}</strong>
          <small>
            {cn(
              '迁移歌单与收藏，音乐文件需另行复制',
              'Move playlists and favorites. Copy audio files separately.'
            )}
          </small>
        </span>
        <ChevronRight />
      </button>
    </div>
  )
}
