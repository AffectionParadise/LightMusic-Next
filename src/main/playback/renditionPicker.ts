import { captureRecording } from './requestIdentity'
import { inspectSourceQuality } from '../../core/sourceQuality'
import { active, type Local, type Prefs, type State } from '../../shared/model'
import type { Command } from '../../shared/command'
import { deliveredLevel, type AudioLevel, type SourceProbe } from '../../shared/quality'
import { alternatives, deliveredSource, qualityLabel } from '../../services/online'
import { publicInfo } from '../library/library'
import { playbackStream } from './playbackStream'
import { missingAudioLevel } from '../../services/media/mediaPolicy'

export type RenditionChoice = Omit<Extract<Command, { type: 'switchSource' }>, 'type'>

export function createRenditionPicker({
  s, lookup, getReplacement, playbackPrefs, beforeOpen
}: {
  s: State
  lookup: (id: string) => Local | undefined
  getReplacement: () => Local | undefined
  playbackPrefs: (level?: AudioLevel) => Prefs
  beforeOpen: () => void
}) {
  type SourceMenu = {
    token: string
    session: number
    ownsRecording: () => boolean
    pending: Map<string, AbortController>
    control: AbortController
    choices: Local[]
    probes: Map<string, SourceProbe>
  }
  let sourceMenu: SourceMenu | undefined

  function owns(menu: SourceMenu) {
    return sourceMenu === menu && menu.ownsRecording() && !menu.control.signal.aborted
  }

  async function inspectSource(menu: SourceMenu, track: Local) {
    menu.probes.delete(track.id)
    // 同一菜单允许重检，旧任务即使忽略取消也不能覆盖后发结果。
    const check = new AbortController()
    const previous = menu.pending.get(track.id)
    menu.pending.set(track.id, check)
    previous?.abort()
    const providers = new Map<AudioLevel, string>()
    const signal = AbortSignal.any([menu.control.signal, check.signal, AbortSignal.timeout(15000)])
    const result = await inspectSourceQuality(track.source, signal, async (level, attempt) => {
      if (!owns(menu)) check.abort()
      check.signal.throwIfAborted()
      const response = await playbackStream(track, 'bytes=0-16383', attempt, playbackPrefs(level))
      try {
        const label = qualityLabel(track, response)
        const provider = deliveredSource(track, response)
        if (provider && provider !== track.source) providers.set(level, provider)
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
    if (menu.pending.get(track.id) !== check) return
    menu.pending.delete(track.id)
    if (!owns(menu) || menuTrack(menu, track.id) !== track || signal.aborted) return
    if (result) {
      const via = providers.get(result.level)
      if (via) result.via = via
      if (track.duration > 0) result.duration = track.duration
      menu.probes.set(track.id, result)
    }
    return result
  }
  function menuTrack(menu: SourceMenu, id: string) {
    if (active(s)?.id === id) return lookup(id)
    const replacement = getReplacement()
    if (replacement?.id === id) return replacement
    return menu.choices.find((t) => t.id === id)
  }

  function selection(session: unknown, token: unknown, id: string) {
    const menu = sourceMenu
    if (!menu || !owns(menu) || menu.token !== token || session !== menu.session) return
    const track = menuTrack(menu, id)
    if (track) return { menu, track }
  }

  function resolveChoice(choice: RenditionChoice) {
    const selected = selection(choice.session, choice.token, choice.id)
    const original = active(s)
    if (!selected || !original) return
    const probe = selected.menu.probes.get(choice.id)
    const verified = probe?.verified.find((item) => item.level === choice.quality)
    // 只有当前解码器与本次探测的录音、来源和实测档位都一致时才可直接沿用。
    const current =
      !!verified &&
      selected.track === (getReplacement() || lookup(original.id)) &&
      s.playing &&
      s.startedSession === choice.session &&
      !s.deferred &&
      !s.error &&
      !s.lxPlayback?.used &&
      s.embeddedSource === probe?.via &&
      s.actualQuality === verified.label &&
      deliveredLevel(s.actualQuality) === verified.tier
    return { ...selected, expected: verified?.tier, current }
  }

  function cancelSourceMenu() {
    const menu = sourceMenu
    sourceMenu = undefined
    menu?.control.abort()
  }
  function matchingReference(t: Local) {
    // 论坛条目可能无时长，不借用替代录音的时钟。
    const duration = t.duration || lookup(t.id)?.duration || (!getReplacement() ? s.duration : 0)
    return duration > 0 && !t.duration ? { ...t, duration } : t
  }
  async function findSources(session: number, token: string, currentOnly: boolean) {
    const t = active(s)
    if (!t?.source || t.video || session !== s.session) return []
    const ownsRecording = captureRecording(s, lookup)
    if (!ownsRecording) return []
    beforeOpen()
    cancelSourceMenu()
    const menu: SourceMenu = {
      token,
      session,
      ownsRecording,
      pending: new Map(),
      control: new AbortController(),
      choices: [],
      probes: new Map()
    }
    sourceMenu = menu
    if (currentOnly) return []
    const signal = AbortSignal.any([menu.control.signal, AbortSignal.timeout(11500)])
    const matches = await alternatives(matchingReference(t), signal, true)
    if (!owns(menu) || signal.aborted) return []
    menu.choices = matches.filter((item) => item.id !== getReplacement()?.id)
    return menu.choices.map(publicInfo)
  }
  async function probeRecording(item: Local, signal: AbortSignal, level: AudioLevel) {
    const high = item.source === 'QQ' && s.prefs.javaResolvers ? 8000 : 6800
    const probeMs = Math.min(s.prefs.mediaTimeout * 1000, level === 128000 ? 3500 : high)
    const attempt = AbortSignal.any([signal, AbortSignal.timeout(probeMs)])
    try {
      return await probeStream(item, attempt, level)
    } catch (error) {
      signal.throwIfAborted()
      // 仅当前档位超时，允许在总时限内核验独立的下一档。切歌和用户取消仍立即结束。
      if (attempt.reason?.name === 'TimeoutError' ||
          (error instanceof Error && (error.name === 'TimeoutError' || /^HTTP (408|504)$/.test(error.message))))
        return undefined
      if (!missingAudioLevel(error)) throw error
      // 自动选择允许继续探测同一录音。手选版本仍由 probeStream 原样报告失败。
      return undefined
    }
  }
  async function probeStream(item: Local, signal: AbortSignal, level: AudioLevel) {
    const r = await playbackStream(item, 'bytes=0-1023', signal, playbackPrefs(level))
    try {
      return qualityLabel(item, r)
    } finally {
      await r.body?.cancel().catch(() => {})
    }
  }

  return {
    get current() {
      return sourceMenu && owns(sourceMenu) ? sourceMenu : undefined
    },
    findSources,
    resolveChoice,
    matchingReference,
    probeRecording,
    probeStream,
    cancelSourceMenu,
    inspect(session: unknown, token: unknown, id: string) {
      const selected = selection(session, token, id)
      if (selected) return inspectSource(selected.menu, selected.track)
    }
  }
}
