import { isSelectableSource, musicSearchChannels } from '../../../../shared/sources'
import { sourcesFor } from '../../../../shared/catalogue'
import type { IconName } from '../../ui/Controls'

export const searchIcons = {
  music: 'songSearch',
  programSearch: 'episodeSearch',
  lyricSearch: 'lyricSearch',
  artist: 'artistSearch',
  album: 'albumSearch',
  playlist: 'playlistSearch',
  radio: 'radioSearch',
  user: 'userSearch',
  mv: 'videoSearch',
  rank: 'searchCharts'
} as const satisfies Record<string, IconName>

export function searchSources(kind: string) {
  const keys = (kind === 'music' ? musicSearchChannels : sourcesFor(kind)).filter(isSelectableSource)
  return kind.endsWith('Id') ? keys : ['ALL', ...keys]
}
