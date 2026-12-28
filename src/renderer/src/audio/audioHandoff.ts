import { neuralPrep } from './htdemucs/prepare'
import type { MixDecision } from '../../../core/autoMix'
import { mixEvents } from './mixEvents'
import { visualOverlap } from './visualOverlap'
import { mixPreroll } from './mixAutomation'
import { makeDeck, smartBlend, prepareStems } from './smartBlend'
import type { pcmStartup } from './pcmStartup'
import { transitionCue, type MixCovers } from './transitionCue'
import { transitionDuration, transitionGains } from '../../../core/transition'
import { attachStream, endStream, liveStream, streamInfo } from '../features/video/movie'
import type { Bridge, Prefs } from '../../../shared/model'
import { isPlaybackExcerpt } from '../../../shared/access'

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
  const other = document.createElement('video')
  other.crossOrigin = 'anonymous'
  other.playsInline = true
  other.preload = 'auto'
  let live = deck(initial, 1),
    spare = deck(other, 0)
  let preloadId = 0
  let pending = '',
    poll = 0,
    retire = 0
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
  }
  function cancel() {
    clearInterval(poll)
    if (pending) release()
    pending = ''
  }
  let prepared:
    | {
        key: string
        session: number
        id: string
        requested: boolean
        autoSwitch?: boolean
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
    if (!key || !id || pending || prepared || retire || blend) return
    prepared = {
      key, id, session: session(), requested: false, duration: remote ? duration : 0,
      autoSwitch: remote ? settings.autoSwitch : undefined
    }
    const { el, volume } = spare
    volume.gain.cancelScheduledValues(ctx.currentTime)
    volume.gain.setValueAtTime(0, ctx.currentTime)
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
  // 手动切歌直接切断，只复用本次出现的原始本地解码器，排除回退流、重叠和跳转。
  function takeLocal(key: string, id: string) {
    const el = spare.el
    if (
      !prepared ||
      prepared.key !== key ||
      prepared.id !== id ||
      prepared.session !== session() ||
      prepared.failed ||
      prepared.requested ||
      pending ||
      retire ||
      decoder.busy() ||
      el.error ||
      !el.paused ||
      el.seeking ||
      el.currentTime !== 0 ||
      el.ended ||
      el.src !== 'light://media/' + id + '?session=next-' + prepared.session ||
      (el.currentSrc && el.currentSrc !== el.src)
    )
      return
    // 即使元数据尚未就绪也保留此次文件读取，交给正常播放和错误监控接管。
    decoder.reset()
    el.onerror = null
    prepared = undefined
    const prior = live
    live = spare
    spare = prior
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
      pending ||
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
        if (intent.seconds >= 5) {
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
    api.report(prepared.session, 'advance', prepared.key)
  }
  // 自然结束时复用进行中的请求，仍按缓冲回退处理，不计为淡化成功。
  function finish() {
    // 旧曲结束时普通在线请求可能仍在读取文件头，保留解码器。本地转换和自动选源可能改变资源，须先完成。
    const inFlight = prepared?.autoSwitch === false &&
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
      pending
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
      const prior = live
      live = spare
      spare = prior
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
    const prior = live
    live = spare
    spare = prior
    // 即使切换前已过一次调度，也要包含五秒方案。
    if (overlap >= 5 && duration >= 4.9)
      endCue = transitionCue(output, () => ctx.currentTime - at, duration, prefs, covers)
    retire = window.setTimeout(release, (duration + preroll) * 1000 + 50)
    return live.el
  }
  const off = api.onWarmAudio(({ id, session: token, duration = 0, cancel: stop }) => {
    if (stop) {
      if (id === pending) cancel()
      return
    }
    if (token !== session()) return api.audioWarmed(id, false)
    cancel()
    clearPrepared()
    stopOverlap()
    release()
    const original = live.el,
      next = spare.el
    pending = id
    const volume = spare.volume.gain
    volume.cancelScheduledValues(ctx.currentTime)
    volume.setValueAtTime(0, ctx.currentTime)
    next.src = 'light://media/' + id
    next.preservesPitch = original.preservesPitch
    next.playbackRate = original.playbackRate
    let positioned = false,
      starting = false
    function reject() {
      if (pending !== id) return
      cancel()
      api.audioWarmed(id, false)
    }
    poll = window.setInterval(() => {
      if (token !== session() || original.ended || original.paused || next.error) return reject()
      if (original.seeking || next.seeking || next.readyState < 1 || starting) return
      const now = original.currentTime
      if (!Number.isFinite(next.duration) || next.duration - now < 0.65 || isPlaybackExcerpt(duration, next.duration))
        return reject()
      const speed = original.playbackRate
      if (positioned && next.readyState < 3) return
      if (!positioned || Math.abs(next.currentTime - now) > 0.22) {
        positioned = true
        next.currentTime = now + 0.065 * speed
        return
      }
      if (next.paused) {
        starting = true
        void next.play().then(() => {
          starting = false
        }, reject)
        return
      }
      const drift = next.currentTime - now
      if (Math.abs(drift) > 0.014) {
        const adjusted = speed * Math.max(0.8, Math.min(1.2, 1 - drift * 3))
        if (Math.abs(next.playbackRate - adjusted) > 0.01) next.playbackRate = adjusted
        return
      }
      next.playbackRate = speed
      for (let i = 0; i < next.buffered.length; i++) {
        if (
          next.buffered.start(i) <= next.currentTime &&
          next.buffered.end(i) > next.currentTime + 0.45 * speed
        ) {
          clearInterval(poll)
          api.audioWarmed(id, true)
          break
        }
      }
    }, 24)
  })
  function commit(id?: string) {
    if (!pending || pending !== id || spare.el.paused || spare.el.error) {
      cancel()
      return
    }
    pending = ''
    clearInterval(poll)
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
    const old = live
    live = spare
    spare = old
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
    outcome: () => outcome,
    commit,
    prepare,
    retain(key: string, id: string, autoSwitch: boolean) {
      if (prepared && (prepared.key !== key || prepared.id !== id ||
          (prepared.autoSwitch != null && prepared.autoSwitch !== autoSwitch))) clearPrepared()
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
      off()
      clearPrepared()
      cancel()
      release()
    }
  }
}
