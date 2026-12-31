import { playbackElement } from './mediaSession'
import { warmAudio } from './warmAudio'
import { neuralPrep } from './htdemucs/prepare'
import type { MixDecision } from '../../../core/autoMix'
import { mixEvents } from './mixEvents'
import { visualOverlap } from './visualOverlap'
import { mixPreroll } from './mixAutomation'
import { makeDeck, smartBlend, prepareStems } from './smartBlend'
import type { pcmStartup } from './pcmStartup'
import { transitionCue, type MixCovers } from './transitionCue'
import { useOverlapCue, transitionDuration, transitionGains } from '../../../core/transition'
import { attachStream, endStream, liveStream, streamInfo } from './videoStream'
import type { Bridge, Prefs } from '../../../shared/model'
import { isPlaybackExcerpt } from '../../../shared/access'
import { preferredAudio, type AudioLevel } from '../../../shared/quality'

// 两台共用效果链。备用台解码、缓冲并追上时钟后才发声。
export function audioHandoff(
  ctx: AudioContext,
  initial: HTMLVideoElement,
  api: Bridge,
  session: () => number,
  playing: () => boolean,
  decoder: ReturnType<typeof pcmStartup>,
  protectMix: (active: boolean) => void
) {
  const output = ctx.createGain()
  const neural = neuralPrep(api, ctx.sampleRate)
  let blend: ReturnType<typeof smartBlend> | undefined
  let outcome = ''
  const deck = (el: HTMLVideoElement, gain: number) => makeDeck(ctx, el, output, gain)
  const other = playbackElement()
  let live = deck(initial, 1),
    spare = deck(other, 0)
  let preloadId = 0
  let retire = 0
  let endCue: (() => void) | undefined
  let picture: ReturnType<typeof visualOverlap.start> | undefined
  function release() {
    picture?.end()
    picture = undefined
    blend?.stop()
    blend = undefined
    endCue?.()
    endCue = undefined
    clearTimeout(retire)
    retire = 0
    const el = spare.el
    decoder.reset()
    el.onerror = null
    el.pause()
    endStream(el)
    if (el.hasAttribute('src')) {
      el.removeAttribute('src')
      el.load()
    }
    el.preload = 'auto'
  }
  function silenceSpare() {
    const gain = spare.volume.gain
    gain.cancelScheduledValues(ctx.currentTime)
    gain.setValueAtTime(0, ctx.currentTime)
  }
  function swapDecks() {
    const prior = live
    live = spare
    live.el.preload = 'auto'
    spare = prior
  }
  let prepared:
    | {
        key: string
        session: number
        id: string
        requested: boolean
        readyOverlap?: number
        autoSwitch?: boolean
        autoUpgrade?: boolean
        level?: AudioLevel
        duration: number
        failed?: boolean
        primed?: boolean
        gapless?: boolean
        fallback?: boolean
      }
    | undefined
  function clearPrepared() {
    if (!prepared) return
    prepared = undefined
    release()
  }
  function stopOverlap() {
    if (!retire && !blend) return
    if (blend?.active()) prepared = undefined
    // 由 smartBlend 调度参数并将保留台平滑恢复到单位增益，取消时避免突变。
    if (!blend) {
      live.volume.gain.cancelScheduledValues(ctx.currentTime)
      live.volume.gain.setValueAtTime(1, ctx.currentTime)
    }
    release()
  }
  function prepare(key: string, id: string, hls: boolean, settings: Prefs, remote: boolean, duration = 0) {
    if (prepared && (prepared.key !== key || prepared.session !== session() || prepared.id !== id))
      clearPrepared()
    if (settings.transition === 'automix' && settings.mixStems) prepareStems(ctx)
    // 普通本地预载先保留读取和解码身份。临近结尾时提升预读，不重新加载或更换队列令牌。
    const now = live.el
    const left = (now.duration - now.currentTime) / now.playbackRate
    const light = !remote && !hls && settings.transition === 'normal' && settings.output === 'browser' &&
      !(left <= Math.max(5, settings.preloadSeconds))
    if (prepared && !light && spare.el.preload === 'metadata') spare.el.preload = 'auto'
    if (!key || !id || warm.busy() || prepared || retire || blend) return
    prepared = {
      key, id, session: session(), requested: false, duration: remote ? duration : 0,
      autoSwitch: remote ? settings.autoSwitch : undefined,
      autoUpgrade: remote ? settings.autoUpgrade : undefined,
      level: remote ? preferredAudio(settings) : undefined
    }
    const { el } = spare
    el.preload = light ? 'metadata' : 'auto'
    silenceSpare()
    const token = 'next-' + session()
    if (hls) {
      const plan = prepared
      void attachStream(
        el,
        id,
        () => live.el === el && playing(),
        () => {
          if (prepared === plan) plan.failed = true
          else if (live.el === el) api.report(session(), 'failed', 'HLS 播放失败')
        },
        settings,
        token
      )
    } else {
      const plan = prepared
      if (!remote && settings.transcodeFallback && /^[a-f0-9]{64}$/.test(id)) {
        el.onerror = async () => {
          if (!el.error || prepared !== plan || session() !== plan.session) return
          const url = await decoder.open(id, plan.session, false)
          if (!url || prepared !== plan || session() !== plan.session) return
          if (url === 'conversion-error' || url === 'read-error') {
            plan.failed = true
            return
          }
          el.src = url
          el.load()
        }
      }
      // 队列编辑或自动切换设置变化后，Chromium 可能复用相同网址的旧数据，交由主进程重新验证来源和重播权限。
      el.src = 'light://media/' + id + '?session=' + token + (remote ? '&read=' + ++preloadId : '')
      el.load()
    }
  }
  // 只接管本次队列项打开的本地解码器，包括备用台已经完成的转码。
  function takeLocal(key: string, id: string) {
    const el = spare.el
    if (
      !prepared ||
      prepared.key !== key ||
      prepared.id !== id ||
      prepared.session !== session() ||
      prepared.failed ||
      prepared.requested ||
      warm.busy() ||
      retire ||
      decoder.busy() ||
      el.error ||
      !el.paused ||
      el.seeking ||
      el.currentTime !== 0 ||
      el.ended ||
      (el.src !== 'light://media/' + id + '?session=next-' + prepared.session &&
        (!decoder.reading() || el.src !== 'light://pcm/' + id + '?session=' + prepared.session + '&read=1')) ||
      (el.currentSrc && el.currentSrc !== el.src)
    )
      return
    // 即使元数据尚未就绪也保留此次文件读取，交给正常播放和错误监控接管。
    decoder.reset()
    el.onerror = null
    prepared = undefined
    swapDecks()
    for (const [deck, level] of [
      [live, 1],
      [spare, 0]
    ] as const) {
      deck.volume.gain.cancelScheduledValues(ctx.currentTime)
      deck.volume.gain.setValueAtTime(level, ctx.currentTime)
    }
    release()
    return el
  }
  function consider(mode: string, seconds: number, p: Prefs, plan?: MixDecision, covers?: MixCovers, fadeOffset = 0) {
    if (blend) return
    const now = live.el,
      next = spare.el
    if (
      !prepared ||
      prepared.requested ||
      prepared.failed ||
      liveStream(now) ||
      liveStream(next) ||
      warm.busy() ||
      now.paused ||
      now.seeking ||
      now.ended ||
      next.error ||
      next.readyState < 3 ||
      isPlaybackExcerpt(prepared.duration, next.duration) ||
      !Number.isFinite(now.duration) ||
      !Number.isFinite(next.duration)
    )
      return
    const left = (now.duration - now.currentTime) / now.playbackRate
    if (next.seeking) return
    const smart =
      mode === 'automix' &&
      !prepared.fallback &&
      now.playbackRate === 1 &&
      plan &&
      plan.exit + plan.seconds <= now.duration + 0.25 &&
      plan.entry + plan.rate * plan.seconds < next.duration
        ? plan
        : undefined
    prepared.gapless = smart?.kind === 'gapless'
    const intent = smart && !prepared.gapless && now.currentTime <= smart.exit + 0.16 ? smart : undefined
    if (smart && !prepared.gapless && !intent) {
      prepared.fallback = true
      mixEvents.set('late')
    }
    const target = intent?.entry ?? 0
    if ((intent || prepared.primed) && Math.abs(next.currentTime - target) > 0.035) {
      prepared.primed = target > 0
      next.currentTime = target
      return
    }
    if (intent) {
      // B 台静音时补偿实测解码启动延迟，短弱起按比例缩减，避免两秒处突变。
      const rhythmic = ['beat', 'beats', 'bars'].includes(intent.kind)
      const startup = rhythmic ? mixPreroll(intent.rate, ctx.baseLatency, intent.seconds) : 0
      if (now.currentTime < intent.exit - startup) return
      let ready = false
      for (let i = 0; i < next.buffered.length; i++) {
        if (
          next.buffered.start(i) <= target + 0.05 &&
          next.buffered.end(i) >= target + intent.seconds * intent.rate - 0.05
        )
          ready = true
      }
      if (ready) {
        const token = prepared
        next.onerror = null
        if (useOverlapCue(mode, intent.seconds)) {
          const elapsed = () => (now.ended ? intent.seconds : now.currentTime - intent.exit)
          endCue = transitionCue(output, elapsed, intent.seconds, p, covers)
        }
        const visual = visualOverlap.start(token.session, token.key, token.id, intent.seconds, intent.lead)
        picture = visual
        blend = smartBlend(
          ctx,
          output,
          live,
          spare,
          intent,
          p,
          () => {
            if (prepared !== token || token.session !== session() || !playing()) return
            token.requested = true
            api.report(token.session, 'advance', token.key, next.currentTime)
          },
          () => {
            visual.end()
            if (picture === visual) picture = undefined
            blend = undefined
            if (prepared === token) {
              token.requested = false
              token.fallback = true
              endCue?.()
              endCue = undefined
              if (!next.error) next.currentTime = 0
            } else release()
          },
          protectMix,
          neural.take(token.session, token.key, intent, p),
          (progress, incoming) => {
            if (prepared === token && token.session === session() && playing()) visual.sample(progress, incoming)
            else visual.end()
          }
        )
        return
      }
      prepared.fallback = true
      mixEvents.set('buffer')
      if (target > 0) {
        next.currentTime = 0
        return
      }
    }
    const overlap = transitionDuration(
      prepared.gapless ? 'gapless' : mode,
      seconds,
      now.duration,
      next.duration,
      now.playbackRate
    )
    // MSE 首个片段启动需要时间，可在尾声下预跑，最终互补渐变保持简短。
    const lead = streamInfo(next) ? 0.044 : 0.022
    if (left > Math.max(lead, overlap + fadeOffset) || left < 0) return
    const buffered = next.buffered
    if (
      !buffered.length ||
      buffered.start(0) > 0.05 ||
      // 网络不足时缩短淡化，避免旧台已淡出而新台仍在缓冲。
      buffered.end(0) <
        Math.min(Math.max(0.5, Math.min(left, overlap) * now.playbackRate), next.duration * 0.8)
    )
      return
    prepared.requested = true
    prepared.readyOverlap = Math.min(left, overlap)
    api.report(prepared.session, 'advance', prepared.key)
  }
  // 自然结束时复用进行中的请求，仍按缓冲回退处理，不计为淡化成功。
  function finish() {
    // 旧曲结束时普通在线请求可能仍在读取文件头，保留解码器。本地转换和自动选源可能改变资源，须先完成。
    const inFlight = prepared?.autoSwitch === false && !prepared.autoUpgrade &&
      spare.el.src.startsWith('light://media/') && spare.el.networkState === HTMLMediaElement.NETWORK_LOADING
    if (
      !prepared ||
      prepared.session !== session() ||
      prepared.failed ||
      !live.el.ended ||
      spare.el.error ||
      decoder.busy() ||
      (spare.el.readyState < 3 && !inFlight) ||
      isPlaybackExcerpt(prepared.duration, spare.el.duration) ||
      liveStream(live.el) ||
      liveStream(spare.el) ||
      warm.busy()
    )
      return
    prepared.requested = true
    return prepared.key
  }
  function promote(from: number, key: string, prefs: Prefs, seconds: number, covers?: MixCovers) {
    const { transition: mode, crossfadeCurve: curve } = prefs
    if (
      !prepared?.requested ||
      prepared.key !== key ||
      prepared.session !== from ||
      prepared.failed ||
      isPlaybackExcerpt(prepared.duration, spare.el.duration) ||
      (spare.el.readyState < 3 && !live.el.ended) ||
      spare.el.error
    )
      return
    if (blend?.active()) {
      blend.promote()
      picture?.end(true)
      picture = undefined
      decoder.reset()
      prepared = undefined
      swapDecks()
      outcome = 'automix'
      return live.el
    }
    const old = live.el
    const overlap = transitionDuration(
      prepared.gapless ? 'gapless' : mode,
      seconds,
      old.duration,
      spare.el.duration,
      old.playbackRate
    )
    outcome = overlap ? 'crossfade' : 'gapless'
    const left = Math.max(0, (old.duration - old.currentTime) / old.playbackRate)
    const preroll = !overlap && streamInfo(spare.el) ? Math.max(0, left - 0.014) : 0
    const duration = Math.min(overlap || 0.014, left - preroll)
    const showCue = useOverlapCue(mode, overlap, duration, prepared.readyOverlap)
    const at = ctx.currentTime + preroll
    const out = live.volume.gain,
      into = spare.volume.gain
    out.cancelScheduledValues(at)
    into.cancelScheduledValues(at)
    if (duration > 0.005) {
      out.setValueAtTime(1, at)
      into.setValueAtTime(0, at)
      // 独立录音采用等功率曲线，无缝边界使用短互补渐变，避免放大相关采样。
      for (let i = 1; i <= 32; i++) {
        const x = i / 32
        const [a, b] = transitionGains(x, !!overlap && curve === 'power')
        out.linearRampToValueAtTime(a, at + duration * x)
        into.linearRampToValueAtTime(b, at + duration * x)
      }
    } else {
      into.setValueAtTime(1, at)
      out.setValueAtTime(0, at)
    }
    decoder.reset()
    spare.el.onerror = null
    prepared = undefined
    swapDecks()
    if (showCue)
      endCue = transitionCue(output, () => ctx.currentTime - at, duration, prefs, covers)
    retire = window.setTimeout(release, (duration + preroll) * 1000 + 50)
    return live.el
  }
  const warm = warmAudio(api, session, () => {
    clearPrepared()
    stopOverlap()
    release()
    silenceSpare()
    return { original: live.el, next: spare.el }
  }, release)
  function commit(id?: string) {
    if (!warm.take(id)) return
    const at = ctx.currentTime
    // 短互补增益渐变可避免断音或重复起音。
    for (const [gain, start] of [
      [live.volume.gain, 1],
      [spare.volume.gain, 0]
    ] as const) {
      gain.cancelScheduledValues(at)
      gain.setValueAtTime(start, at)
      gain.linearRampToValueAtTime(1 - start, at + 0.085)
    }
    swapDecks()
    retire = window.setTimeout(release, 125)
    return live.el
  }
  return {
    output,
    neural(view: Parameters<typeof neural.prepare>[0], settings: Prefs) {
      if (settings.transition === 'automix' && settings.mixStems && view) prepareStems(ctx)
      neural.prepare(view, settings)
    },
    blending: () => !!blend,
    preparedFor: (key: string) => prepared?.key === key && !prepared.failed,
    // 用户关闭轮廓后，本次交接不再展示。
    hasMixCue: () => !!endCue,
    outcome: () => outcome,
    commit,
    prepare,
    retain(key: string, id: string, settings: Prefs) {
      if (prepared && (prepared.key !== key || prepared.id !== id ||
          (prepared.autoSwitch != null && (prepared.autoSwitch !== settings.autoSwitch ||
            prepared.autoUpgrade !== settings.autoUpgrade || prepared.level !== preferredAudio(settings)))))
        clearPrepared()
    },
    consider,
    reason() {
      if (liveStream(live.el) || liveStream(spare.el)) return 'live'
      if (prepared?.failed || spare.el.error) return 'decode'
      return prepared ? 'buffer' : 'unavailable'
    },
    promote,
    takeLocal,
    finish,
    stopOverlap,
    clearPrepared,
    close() {
      neural.clear()
      warm.close()
      clearPrepared()
      release()
    }
  }
}
