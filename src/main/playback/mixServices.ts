import type { Local, State } from '../../shared/model'
import { estimateTempo } from '../../shared/foliaDirector'
import { isSingleRepeat } from '../../core/queue'
import { lyrics } from '../../services/online'
import { AutoMix } from './autoMix'
import { hasNative } from './foliaNative'
import { FoliaScanController } from './foliaScan'
import type { AudioCache } from './mediaBuffer'
import { MixInstaller } from './mixInstaller'
import { mixInventory } from './mixInventory'
import type { PlaybackSession } from './session'
import { StemSource } from './stemSource'
import { StyleDirector } from './styleDirector'

type MixOptions = {
  root: string
  cache: string
  profile: string
  audioCache: AudioCache
  state: () => State
  playback: () => Pick<PlaybackSession, 'recording' | 'currentPrefs'>
  lookup: (id: string) => Local | undefined
  isExiting: () => boolean
  notify: () => void
}

// 安装器早于曲库和播放会话创建。取状态和当前录音时须使用此刻已接管的实例。
export function createMixServices(options: MixOptions) {
  const { root, cache, profile, audioCache, state, playback, lookup, isExiting, notify } = options
  const mixInstaller = new MixInstaller(
    profile,
    (status) => {
      const s = state()
      s.mixInstall = status
      if (status?.state !== 'downloading') void refreshMixFiles()
      if (status?.state === 'done') {
        autoMix.invalidate()
        syncAutoMix()
      }
      if (!isExiting()) notify()
    },
    fetch,
    hasNative()
  )
  const stemSource = new StemSource(root, cache, () => mixInstaller.dir)
  const styleDirector = new StyleDirector()
  const foliaScan = new FoliaScanController(
    root,
    cache,
    () => mixInstaller.dir,
    () => {
      const s = state()
      const scan = s.foliaScan
      if (
        scan?.session === s.session &&
        scan.data?.beatTimes.length &&
        s.prefs.foliaDisplay.director?.strategy === 'bpm'
      )
        styleDirector.measured(s.prefs, s.session, estimateTempo(scan.data.beatTimes))
      if (!isExiting()) notify()
    },
    {
      key: (track) => (state().lxPlayback?.used ? '' : audioCache.key(track, playback().currentPrefs(), true)),
      read: (key, signal) => audioCache.mixInput(key, signal)
    }
  )
  const autoMix = new AutoMix(
    root,
    cache,
    () => mixInstaller.dir,
    audioCache,
    notify,
    async (track, signal) => (await lyrics(track, signal))?.lyric
  )
  const refreshMixFiles = mixInventory(mixInstaller, state, isExiting, () => {
    syncAutoMix()
    notify()
  }, notify)

  function syncAutoMix() {
    if (isExiting()) return
    const s = state()
    const local = playback().recording()
    if (!stemSource.active(s, local) || s.prefs.foliaAnalysis !== true) foliaScan.sync(s, local)
    mixInstaller.ensureNeural(s.prefs, s.mixFiles)
    const fade = s.prefs.transition === 'crossfade' && isSingleRepeat(s)
    if (
      fade ||
      autoMix.preparingFade ||
      s.repeatFade ||
      s.prefs.transition === 'automix' ||
      s.autoMix ||
      s.mixDevices
    ) {
      autoMix.sync(s, local, isSingleRepeat(s) ? local : lookup(s.next ?? ''), playback().currentPrefs())
    }
  }
  return { mixInstaller, stemSource, styleDirector, foliaScan, autoMix, syncAutoMix, refreshMixFiles }
}
