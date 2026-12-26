import { account } from './account'
import { completeMiguTrack } from './songs'
import { miguArtistVideo, miguLinkedVideo } from './video'
import { miguInfo } from '../../catalogue/miguInfo'
import { sectionFields } from '../../catalogue/songSections'
import { hints } from './hints'
import { search, searchPage, decode, enrich } from './search'
import { lyrics } from './lyrics'
import { media } from './playback'
import { migu as browse } from './browse'
import type { SourceAdapter } from '../contract'
import { recommendation } from './recommendation'

export default {
  recommendation,
  account,
  completeTrack: completeMiguTrack,
  async enrich(tracks, signal, full) {
    if (full) await enrich(tracks, signal, true)
  },
  artistVideo: miguArtistVideo,
  linkedVideo: miguLinkedVideo,
  async songSections(track, signal) {
    const id = String(track.remote?.id || '')
    if (!/^[a-z0-9_-]{1,120}$/i.test(id)) return []
    const info = await miguInfo(id, signal)
    // chorusStartTime is in milliseconds. Audition offsets are unrelated seconds.
    return String(info.copyrightId) === id ? sectionFields('MG', info, track.duration) : []
  },
  hints,
  search,
  searchPage,
  decode,
  lyrics,
  media,
  browse,
  page(t, id) {
    // The web song page takes an audio copyright ID, never an MV content ID.
    return t.video ? '' : 'https://music.migu.cn/v3/music/song/' + id
  }
} satisfies SourceAdapter
