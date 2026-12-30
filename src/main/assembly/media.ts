import { active, type State } from '../../shared/model'
import type { TempoState } from '../../shared/foliaDirector'
import { privateMode } from '../../shared/playHistory'
import { artwork } from '../../services/catalogue/discover'
import { sheetImage } from '../../services/catalogue/sheets'
import type { Connections } from '../integrations/connections'
import type { SourceAccounts } from '../integrations/sourceAccounts'
import type { Library } from '../library/library'
import type { createTrackRegistry } from '../library/trackRegistry'
import { setupProtocol } from '../playback/media'
import type { AudioCache } from '../playback/mediaBuffer'
import type { createMixServices } from '../playback/mixServices'
import type { PlaybackSession } from '../playback/session'

type ProtocolServices = {
  root: string
  cache: string
  profile: string
  lib: Pick<Library, 's' | 'data'>
  audioCache: AudioCache
  playback: Pick<PlaybackSession, 'protocol' | 'external'>
  tracks: Pick<ReturnType<typeof createTrackRegistry>, 'catalogueView' | 'registeredCover' | 'directoryArt'>
  connections: Pick<Connections, 'streamSong'>
  accounts: () => Pick<SourceAccounts, 'avatar' | 'startupCheck'> | undefined
  mix: Pick<ReturnType<typeof createMixServices>, 'autoMix' | 'styleDirector'>
  isExiting: () => boolean
}

// 仅当前会话仍在等待的节拍任务可使用录音。隐私状态和在线授权在请求抵达时重新读取。
export function tempoAccess(
  s: State,
  pending: Pick<TempoState, 'session' | 'job'> | undefined,
  id: string, session: number, job: number
) {
  if (
    pending?.job !== job || pending.session !== s.session || s.session !== session ||
    active(s)?.id !== id || privateMode(s) || s.privateTrack
  ) return
  return s.prefs.foliaDisplay.director?.detection?.online ? 'online' : 'cached'
}

export function bindMediaProtocol({
  root, cache, profile, lib, audioCache, playback, tracks, connections, accounts, mix, isExiting
}: ProtocolServices) {
  const s = lib.s
  const { autoMix, styleDirector } = mix
  const { directoryArt, registeredCover, catalogueView: { avatars, galleryArt } } = tracks

  // 账号图片与本地匹配属于独立命名空间，未找到时不能退回公共封面。
  function cover(id: string) {
    if (isExiting()) return
    if (id.startsWith('local-')) return artwork(lib.data[id.slice(6)]?.localMatch?.cover)
    if (id.startsWith('avatar-account-')) return accounts()?.avatar(id)
    return registeredCover(id) || avatars.get(id) || galleryArt.get(id) || sheetImage(id)
  }

  const { get, prefs, quality, watch, prepareNext } = playback.protocol
  setupProtocol(
    root, cache, get, cover, prefs, quality, watch, audioCache, profile,
    (track, response, session, delivered) => autoMix.observe(track, response, session, s, delivered),
    prepareNext,
    source => accounts()?.startupCheck(source),
    (id, signal) => directoryArt.recover(id, signal),
    (id, req) => connections.streamSong(id, req),
    (id, session, job) => isExiting() || playback.external
      ? undefined : tempoAccess(s, styleDirector.status, id, session, job)
  )
}
