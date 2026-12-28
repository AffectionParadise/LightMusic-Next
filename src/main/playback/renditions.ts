import type { VideoProbe } from './videoProbe'
import type { SongLyrics } from './songLyrics'
import { matchesPlaybackRequest } from './requestIdentity'
import { isXmLive } from '../../shared/ximalaya'
import {
  preferredAudio,
  streamTier,
  deliveredLevel,
  type AudioLevel,
  type SourceProbe
} from '../../shared/quality'
import { inspectSourceQuality } from '../../core/sourceQuality'
import { belowPreference, chooseRendition } from '../../core/playbackChoice'
import type { BrowserWindow } from 'electron'
import type { FoliaScanController } from './foliaScan'
import { active } from '../../shared/model'
import type { Local, LxPlayback } from '../../shared/model'
import { displayLyrics } from '../work'
import type { Output } from '../../services/media/wasapi'
import { isSingleRepeat } from '../../core/queue'
import { trackChanged } from '../../core/queueTransfer'
import { type Library, publicInfo } from '../library/library'
import { NotAvailable } from '../../services/media/mediaPolicy'
import { NextSource } from './nextSource'
import { type setupProtocol, playbackStream } from './media'
import {
  alternativeBatches,
  alternatives,
  deliveredSource,
  qualityLabel,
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
  type SourceMenu = {
    token: string
    session: number
    control: AbortController
    choices: Local[]
    probes: Map<string, SourceProbe>
  }
  let sourceMenu: SourceMenu | undefined

  // 音质检查为可选操作，不得中断可用流、覆盖手选项或在恢复原流后循环重试。
  let checkedSession = -1,
    upgradedSession = -1
  let upgradeTask: AbortController | undefined
  let failureTask: AbortController | undefined
  let providerFallback = false
  let manualSource = false
  let playbackLevel: AudioLevel | undefined
  function playbackPrefs(level?: AudioLevel) {
    return level === undefined ? s.prefs : { ...s.prefs, playQuality: level, preferLossless: false }
  }
  // 独立媒体元素在当前播放位置解码目标录音前保持原流。仅自动升级须达到首选档位，手选可主动降档。
  type WarmTrack = {
    level?: AudioLevel
    upgrade: boolean
    id: string
    track: Local
    label?: string
    via?: string
    lx?: LxPlayback
    done: (ok: boolean) => void
  }
  let warming: WarmTrack | undefined
  let warmSequence = 0
  function warmTrack(
    track: Local,
    signal: AbortSignal,
    upgrade: boolean,
    level?: AudioLevel,
    expected?: AudioLevel
  ) {
    signal.throwIfAborted()
    const win = mainWindow()
    if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return
    const main = win.webContents
    const id = 'handoff-' + ++warmSequence
    const session = s.session
    return new Promise<WarmTrack | undefined>((resolve) => {
      const cancel = () => done(false)
      function done(ok: boolean) {
        const item = warming
        if (item?.id !== id) return
        clearTimeout(timer)
        signal.removeEventListener('abort', cancel)
        warming = undefined
        if (
          ok &&
          s.playing &&
          s.session === session &&
          (expected === undefined || deliveredLevel(item.label) === expected) &&
          (!upgrade ||
            (s.prefs.autoUpgrade &&
              belowPreference(s.actualQuality, preferredAudio(s.prefs)) &&
              streamTier(item.label) &&
              !belowPreference(item.label, preferredAudio(s.prefs))))
        ) {
          resolve(item)
        } else {
          if (!main.isDestroyed()) main.send('warm-audio', { id, session, cancel: true })
          resolve(undefined)
        }
      }
      const timer = setTimeout(cancel, 8500)
      warming = { id, track, done, upgrade, level }
      signal.addEventListener('abort', cancel, { once: true })
      main.send('warm-audio', { id, session, duration: track.duration })
    })
  }

  async function inspectSource(menu: SourceMenu, track: Local) {
    menu.probes.delete(track.id)
    let via: string | undefined
    const signal = AbortSignal.any([menu.control.signal, AbortSignal.timeout(15000)])
    const result = await inspectSourceQuality(track.source, signal, async (level, attempt) => {
      const response = await playbackStream(track, 'bytes=0-16383', attempt, playbackPrefs(level))
      try {
        const label = qualityLabel(track, response)
        const provider = deliveredSource(track, response)
        if (provider !== track.source) via = provider
        const origin = active(s)
        if (
          origin &&
          track.id !== origin.id &&
          (track.source === 'HF' || track.source === 'GG') &&
          origin.duration > 0 &&
          track.duration > 0 &&
          Math.abs(origin.duration - track.duration) > Math.max(3, origin.duration * 0.02)
        )
          throw Error('different recording')
        return label
      } finally {
        await response.body?.cancel().catch(() => {})
      }
    })
    if (result && sourceMenu === menu) {
      if (via) result.via = via
      if (track.duration > 0) result.duration = track.duration
      menu.probes.set(track.id, result)
    }
    return result
  }
  function menuTrack(menu: SourceMenu, id: string) {
    if (active(s)?.id === id) return lib.data[id]
    if (replacement?.id === id) return replacement
    return menu.choices.find((t) => t.id === id)
  }

  function checkPlaybackQuality() {
    const t = active(s)
    if (
      !s.prefs.autoUpgrade ||
      failureTask ||
      !s.playing ||
      s.session !== s.startedSession ||
      checkedSession === s.session ||
      replacement ||
      manualSource ||
      sourceMenu ||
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
  function restoreAfterUpgrade() {
    if (s.session !== upgradedSession || !replacement || !s.playing) return false
    select(s.current, true, s.time)
    checkedSession = s.session
    refresh()
    return true
  }
  function cancelSourceMenu() {
    sourceMenu?.control.abort()
    sourceMenu = undefined
  }
  function matchingReference(t: Local) {
    // 论坛条目可能无时长，不借用替代录音的时钟。
    const duration = t.duration || lib.data[t.id]?.duration || (!replacement ? s.duration : 0)
    return duration > 0 && !t.duration ? { ...t, duration } : t
  }
  async function findSources(session: number, token: string, currentOnly: boolean) {
    const t = active(s)
    if (!t?.source || t.video || session !== s.session) return []
    if (upgradeTask) checkedSession = -1
    upgradeTask?.abort()
    cancelSourceMenu()
    const menu: SourceMenu = {
      token,
      session,
      control: new AbortController(),
      choices: [],
      probes: new Map()
    }
    sourceMenu = menu
    if (currentOnly) return []
    const signal = AbortSignal.any([menu.control.signal, AbortSignal.timeout(11500)])
    const matches = await alternatives(matchingReference(t), signal, true)
    if (sourceMenu !== menu || s.session !== session) return []
    menu.choices = matches.filter((item) => item.id !== replacement?.id)
    return menu.choices.map(publicInfo)
  }
  async function probeRecording(item: Local, signal: AbortSignal, level: AudioLevel) {
    const probeMs = item.source === 'QQ' && s.prefs.javaResolvers ? 6500 : 3500
    return probeStream(item, AbortSignal.any([signal, AbortSignal.timeout(probeMs)]), level)
  }
  async function probeStream(item: Local, signal: AbortSignal, level: AudioLevel) {
    const r = await playbackStream(item, 'bytes=0-1023', signal, playbackPrefs(level))
    const label = qualityLabel(item, r)
    await r.body?.cancel().catch(() => {})
    return label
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
      session = s.session
    const en = s.prefs.language === 'en'
    const expired = en ? 'Track changed. Reopen the source picker.' : '曲目已变更，请重新打开换源窗口'
    if (!t?.source || t.video) return automatic ? '' : expired
    const menu = choice ? sourceMenu : undefined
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
    const cancelled = () => task.signal.aborted || menu?.control.signal.aborted || session !== s.session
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
            stage = await warmTrack(chosen, signal, false, choice?.quality, expected)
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
            selection = await chooseRendition(eligible, preferred, signal, probe, upgrade)
            if (cancelled() || !s.playing) return ''
            if (!selection || !upgrade) break
            if (!s.prefs.autoUpgrade || !belowPreference(s.actualQuality, preferredAudio(s.prefs)))
              return ''
            stage = await warmTrack(selection.track, task.signal, true, selection.request)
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
          if (menu !== sourceMenu || session !== s.session) return expired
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
          nextSource?.cancel()
          nextSource = undefined
          nextQuality = undefined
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
        upgradedSession = upgrade ? key : -1
        s.deferred = false
        refresh()
        if (!s.lines.length)
          void lyrics(candidate)
            .then((l) => {
              if (
                l?.lyric &&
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
    replacement = undefined
    lastMediaError = undefined
    providerFallback = false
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
  let nextSource: NextSource | undefined
  let nextQuality:
    { id: string; key?: string; session: number; label: string; via?: string; lx?: LxPlayback } | undefined
  type Protocol = Parameters<typeof setupProtocol>
  const get: Protocol[2] = (id) => {
    if (warming?.id === id) return warming.track
    // 恢复原录音后仍通过预备标识提供服务，包括接管后的解码器发起的范围请求。
    if (s.handoff === id) id = active(s)?.id || ''
    return replacement && active(s)?.id === id ? replacement : lib.data[id]
  }
  const prefs: Protocol[4] = (id) => {
    if (id && warming?.id === id) return playbackPrefs(warming.level)
    return id && (id === s.handoff || id === active(s)?.id) ? playbackPrefs(playbackLevel) : s.prefs
  }
  const quality: Protocol[5] = (id, track, label, via, lx, session, delivery) => {
    if (session === 'next-' + s.session && id === s.next) {
      if (isSingleRepeat(s) && track !== (nextSource?.selected?.track ?? replacement ?? lib.data[id]))
        return
      nextQuality = { id, key: s.nextKey, session: s.session, label, via, lx }
      return
    }
    if (warming?.id === id && warming.track === track) {
      if (!warming.label || streamTier(label)) Object.assign(warming, { label, via, lx })
      if (warming.upgrade && belowPreference(label, preferredAudio(s.prefs))) warming.done(false)
      return
    }
    if (id === s.handoff) id = active(s)?.id || ''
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
    if (belowPreference(label, preferredAudio(s.prefs)) && restoreAfterUpgrade()) return
    checkPlaybackQuality()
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
    if (requestSession === 'next-' + s.session && id === s.next) {
      const view = s.autoMix
      return (error) => {
        // 同曲过渡可能早于备用轨打开就绪，备用解码器加载失败时不得标记方案可用。
        const repeat = isSingleRepeat(s)
        if (
          error &&
          view &&
          s.autoMix === view &&
          (view.status === 'analyzing' || (repeat && view.status === 'ready')) &&
          s.session === view.session &&
          s.nextKey === view.key &&
          id === s.next &&
          (repeat && replacement ? replacement : lib.data[id]) === track
        ) {
          view.status = 'preloadFailed'
          view.plan = undefined
          broadcast('state', s)
        }
      }
    }
    if (id === s.handoff) id = active(s)?.id || ''
    const session = s.session
    const report = video.reportFor(id, track, preview)
    return (e, timeout) => {
      report(e, timeout)
      // 预览、旧会话和未接管的预备轨不能改变当前录音的失败原因。
      if (preview != null || !matchesPlaybackRequest(s, requestSession)) return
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
  const prepareNext: NonNullable<Protocol[10]> = (track, session) => {
    if (
      !s.nextKey ||
      session !== 'next-' + s.session ||
      track !== lib.data[s.next ?? ''] ||
      !s.prefs.autoSwitch ||
      (!s.playing && !nextSource) ||
      s.deferred ||
      s.stopping ||
      s.error
    )
      return
    return (nextSource ??= new NextSource(s.session, s.nextKey, track, probeRecording))
  }
  function syncNext(next: string | undefined) {
    if (nextSource && !nextSource.matches(s, lib.data[s.next ?? ''])) {
      nextSource.cancel()
      nextSource = undefined
    }
    if (nextQuality && (nextQuality.session !== s.session || nextQuality.key !== next))
      nextQuality = undefined
  }
  function takeNext(key: string, id: string | undefined) {
    const previousSession = s.session
    const substitute =
      nextSource?.matches(s, lib.data[id ?? '']) && nextSource.key === key ? nextSource.selected : undefined
    const quality = nextQuality
    return () => {
      s.transitionFrom = previousSession
      if (substitute) {
        replacement = substitute.track
        playbackLevel = substitute.request
        s.actualSource = replacement.source
        s.actualRecording = publicInfo(replacement)
      }
      if (quality && quality.key === key && quality.id === id && quality.session === previousSession) {
        s.actualQuality = quality.label
        s.embeddedSource = quality.via
        s.lxPlayback = quality.lx
      }
    }
  }
  function settings(
    qualityChanged: boolean,
    autoUpgrade: boolean,
    disableSwitch: boolean,
    external: boolean
  ) {
    if (!external && qualityChanged && active(s)?.source && !active(s)?.video) {
      // 重新打开同一录音，包括手选替代版本。
      cancelSourceMenu()
      cancelSkip()
      lookup?.abort()
      sink.stop()
      s.outputInfo = ''
      s.handoff = undefined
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
      upgradeTask?.abort()
      checkedSession = -1
      checkPlaybackQuality()
    }
  }
  const picker = {
    findSources,
    warmed(id: unknown, ok: unknown) {
      if (warming && warming.id === id) warming.done(ok === true)
    },
    inspect(session: unknown, token: unknown, id: string) {
      const menu = sourceMenu
      if (!menu || menu.token !== token || session !== s.session || session !== menu.session) return
      const track = menuTrack(menu, id)
      if (track) return inspectSource(menu, track)
    },
    cancel(token: unknown) {
      if (!sourceMenu || sourceMenu.token !== token) return
      cancelSourceMenu()
      checkPlaybackQuality()
    }
  }
  function cancel() {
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
      if (sourceMenu) lookup?.abort()
      else upgradeTask?.abort()
    },
    interrupt() {
      lookup?.abort()
      upgradeTask?.abort()
    },
    pause() {
      if (upgradeTask) checkedSession = -1
    },
    close() {
      cancel()
      nextSource?.cancel()
      warming?.done(false)
    }
  }
}
