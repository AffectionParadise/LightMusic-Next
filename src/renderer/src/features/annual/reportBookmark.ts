import type { ReportSelection } from '../../../../core/historyView'
import type { Query } from '../../../../core/listeningRange'
import type { LibraryDimension } from '../../../../core/listeningLibrary'
import type { PlayDimension } from '../../../../core/listeningDetails'

export type ReportBookmark = {
  query?: Query
  selection?: ReportSelection
  fullReport?: boolean
  metric?: 'time' | 'average' | 'count'
  segment?: number
  artists?: boolean
  ranking?: 'time' | 'days' | 'months'
  artistName?: string
  plays?: boolean
  playView?: PlayDimension | 'albumName'
  catalog?: boolean
  libraryView?: LibraryDimension
  footprints?: boolean
  matrix?: boolean
  weekCell?: number
  bucket?: number
  scroll?: number
  anchor?: string
  info?: boolean
}

// 切换统计周期只清除当前周期的面板、排名和返回锚点，保留用户选中的历史范围。
export function changeReportRange(bookmark: ReportBookmark, query: Query) {
  Object.assign(bookmark, {
    query,
    segment: undefined,
    metric: undefined,
    bucket: undefined,
    artists: false,
    ranking: 'time',
    artistName: undefined,
    playView: undefined,
    libraryView: undefined,
    footprints: false,
    matrix: false,
    weekCell: undefined,
    anchor: undefined,
    scroll: 0
  } satisfies Partial<ReportBookmark>)
}
