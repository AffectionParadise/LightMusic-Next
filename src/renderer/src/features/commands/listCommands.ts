import type { LibraryControls } from '../../ui/listControls'
import { parameterName } from './commandQuery'
import { sorts } from '../../../../core/lists'
import type { CommandAdder, CommandText } from './commandGroups'
import type { PaletteContext } from './playerCommands'
import { askUser } from '../../ui/DecisionDialog'

type ListOptions = {
  ctx: PaletteContext
  add: CommandAdder
  tr: CommandText
  edit: (query: string) => void
  prefix: (id: Parameters<typeof parameterName>[0]) => string
  selection?: LibraryControls
}

// 曲目列表命令只依赖可见选区，不读取页面组件或主进程状态。
export function addListCommands({ ctx, add, tr, edit, prefix, selection }: ListOptions) {
  const { s, set } = ctx
  const p = s.prefs
  const needList = selection ? undefined : tr('先打开曲目列表', 'Open a track list first')
  const needSelection = selection?.selected ? undefined : tr('先选择曲目', 'Select tracks first')
  const needPlaylist = !selection?.playlist ? tr('先打开本地音乐或歌单', 'Open local music or a playlist first') : undefined
  const clearFilter = needPlaylist || (selection?.filtered ? tr('请先清除筛选', 'Clear the filter first') : undefined)
  const sorted = clearFilter || (!p.sort ? tr('先选择排序字段', 'Select a sort field first') : undefined)
  const needsRows = needList || (!selection?.count ? tr('没有曲目', 'No tracks') : undefined)
  const visible = String(selection?.count ?? 0)
  add('localSearch', 'searchLibrary', '搜索本地音乐', 'Search local music', () => edit(prefix('localSearch')), undefined, tr('本地 歌名', 'local title'), '本地搜索', true)
  add('filter', 'listFilter', '页内筛选', 'Filter this page', () => edit(prefix('filter')), needList, undefined, '过滤', true)
  add('playVisible', 'playAll', '播放当前列表中的曲目', 'Play visible tracks', () => selection?.visible('play'), needsRows, visible)
  add('enqueueVisible', 'appendVisible', '追加当前列表到队尾', 'Enqueue visible tracks', () => selection?.visible('append'), needsRows, visible)
  add('insertVisible', 'insertVisible', '下一首播放当前列表', 'Play visible tracks next', () => selection?.visible('insert'), needsRows, visible)
  add('sort-default', 'resetSort', '恢复默认顺序', 'Restore default order', () => set({ sort: '' }), clearFilter)
  for (const [id, , zh, english] of sorts) add('sort-' + id, 'sortField', '按' + zh + '排序', 'Sort by ' + english, () => set({ sort: id }), clearFilter, p.sort === id ? tr('当前', 'Current') : undefined)
  add('sortDirection', 'switchSort', '切换排序方向', 'Reverse sort direction', () => set({ desc: !p.desc }), sorted)
  add('sortAscending', 'sortAscending', '升序排列', 'Sort ascending', () => set({ desc: false }), sorted)
  add('sortDescending', 'sort', '降序排列', 'Sort descending', () => set({ desc: true }), sorted)
  add('saveSort', 'saveOrder', '保存当前歌单排序', 'Save playlist order', async () => {
    if ((await askUser({
      kind: 'playlist',
      title: tr('保存当前顺序？', 'Save this order?'),
      description: tr('将用当前排序更新「' + selection?.playlist + '」的原始顺序。', 'Replace the original order in “' + selection?.playlist + '” with the current sort.'),
      confirm: tr('保存', 'Save')
    })) === 'confirm') selection?.saveSort()
  }, sorted)
  add('removeSelected', 'listRemove', '从歌单移除所选曲目', 'Remove selection from playlist', async () => {
    if ((await askUser({
      kind: 'remove',
      title: tr('从「' + selection?.playlist + '」移除 ' + selection?.selected + ' 首曲目？', 'Remove ' + selection?.selected + ' tracks from “' + selection?.playlist + '”?'),
      description: tr('本地文件和其他歌单会保留。', 'Files and other playlists are kept.'), confirm: tr('移除', 'Remove')
    })) === 'confirm') selection?.remove()
  }, needPlaylist || needSelection)
  const selected = String(selection?.selected ?? 0)
  add('listAll', 'selectAll', '全选曲目', 'Select all tracks', () => selection?.selectAll(), needsRows, visible)
  add('listInvert', 'invertSelection', '反选曲目', 'Invert selection', () => selection?.invert(), needsRows)
  add('listClear', 'clearSelection', '取消选择', 'Clear selection', () => selection?.clear(), needSelection)
  add('playSelected', 'playSelection', '播放所选', 'Play selection', () => selection?.play(), needSelection, selected)
  add('appendSelected', 'append', '所选曲目追加到队尾', 'Enqueue selection', () => selection?.append(), needSelection, selected)
  add('insertSelected', 'playNext', '所选曲目下一首播放', 'Play selection next', () => selection?.insert(), needSelection, selected)
  add('likeSelected', 'selectionLike', '切换所选曲目的收藏状态', 'Toggle favorites for selection', () => selection?.like(), needSelection, selected)
}
