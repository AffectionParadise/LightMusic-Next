// 收藏分类与曲库导航的显示顺序不同。变更任一顺序前核对对应界面及历史配置。
export const categories = ['song', 'mv', 'playlist', 'album', 'artist', 'rank', 'radio', 'user'] as const
export type Category = (typeof categories)[number]
export const favoriteSorts = ['manual', 'recent', 'title', 'artist'] as const
export type FavoriteSort = (typeof favoriteSorts)[number]
export type FavoriteInfo = { at?: number; pinned?: boolean }
export type FavoriteMeta = Record<string, FavoriteInfo>
export type FavoriteView = Partial<Record<Category, FavoriteSort>>
export type FavoriteNotice = { id: number; message: string; key?: string; undo?: number; error?: boolean }
export type FavoriteCommand =
  | { type: 'favoriteUndo'; id: number; hold?: boolean }
  | { type: 'favoritePin'; key: string; value: boolean }
  | { type: 'favoriteSort'; kind: Category; sort: FavoriteSort }
  | { type: 'favoriteCopy'; items: string[]; target?: string; name?: string }
  | { type: 'favoriteOrder'; items: string[]; snapshot: string[] }
  | { type: 'favoriteRemove'; keys: string[] }
  | { type: 'favoriteReplay' }

export const favoritePages = ['song', 'playlist', 'rank', 'album', 'artist', 'radio', 'mv', 'user'] as const

export type LibraryPage = { page: string; favorite: (typeof favoritePages)[number]; section?: string }

export type ListEdit = {
  type: 'listEdit'
  id: string
  snapshot: string[]
  action: 'clear' | 'reverse' | 'dedupe' | 'remove' | 'move' | 'sort'
  source?: string
  positions?: number[]
  target?: number
}
