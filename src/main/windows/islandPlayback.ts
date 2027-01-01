import { sceneSource } from '../../shared/sceneSource'
import { miniWheelVolume } from '../../core/mini'
import { islandSnapshot, type IslandAction, type IslandClock, type IslandState } from '../../shared/island'
import { active, type Clock, type Command, type State } from '../../shared/model'
import { creditAt, type VisitCredit } from '../../shared/trackCredits'
import { windowTheme } from './windowTheme'
import { islandMedia, type LyricsLookup } from './islandMedia'

type PlaybackSource = {
  state: () => State
  lookup: LyricsLookup
  permission?: (online: boolean | undefined) => void
  send: (command: Command) => Promise<string>
}

type Media = ReturnType<typeof islandMedia>
type Connect = (
  lookup: LyricsLookup,
  changed: () => void,
  tick: (clock: IslandClock) => void
) => Pick<Media, 'snapshot' | 'select' | 'close' | 'act' | 'accepts' | 'unavailable' | 'visitArtist'>

// 连接只向当前存活的窗口发布快照和时钟，窗口实例与布局仍由音乐岛持有。
export function createIslandPlayback(
  source: PlaybackSource,
  publish: (event: 'island-state' | 'island-clock', value: unknown) => void,
  connect: Connect = islandMedia
) {
  let external: ReturnType<Connect> | undefined
  let externalPrefs = ''
  let closed = false
  let revision = 0

  function disconnect() {
    // 原生连接释放时可能同步回调。先断开所有权，再触发释放。
    revision++
    const old = external
    external = undefined
    old?.close()
  }
  function choose(pin: number) {
    if (pin === -1) disconnect()
    else if (pin || (external && !external.unavailable)) return external?.select(pin)
    else {
      disconnect()
      const token = revision
      const current = () => !closed && token === revision && !!external
      external = connect(source.lookup, () => {
        if (current()) update()
      }, clock => {
        if (current()) publish('island-clock', clock)
      })
    }
    update()
  }
  function islandSurface(s: State) {
    const theme = windowTheme(s)
    if (s.materialActive)
      return {
        menuColors: { base: theme.background, fg: theme.colors.textPrimary, accent: theme.colors.accent }
      }
    // 外部会话不得暴露主播放器封面。
    return { dialog: sceneSource(s, theme, 'dialog', external ? undefined : active(s)?.cover) }
  }
  function snapshot(): IslandState {
    const s = source.state()
    const base = islandSnapshot(s)
    return { ...(external?.snapshot(base) || base), ...islandSurface(s) }
  }
  function update() {
    const view = snapshot()
    source.permission?.(view.media?.online)
    externalPrefs = external ? JSON.stringify([view.prefs, view.dialog ?? view.menuColors]) : ''
    publish('island-state', view)
  }

  function act(action: IslandAction, time?: number) {
    if (closed) return
    if (action === 'source' && time !== undefined) return choose(time)
    if (external && (action === 'louder' || action === 'quieter')) return
    if (
      external &&
      ['toggle', 'next', 'previous', 'seek', 'mute', 'like', 'online'].includes(action)
    )
      return external.act(action, time)
    const s = source.state()
    const p = s.prefs
    switch (action) {
      case 'like': {
        const track = active(s)
        if (track) return source.send({ type: 'like', ids: [track.id] })
        return
      }
      case 'seek':
        if (time !== undefined && Number.isFinite(time) && time >= 0 && time <= s.duration)
          return source.send({ type: 'seek', session: s.session, time })
        return
      case 'mute':
        return source.send({ type: 'settings', patch: { mute: !p.mute } })
      case 'louder':
      case 'quieter': {
        if (!p.islandWheelVolume) return
        const key = active(s)?.video && p.separateVideoVolume ? 'videoVolume' : 'volume'
        const value = miniWheelVolume(p[key], action === 'louder' ? -1 : 1, p.miniVolumeStep)
        if (value !== undefined)
          return source.send({ type: 'settings', patch: { [key]: value, mute: false } })
        return
      }
      case 'remaining': {
        const key = !external && active(s)?.video ? 'videoRemaining' : 'remaining'
        return source.send({ type: 'settings', patch: { [key]: !p[key] } })
      }
      case 'toggle':
      case 'previous':
      case 'next':
        return source.send({ type: action })
    }
  }
  function visitArtist(slot: number, visit: VisitCredit) {
    if (closed) return
    const current = external
    if (current) {
      const token = revision
      return current.visitArtist(slot, target => {
        if (!closed && token === revision && current === external) visit(target)
      })
    }
    const track = active(source.state())
    const target = track && creditAt(track, slot)
    if (target) visit(target)
  }

  return {
    act,
    visitArtist,
    snapshot,
    accepts(action: IslandAction, session: unknown) {
      return !closed && (external ? external.accepts(action, session) : session === source.state().session)
    },
    close() {
      if (closed) return
      closed = true
      disconnect()
    },
    broadcast(channel: string, value: unknown) {
      if (closed) return
      const s = source.state()
      if (channel === 'state') {
        // 主播放器状态变化不得重复发送 Windows 缩略图和歌词文档，也不能打断外部会话中的拖动。
        if (external) {
          const surface = islandSurface(s)
          if (
            externalPrefs ===
            JSON.stringify([islandSnapshot(s).prefs, surface.dialog ?? surface.menuColors])
          )
            return
        }
        update()
      } else if (!external && channel === 'clock' && s.playing) {
        const { session, time, duration, bins, spectrumFrameId } = value as Clock
        if (session !== s.session) return
        const levels = [2, 4, 8, 16, 32].map((i) => (bins[i] || 0) / 255)
        publish('island-clock', { session, time, duration, levels,
          ...(spectrumFrameId === undefined ? {} : { spectrumFrameId }) })
      }
    }
  }
}
