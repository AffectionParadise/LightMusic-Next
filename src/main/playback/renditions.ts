import type { VideoProbe } from './videoProbe'
import type { SongLyrics } from './songLyrics'
import { matchesPlaybackRequest } from './requestIdentity'
import { isXmLive } from '../../shared/ximalaya'
import {
  preferredAudio,
  streamTier,
  deliveredLevel,
  type AudioLevel
} from '../../shared/quality'
import { createRenditionPicker } from './renditionPicker'
import { createRenditionWarmup, type WarmTrack } from './renditionWarmup'
import { belowPreference, chooseRendition, improvesPlayback } from '../../core/playbackChoice'
import type { BrowserWindow } from 'electron'
import type { FoliaScanController } from './foliaScan'
import { active } from '../../shared/model'
import type { Local } from '../../shared/model'
import { displayLyrics } from '../work'
import type { Output } from '../../services/media/wasapi'
import { isSingleRepeat } from '../../core/queue'
import { trackChanged } from '../../core/queueTransfer'
import { type Library, publicInfo } from '../library/library'
import { NotAvailable } from '../../services/media/mediaPolicy'
import { createPreparedRendition } from './preparedRendition'
import type { setupProtocol } from './media'
import {
  alternativeBatches,
  lyrics,
  mediaIssue
} from '../../services/online'
import { sourceManifest } from '../../shared/sources'
import type { AutoMix } from './autoMix'

