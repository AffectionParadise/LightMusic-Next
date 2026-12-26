import { sourceSections } from '../../../../shared/sourceSections'

export function sectionNames(source: string, en: boolean): Record<string, string> {
  const cn = (a: string, b: string) => (en ? b : a)
  return {
    rank: cn('榜单', 'Charts'),
    hotSongs: cn('热门歌曲', 'Popular tracks'),
    new: cn('新歌', 'New songs'),
    hot: cn('精选歌单', 'Playlists'),
    newAlbum: cn('新碟', 'Albums'),
    singers: cn('热门歌手', 'Artists'),
    recommended: source === 'YY' ? cn('精选悦单', 'Selected playlists') : cn('推荐歌单', 'For you'),
    allPlaylists: cn('全部歌单', 'All playlists'),
    latestPlaylists: cn('最新歌单', 'Latest playlists'),
    rising: cn('飙升', 'Rising'),
    hotRadio: source === 'DB' ? cn('电影与游戏', 'Movies & games') : cn('热门电台', 'Radio'),
    newRadio: cn('新晋电台', 'New radio'),
    program: cn('节目', 'Programs'),
    mvTop: source === 'YY' ? cn('热门 MV', 'Popular videos') : cn('新 MV', 'New videos'),
    tags: cn('分类', 'Categories'),
    ...Object.fromEntries(sourceSections(source).map(({ kind, zh, en: english }) => [kind, en ? english : zh])),
    saved: cn('已收藏', 'Saved')
  }
}
