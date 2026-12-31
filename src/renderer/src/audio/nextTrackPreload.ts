import { isSingleRepeat } from '../../../core/queue'
import { repeatFadeOffset } from '../../../core/repeatFade'
import { mixPlan } from '../../../core/playbackControl'
import { blocksTransition } from '../../../core/sleepClock'
import { isXmLive } from '../../../shared/ximalaya'
import type { State, Track } from '../../../shared/model'
import type { audioHandoff } from './audioHandoff'
import { liveStream } from './videoStream'

// 预载优先保证当前曲目缓冲，只有靠近交接点时才启动高频计时。
export function nextTrackPreload(
  handoff: Pick<
    ReturnType<typeof audioHandoff>,
    | 'stopOverlap'
    | 'clearPrepared'
    | 'prepare'
    | 'consider'
    | 'neural'
    | 'blending'
    | 'retain'
    | 'takeLocal'
  >,
  current: () => HTMLVideoElement,
  buffered: () => number
) {
  let advance:
    | {
        key: string
        id: string
        mode: string
        seconds: number
        covers: [string | undefined, string | undefined]
        smart?: import('../../../core/autoMix').MixDecision
        fadeOffset: number
        analysisPreload: boolean
        remote: boolean
        duration: number
        hls: boolean
        settings: State['prefs']
      }
    | undefined
  let network = false
  let waitingOutput = false
  let practice: State['tools']
  function planNext(media: HTMLVideoElement, left: number) {
    const plan = advance
    if (!plan || waitingOutput || !Number.isFinite(media.duration)) return
    if (practice?.sleepId && blocksTransition(practice, left)) {
      handoff.stopOverlap()
      handoff.clearPrepared()
      return
    }
    // 原生输出和分片源仅在自然结束时接管备用台。过早打开会在手动切歌时丢弃整份解码缓存。
    if (
      !plan.remote && plan.mode === 'normal' && (plan.settings.output !== 'browser' || plan.hls) &&
      left > Math.max(5, plan.settings.preloadSeconds)
    ) return
    const lead =
      plan.mode === 'automix'
        ? Math.max(plan.seconds + plan.fadeOffset, plan.smart ? media.duration - plan.smart.exit : 0)
        : plan.mode === 'crossfade'
          ? plan.seconds + plan.fadeOffset
          : 0
    if (
      plan.remote &&
      (media.readyState < 3 ||
        left >
          Math.max(plan.settings.preloadSeconds, plan.analysisPreload ? Math.max(80, lead + 8) : lead + 5))
    )
      return
    if (liveStream(media) || media.seeking) return
    // 远程跳转后先为当前解码器留出短缓冲，再分配带宽，确保下一台仍有时间准备。
    if (plan.remote && network && left > lead + 5.5 && buffered() < media.playbackRate * 1.25) return
    handoff.prepare(plan.key, plan.id, plan.hls, plan.settings, plan.remote, plan.duration)
    if (plan.mode !== 'normal')
      handoff.consider(plan.mode, plan.seconds, plan.settings, plan.smart, plan.covers, plan.fadeOffset)
  }
  let advanceTimer = 0
  function scheduleBoundary() {
    clearTimeout(advanceTimer)
    const media = current()
    const remaining = (media.duration - media.currentTime) / media.playbackRate
    if (!advance || media.paused || !Number.isFinite(remaining)) return
    planNext(media, remaining)
    const boundary = advance.smart
      ? media.duration - advance.smart.exit
      : ['automix', 'crossfade'].includes(advance.mode)
        ? advance.seconds + advance.fadeOffset
        : 0
    if ((remaining < 0.15 || (remaining > boundary && remaining - boundary < 0.15)) && remaining > 0)
      advanceTimer = window.setTimeout(scheduleBoundary, 6)
  }

  function update(
    s: State,
    track: Track | undefined,
    options: { live: boolean; changed: boolean; next: boolean; tape: boolean; waitingOutput: boolean }
  ) {
    const { live, changed, next, tape } = options
    const { prefs: p, session: token, playing } = s
    network = !!track?.source
    waitingOutput = options.waitingOutput
    practice = s.tools
    const canPrepare =
      !live &&
      !!track &&
      !track.video &&
      practice?.b == null &&
      practice?.stopAt == null &&
      !practice?.notes.speed
    const mixing = canPrepare && p.transition !== 'normal'
    const queued = s.next && s.tracks[s.next]
    const repeat = isSingleRepeat(s) && s.next === track?.id
    // 媒体请求使用队列编号。时序和传输检查使用实际播放版本，包括恢复或升级后的来源。
    const upcoming = (repeat && s.actualRecording) || queued
    // 手动切歌可复用本地预载，在线资源仍须等待尾段且仅在结束事件时切换。
    const warm =
      p.transition === 'normal' &&
      p.preload &&
      !s.deferred &&
      !!upcoming &&
      s.next !== track?.id &&
      canPrepare
    advance =
      !!track &&
      !isXmLive(upcoming || undefined) &&
      (mixing || warm) &&
      !s.stopping &&
      s.playing &&
      s.nextKey &&
      queued &&
      upcoming &&
      !upcoming.video &&
      !upcoming.missing &&
      !s.error &&
      (repeat || !(s.next === track.id && (s.actualSource || s.handoff)))
        ? {
            key: s.nextKey,
            id: queued.id,
            covers: [track.cover, upcoming.cover],
            mode: p.transition,
            smart: s.autoMix?.session === token && s.autoMix.key === s.nextKey ? s.autoMix.plan : undefined,
            fadeOffset: repeat ? repeatFadeOffset(s) : 0,
            // 分阶段切换时新录音尚未接管混音观察器。跳转后可能仅有备用台的完整响应可供分析，
            // 须保留正常的 AutoMix 提前量。
            analysisPreload:
              p.transition === 'automix' ||
              (repeat &&
                p.transition === 'crossfade' &&
                !!s.handoff &&
                !s.repeatFade &&
                p.speed === 1 &&
                !upcoming.restricted &&
                !upcoming.noDownload &&
                !s.lxPlayback?.used),
            seconds: mixPlan(p, practice?.notes.measurement?.bpm ?? track.bpm, upcoming.bpm).seconds,
            remote: !!upcoming.source,
            duration: (repeat && s.duration) || upcoming.duration,
            hls: upcoming.format === 'M3U8' || upcoming.source === 'ME',
            settings: p
          }
        : undefined
    handoff.neural(advance?.smart && s.time < advance.smart.exit ? s.autoMix : undefined, p)
    // 队列编辑可能在远程预载前替换候选，即使正在跳转也立即释放过期解码器。
    if (
      handoff.blending() &&
      (p.transition !== 'automix' || p.speed !== 1 || tape || !mixing || s.stopping)
    )
      handoff.stopOverlap()
    if (s.tools?.sleepId && !s.nextKey) handoff.stopOverlap()
    // 暂停时丢弃未载完的在线播放台，可能导致 Chromium 分段续传，使 AutoMix 缺少完整输入。
    if (advance) handoff.retain(advance.key, advance.id, p)
    else if (
      !changed &&
      !playing &&
      mixing &&
      p.transition === 'automix' &&
      !s.stopping &&
      s.autoMix?.session === token &&
      s.autoMix.key === s.nextKey &&
      s.autoMix.status !== 'unsupported' &&
      queued &&
      upcoming &&
      upcoming.source &&
      !handoff.blending()
    )
      handoff.retain(s.autoMix.key, queued.id, p)
    else handoff.clearPrepared()
    if (!s.playing || (!mixing && !next && s.transitionFrom != null && !s.handoff)) handoff.stopOverlap()
    if (!advance) clearTimeout(advanceTimer)
    return mixing
  }

  // 手动切换只复用原始本地解码器。重复队列项由交接模块按出现位置复核。
  function takeLocal(s: State, track: Track | undefined, session: number, changed: boolean) {
    const { prefs: p, session: token } = s
    return changed &&
      token === session + 1 &&
      s.playing &&
      !s.deferred &&
      !s.error &&
      !s.handoff &&
      !s.actualSource &&
      s.transitionFrom == null &&
      s.time === 0 &&
      p.output === 'browser' &&
      p.transition === 'normal' &&
      p.preload &&
      advance?.mode === 'normal' &&
      !advance.remote &&
      !advance.hls &&
      track &&
      !track.source &&
      !track.video &&
      !track.missing
      ? handoff.takeLocal(s.current, track.id)
      : undefined
  }

  function primeLocal(s: State, changed: boolean, hls: boolean) {
    const p = s.prefs
    // 立即读取下一份本地文件，无需等待开始播放事件或 40 毫秒时钟，网络与设备交接各按原时序执行。
    if (
      changed &&
      advance?.mode === 'normal' &&
      p.output === 'browser' &&
      !network &&
      !hls &&
      !advance.remote &&
      !advance.hls &&
      !waitingOutput &&
      !s.handoff &&
      !s.actualSource
    )
      handoff.prepare(advance.key, advance.id, false, p, false)
  }

  return {
    update,
    scheduleBoundary,
    primeLocal,
    takeLocal,
    get current() {
      return advance
    },
    close() {
      clearTimeout(advanceTimer)
    }
  }
}