export function createRenditions({
  lib,
  refresh,
  broadcast,
  sink,
  autoMix,
  foliaScan,
  mainWindow,
  video,
  songLyrics,
  select,
  cancelSkip,
  startMePlayback,
  playbackFailure,
  reopen
}: {
  lib: Library
  refresh: () => void
  broadcast: (channel: string, value: unknown, aux?: boolean) => void
  sink: Output
  autoMix: AutoMix
  foliaScan: FoliaScanController
  mainWindow: () => BrowserWindow | undefined
  video: VideoProbe
  songLyrics: SongLyrics
  select: (key: string, play: boolean, time: number) => void
  cancelSkip: () => void
  startMePlayback: () => boolean
  playbackFailure: (reason: string) => void
  reopen: () => number
}) {
  const s = lib.s
  let lastMediaError: { session: number; reason: string; providerPlayer: boolean } | undefined
  const currentMediaError = () => (lastMediaError?.session === s.session ? lastMediaError.reason : '')
  let replacement: Local | undefined, lookup: AbortController | undefined
  // 字节范围探测成功后，解码器下次请求仍可能失败。队列项改变前避免自动重试失败版本。
  const failedVersions = new Set<string>()

  // 音质检查为可选操作，不得中断可用流、覆盖手选项或在恢复原流后循环重试。
  let checkedSession = -1
  let upgradeOrigin: { session: number; label: string | undefined } | undefined
  let upgradeTask: AbortController | undefined
  let seekRetry: ReturnType<typeof setTimeout> | undefined
  function cancelSeekRetry() {
    clearTimeout(seekRetry)
    seekRetry = undefined
  }
  let failureTask: AbortController | undefined
  let providerFallback = false
  let manualSource = false
  let playbackLevel: AudioLevel | undefined
  function playbackPrefs(level?: AudioLevel) {
    return level === undefined ? s.prefs : { ...s.prefs, playQuality: level, preferLossless: false }
  }
  const warmup = createRenditionWarmup(s, mainWindow)
  const menuOwner = createRenditionPicker({
    s,
    lookup: (id) => lib.data[id],
    getReplacement: () => replacement,
    playbackPrefs,
    beforeOpen() {
      cancelSeekRetry()
      if (upgradeTask) checkedSession = -1
      upgradeTask?.abort()
    }
  })
  const { menuTrack, matchingReference, probeRecording, probeStream, cancelSourceMenu } = menuOwner

  function checkPlaybackQuality() {
    if (!s.playing || s.stopping) return
    // 暂停时只记录最新回报，恢复播放时再决定是否要退回原轨。
    if (upgradeOrigin?.session === s.session && deliveredLevel(s.actualQuality) !== undefined)
      return restoreAfterUpgrade(s.actualQuality)
    const t = active(s)
    if (
      !s.prefs.autoUpgrade ||
      seekRetry ||
      failureTask ||
      s.session !== s.startedSession ||
      checkedSession === s.session ||
      replacement ||
      manualSource ||
      menuOwner.current ||
      !t?.source ||
      sourceManifest(t.source)?.group === 'program' ||
      !!t.programId ||
      t.video ||
      !t.title ||
      !t.artist ||
      !t.album ||
      !(t.duration > 0) ||
      !belowPreference(s.actualQuality, preferredAudio(s.prefs))
    )
      return
    checkedSession = s.session
    void switchSource('upgrade')
  }
  function restoreAfterUpgrade(label?: string) {
    if (s.session !== upgradeOrigin?.session || !replacement || !s.playing) return false
    // 续播只和接管前的实测档位比较。解码失败时即使之前测得高码率也要恢复原录音。
    if (label && improvesPlayback(upgradeOrigin.label, label, preferredAudio(s.prefs))) return false
    select(s.current, true, s.time)
    checkedSession = s.session
    refresh()
    return true
  }
  async function switchSource(
    request:
      | 'failure'
      | 'upgrade'
      | { token: string; session: number; id: string; quality?: AudioLevel } = 'failure'
  ) {
    const choice = typeof request === 'string' ? undefined : request
    const automatic = !choice
    const upgrade = request === 'upgrade'
    const t = active(s),
      session = s.session,
      entry = s.current
    const en = s.prefs.language === 'en'
    const expired = en ? 'Track changed. Reopen the source picker.' : '曲目已变更，请重新打开换源窗口'
    if (!t?.source || t.video) return automatic ? '' : expired
    const menu = choice ? menuOwner.current : undefined
    let chosen: Local | undefined
    if (choice) {
      if (!menu || menu.session !== session || choice.session !== session || menu.token !== choice.token)
        return expired
      chosen = menuTrack(menu, choice.id)
      if (!chosen) return expired
    }
    lookup?.abort()
    const task = (lookup = new AbortController())
    if (upgrade) upgradeTask = task
    if (request === 'failure') failureTask = task
    const cancelled = () => lookup !== task || task.signal.aborted || menu?.control.signal.aborted || session !== s.session || entry !== s.current
    try {
      const signals = [task.signal, AbortSignal.timeout(automatic ? 11000 : s.prefs.mediaTimeout * 1000)]
      if (menu) signals.push(menu.control.signal)
      const signal = AbortSignal.any(signals)
      if (automatic && replacement) failedVersions.add(replacement.id)
      const preferred = preferredAudio(s.prefs)
      const probeResult = choice && menu?.probes.get(choice.id)
      const verified = probeResult?.verified.find((o) => o.level === choice?.quality)
      const expected = verified?.tier
      // 确认当前播放的同一版本时避免二次网络请求，以免慢网下中断播放。
      if (
        choice &&
        verified &&
        chosen === (replacement || lib.data[t.id]) &&
        s.playing &&
        s.startedSession === session &&
        !s.deferred &&
        !s.error &&
        !s.lxPlayback?.used &&
        s.embeddedSource === probeResult?.via &&
        s.actualQuality === verified.label &&
        deliveredLevel(s.actualQuality) === expected
      ) {
        cancelSourceMenu()
        failedVersions.clear()
        manualSource = true
        upgradeOrigin = undefined
        playbackLevel = choice.quality
        return ''
      }
      const batches = chosen
        ? [[chosen]]
        : alternativeBatches(matchingReference(t), signal, upgrade ? 'upgrade' : 'automatic')
      for await (const candidates of batches) {
        if (cancelled() || (automatic && !s.playing)) return automatic ? '' : expired
        // 播放期间由第二解码器完成校验，用户选择前无需额外探测。
        const manualHandoff =
          !!choice && s.playing && s.startedSession === session && !s.deferred && !s.error
        const probe = automatic ? probeRecording : probeStream
        let selection: { track: Local; request?: AudioLevel } | undefined
        let stage: WarmTrack | undefined
        if (chosen) {
          selection = { track: chosen, request: choice?.quality }
          if (manualHandoff) {
            stage = await warmup.warmTrack(chosen, signal, false, choice?.quality, expected)
            if (stage && !stage.take()) stage = undefined
          } else {
            const label = await probe(chosen, signal, choice?.quality ?? preferred)
            if (expected !== undefined && deliveredLevel(label) !== expected)
              return en
                ? 'The provider changed quality. Recheck the source.'
                : '音源返回的音质已变化，请重新检测'
            if (cancelled() || signal.aborted) return expired
          }
        } else {
          const eligible = candidates.filter((c) => !failedVersions.has(c.id))
          while (eligible.length && !signal.aborted) {
            selection = await chooseRendition(
              eligible,
              preferred,
              signal,
              probe,
              upgrade,
              upgrade ? s.actualQuality : undefined
            )
            if (cancelled() || !s.playing) return ''
            if (!selection || !upgrade) break
            if (!s.prefs.autoUpgrade || !belowPreference(s.actualQuality, preferredAudio(s.prefs)))
              return ''
            stage = await warmup.warmTrack(selection.track, signal, true, selection.request)
            if (stage && !stage.take()) stage = undefined
            if (cancelled() || !s.playing) return ''
            if (stage) break
            // 范围探测成功仍可能在当前播放位置降级或失败。保持原轨，逐个尝试其余精确匹配一次。
            eligible.splice(eligible.indexOf(selection.track), 1)
            selection = undefined
          }
          if (!selection) {
            signal.throwIfAborted()
            continue
          }
        }
        const candidate = selection.track
        if (manualHandoff && (!stage || cancelled())) {
          if (menu !== menuOwner.current || session !== s.session) return expired
          if (task.signal.aborted)
            return en ? 'Switch cancelled. Playback unchanged.' : '换源已取消，当前播放未变'
          if (expected !== undefined)
            return en
              ? 'Could not verify the selected quality. Playback unchanged.'
              : '未能确认所选音质，已保留当前播放'
          return en
            ? 'Could not prepare this source. Playback unchanged.'
            : '新音源未能就绪，已保留当前播放'
        }
        const original = candidate.id === t.id
        cancelSkip()
        cancelSourceMenu()
        // 预备切换可在同一会话内更换活动解码器，旧备用轨和所选版本已不再反映当前循环。
        if (isSingleRepeat(s)) {
          foliaScan.stop()
          autoMix.stop()
          prepared.cancel()
        }
        if (!automatic) failedVersions.clear()
        manualSource = !automatic
        if (!automatic) providerFallback = false
        playbackLevel = selection.request
        replacement = original ? undefined : candidate
        lastMediaError = undefined
        if (!s.duration && candidate.duration) s.duration = candidate.duration
        s.actualSource = replacement?.source
        s.actualRecording = replacement ? publicInfo(replacement) : undefined
        s.handoff = stage?.id
        s.embeddedSource = stage?.via
        s.lxPlayback = stage?.lx
        upgradeOrigin = upgrade ? { session, label: s.actualQuality } : undefined
        s.actualQuality = stage?.label
        // 预备切换保留播放时钟、歌词滚动和 WASAPI 设备，通过唯一交接标识选中已播放的轨道。
        if (!stage) {
          // 音源失败时音频工作线程可能已在输出静音，使旧解码器令牌失效即可，无需重启输出端。
          if (request === 'failure' && s.startedSession !== session && s.pcmSession === undefined)
            sink.continueOpening(session, session + 1)
          s.pcmSession = undefined
          reopen()
        }
        s.playing = automatic || s.playing || !!s.error
        s.error = ''
        const key = s.session
        s.deferred = false
        refresh()
        if (!s.lines.length)
          void lyrics(candidate)
            .then((l) => {
              if (
                l?.lyric &&
                lookup === task &&
                !task.signal.aborted &&
                entry === s.current &&
                key === s.session &&
                (replacement || lib.data[t.id]) === candidate &&
                !s.lines.length &&
                !songLyrics.manual(key)
              ) {
                displayLyrics(s, refresh, l)
                refresh()
              }
            })
            .catch(() => {})
        return ''
      }
    } catch {
      if (cancelled()) return automatic ? '' : expired
    } finally {
      if (upgradeTask === task) upgradeTask = undefined
      if (failureTask === task) failureTask = undefined
    }
    if (upgrade) return ''
    if (cancelled()) return automatic ? '' : expired
    if (!automatic)
      return en ? 'This version is unavailable. Try another source.' : '该版本暂时无法播放，请选择其他音源'
    if (s.playing)
      finishAudioFailure(
        currentMediaError() ||
          (s.prefs.language === 'en'
            ? 'No matching playable recording'
            : '当前来源不可播放，未找到匹配版本')
      )
    return s.prefs.language === 'en' ? 'No matching playable recording' : '未找到可播放的匹配版本'
  }
  function finishAudioFailure(reason: string) {
    if (providerFallback && startMePlayback()) return
    playbackFailure(reason)
  }
  function recoverAudio(reason: string) {
    if (!s.playing || (failureTask && !failureTask.signal.aborted)) return
    cancelSeekRetry()
    if (restoreAfterUpgrade()) return
    upgradeTask?.abort()
    const track = active(s)
    if (!replacement)
      providerFallback = lastMediaError?.session === s.session && lastMediaError.providerPlayer
    // 受限节目仍可能有独立可播副本。替代来源探测后失败也要保留站点播放器。
    if (s.prefs.autoSwitch && track?.source && !isXmLive(track)) void switchSource()
    else finishAudioFailure(currentMediaError() || reason)
  }
  function clearPlaybackSource() {
    cancelSeekRetry()
    replacement = undefined
    lastMediaError = undefined
    providerFallback = false
    upgradeOrigin = undefined
    s.handoff = undefined
    manualSource = false
    playbackLevel = undefined
    failedVersions.clear()
    s.actualSource = undefined
    s.actualRecording = undefined
    s.embeddedSource = undefined
    s.lxPlayback = undefined
    s.actualQuality = undefined
    s.biliDelivery = undefined
  }
  type Protocol = Parameters<typeof setupProtocol>
  const get: Protocol[2] = (id) => {
    const warming = warmup.current
    if (warming?.id === id) return warming.track
    // 恢复原录音后仍通过预备标识提供服务，包括接管后的解码器发起的范围请求。
    if (s.handoff === id) id = active(s)?.id || ''
    return replacement && active(s)?.id === id ? replacement : lib.data[id]
  }
  const prepared = createPreparedRendition({
    s,
    lookup: (id) => lib.data[id],
    recording: get,
    probeRecording,
    broadcast,
    adopt(substitute) {
      replacement = substitute.track
      playbackLevel = substitute.request
      s.actualSource = replacement.source
      s.actualRecording = publicInfo(replacement)
    }
  })
  const { prepareNext, takeNext, syncNext } = prepared
  const prefs: Protocol[4] = (id) => {
    const warming = warmup.current
    if (id && warming?.id === id) return playbackPrefs(warming.level)
    return id && (id === s.handoff || id === active(s)?.id) ? playbackPrefs(playbackLevel) : s.prefs
  }
  const quality: Protocol[5] = (id, track, label, via, lx, session, delivery) => {
    if (prepared.owns(id, session)) return prepared.quality(id, track, label, via, lx)
    const warming = warmup.current
    if (warming?.id === id && warming.track === track) {
      if (!matchesPlaybackRequest(s, session)) return
      const measured = streamTier(label)
      if (!warming.label || measured) Object.assign(warming, { label, via, lx })
      if (warming.upgrade && measured && !improvesPlayback(s.actualQuality, label, preferredAudio(s.prefs)))
        warming.done(false)
      return
    }
    if (id === s.handoff) {
      id = active(s)?.id || ''
      // 跳转后的范围响应可能只有容器名，不能抹掉同一解码器已验证的码率。
      if (s.actualQuality && !streamTier(label) && streamTier(s.actualQuality)) label = s.actualQuality
    }
    if (
      !matchesPlaybackRequest(s, session) ||
      (!label && !via && !lx && !s.lxPlayback && !delivery) ||
      active(s)?.id !== id ||
      (replacement || lib.data[id]) !== track ||
      (s.actualQuality === label &&
        s.biliDelivery === delivery &&
        s.embeddedSource === via &&
        s.lxPlayback?.used === lx?.used &&
        s.lxPlayback?.name === lx?.name &&
        s.lxPlayback?.httpStatus === lx?.httpStatus)
    )
      return
    s.lxPlayback = lx
    s.embeddedSource = via
    s.actualQuality = label
    s.biliDelivery = delivery
    if (checkPlaybackQuality()) return
    if (
      label &&
      !replacement &&
      !track.video &&
      track.source &&
      s.tracks[id] &&
      (!via || via === track.source)
    ) {
      track.lastQuality = s.tracks[id].lastQuality = label
      trackChanged(s, id)
      lib.later()
    }
    broadcast('state', s)
  }

  const watch: NonNullable<Protocol[6]> = (id, track, requestSession, preview) => {
    if (prepared.owns(id, requestSession)) return prepared.watch(id, track)
    if (id === s.handoff) id = active(s)?.id || ''
    const session = s.session
    const handoff = s.handoff
    const entry = s.current
    const report = video.reportFor(id, track, preview)
    return (e, timeout) => {
      report(e, timeout)
      // 预览、旧会话和未接管的预备轨不能改变当前录音的失败原因。
      if (preview != null || !matchesPlaybackRequest(s, requestSession)) return
      if (s.handoff !== handoff || s.current !== entry) return
      if (s.session !== session || active(s)?.id !== id || (replacement || lib.data[id]) !== track) return
      lastMediaError = e
        ? {
            session,
            reason: mediaIssue(e, s.prefs.language === 'en', timeout),
            providerPlayer:
              e instanceof NotAvailable &&
              ((track.source === 'ME' && e.detail === 'protected') ||
                (track.source === 'XM' && e.detail === 'xm-player'))
          }
        : undefined
    }
  }
  function settings(
    qualityChanged: boolean,
    autoUpgrade: boolean,
    disableSwitch: boolean,
    external: boolean
  ) {
    if (!external && qualityChanged && active(s)?.source && !active(s)?.video) {
      cancelSeekRetry()
      // 重新打开同一录音，包括手选替代版本。
      cancelSourceMenu()
      cancelSkip()
      lookup?.abort()
      sink.stop()
      s.outputInfo = ''
      s.handoff = undefined
      upgradeOrigin = undefined
      playbackLevel = undefined
      s.actualQuality = undefined
      s.embeddedSource = undefined
      s.lxPlayback = undefined
      s.stopping = false
      s.pcmSession = undefined
      reopen()
      s.deferred = !s.playing
    }
    if (disableSwitch && failureTask && !failureTask.signal.aborted) {
      failureTask.abort()
      if (s.playing && !s.stopping)
        finishAudioFailure(
          currentMediaError() || (s.prefs.language === 'en' ? 'Track unavailable' : '当前曲目播放失败')
        )
    }
    if (autoUpgrade !== s.prefs.autoUpgrade) {
      cancelSeekRetry()
      upgradeTask?.abort()
      checkedSession = -1
      checkPlaybackQuality()
    }
  }
  const picker = {
    findSources: menuOwner.findSources,
    inspect: menuOwner.inspect,
    warmed(id: unknown, ok: unknown) {
      const warming = warmup.current
      if (warming && warming.id === id) warming.done(ok === true)
    },
    cancel(token: unknown) {
      if (!menuOwner.current || menuOwner.current.token !== token) return
      cancelSourceMenu()
      checkPlaybackQuality()
    }
  }
  function cancel() {
    cancelSeekRetry()
    lookup?.abort()
    cancelSourceMenu()
  }
  return {
    get,
    prefs,
    quality,
    watch,
    prepareNext,
    switchSource,
    checkPlaybackQuality,
    recoverAudio,
    clearPlaybackSource,
    settings,
    picker,
    takeNext,
    syncNext,
    cancel,
    get replacement() {
      return replacement
    },
    currentPrefs: () => playbackPrefs(playbackLevel),
    beforeSeek() {
      if (menuOwner.current) lookup?.abort()
      // 目录和探测与进度无关。只有预热已绑定旧位置时才撤销，连续拖动结束后只复核一次。
      else if (warmup.current?.upgrade || seekRetry) {
        upgradeTask?.abort()
        checkedSession = -1
        cancelSeekRetry()
        const session = s.session, key = s.current
        seekRetry = setTimeout(() => {
          seekRetry = undefined
          if (s.session === session && s.current === key) checkPlaybackQuality()
        }, 350)
      }
    },
    interrupt() {
      cancelSeekRetry()
      lookup?.abort()
      upgradeTask?.abort()
    },
    pause() {
      if (upgradeTask) checkedSession = -1
    },
    close() {
      cancel()
      prepared.cancel()
      warmup.current?.cancel()
    }
  }
}
