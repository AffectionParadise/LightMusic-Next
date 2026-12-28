import { account } from './account'
import { liveResponse } from './live'
import { station } from './fm'
import { web } from './web'
import { clean } from '../../media/remote'
import { capture } from './capture'
import { fmId, replayId } from '../../../shared/ximalaya'
import { program } from './podcast'
import { browse } from './browse'
import { userDirectories } from './userDirectory'
import { search, decode } from './search'
import { link } from './playback'
import type { SourceAdapter } from '../contract'

export default {
  account,
  directBrowse: ['userDescId', 'userRecommendedId', 'radioDescId', ...userDirectories.keys()],
  live: liveResponse,
  capture,
  async stationInfo(id, signal) {
    const t = await station(id, signal)
    return {
      id,
      name: t.name,
      by: t.programName,
      image: t.coverLarge || t.coverSmall,
      plays: t.playCount,
      tags: ['FM']
    }
  },
  async hints(_kind, _term, signal) {
    const data = await web('search/hotWord?size=50', signal)
    return Array.isArray(data.hots) ? data.hots.map(clean).filter(Boolean) : []
  },
  search,
  program,
  decode,
  link,
  browse,
  page(_t, id) {
    const replay = replayId.exec(id)
    if(replay) return 'https://www.ximalaya.com/radio/'+replay[1]
    if (fmId.test(id)) return 'https://www.ximalaya.com/radio/' + id.slice(3)
    return 'https://www.ximalaya.com/sound/' + id
  }
} satisfies SourceAdapter
