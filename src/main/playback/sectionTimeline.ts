import { withAccountReads } from '../../services/integrations/accountReads'
import { ChorusAudio, type ChorusScan, estimatedChorus, lyricRepeats } from '../../core/chorus'
import { sourceManifest } from '../../shared/sources'
import type { Local, State } from '../../shared/model'
import type { Mark } from '../../shared/playbackTools'
import { songSections, type SongSection } from '../../shared/songSections'
import { sectionFields } from '../../services/catalogue/songSections'
import { sourceAdapter } from '../../services/sources/registry'

// 明确章节与来源数据一样优先于估算值。
function namedChapters(chapters: Mark[], duration: number) {
  const rows: SongSection[] = []
  for (const [i, chapter] of chapters.entries()) {
    if (typeof chapter?.label !== 'string') continue
    const label = chapter.label.trim()
    if (!label) continue
    const kind = /^(?:副歌|chorus|refrain)(?:\s*[\d一二三四AB]+)?$/i.test(label)
      ? 'chorus'
      : /^(?:高潮|climax)(?:\s*[\d一二三四AB]+)?$/i.test(label)
        ? 'climax'
        : /^(?:开唱|vocals? in)$/i.test(label)
          ? 'vocal'
          : undefined
    if (kind)
      rows.push({ kind, start: chapter.time, end: kind === 'vocal' ? undefined : chapters[i + 1]?.time })
    if (rows.length === 12) break
  }
  return songSections(rows, duration)
}

// 按实际录音跟踪。音质交接时队列标题、键甚至会话不变，录音仍可能改变。
export class SectionTimeline {
  private scanned?: ChorusAudio
  private early?: SongSection[]
  private scanKey = ''
  private scanTask?: AbortController
  private publish?: () => void
  constructor(
    private analysis?: {
      key: (track: Local) => string
      read: (
        track: Local,
        key: string,
        duration: number,
        signal: AbortSignal
      ) => Promise<ChorusScan | undefined>
    }
  ) {}

  private track?: Local
  private chapters?: Mark[]
  private controller?: AbortController
  private timer?: ReturnType<typeof setTimeout>
  private cache = new Map<string, SongSection[]>()
  private reported: SongSection[] = []
  private audio?: ChorusAudio
  private lyrics?: State['lines']
  private repeats?: ReturnType<typeof lyricRepeats>
  private settings = ''
  private length = 0

  // 仅使用活动音频会话的现有时钟。结果改变时才更新界面，每媒体秒最多一次。
  sample(s: State, time: number, bins: number[]) {
    if (!this.track || !s.playing || s.error || s.deferred) return false
    if (!this.length && s.duration > 0 && this.update(s)) return true
    if (!this.audio?.sample(time, bins)) return false
    return this.project(s)
  }
  private project(s: State) {
    const show = s.prefs.showChorus
    const guessed = this.controller ? [] : (this.early ?? estimatedChorus(this.repeats, this.audio))
    const selected = show ? this.reported : this.reported.filter((part) => part.kind !== 'chorus')
    const next = songSections([...selected, ...guessed], this.length)
    const old = s.songSections ?? []
    if (
      next.length === old.length &&
      next.every((part, i) => {
        const prev = old[i]
        return (
          prev.kind === part.kind &&
          prev.start === part.start &&
          prev.end === part.end &&
          prev.estimate === part.estimate
        )
      })
    )
      return false
    s.songSections = next.length ? next : undefined
    return true
  }
  private combine() {
    const parts = this.scanned && estimatedChorus(this.repeats, this.scanned)
    this.early = parts?.[0]?.estimate === 'combined' || parts?.[0]?.estimate === 'audio' ? parts : undefined
  }
  private schedule(s: State, key: string, sourceKey: string) {
    if (key === this.scanKey) return
    this.scanTask?.abort()
    this.scanned = undefined
    this.scanKey = key
    const reader = this.analysis,
      track = this.track
    if (!key || !track || !reader) return
    const controller = (this.scanTask = new AbortController())
    const signal = controller.signal
    const timer = setTimeout(async () => {
      try {
        const scan = await reader.read(track, sourceKey, this.length, signal)
        if (!scan || signal.aborted || track !== this.track || sourceKey !== reader.key(track)) return
        this.scanned = new ChorusAudio(scan)
        this.combine()
        if (this.project(s)) this.publish?.()
      } catch {
        // 解码器不可用、格式不支持或缓存已淘汰时，继续使用原歌词和实时频谱。
      }
    }, 350)
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
  }
  private update(s: State, force = false) {
    const t = this.track
    if (!t) return false
    const p = s.prefs
    const duration = t.duration || s.duration || 0
    const sourceKey =
      p.preAnalyzeChorus &&
      p.chorusAudio &&
      p.showChorus &&
      p.autoDetectChorus &&
      !this.controller &&
      t.format !== 'M3U8'
        ? (this.analysis?.key(t) ?? '')
        : ''
    const key = [p.showChorus, p.autoDetectChorus, p.chorusAudio, p.offset, sourceKey].join(':')
    if (!force && key === this.settings && this.length === duration && this.lyrics === s.lines) return false
    this.settings = key
    this.lyrics = s.lines
    this.length = duration
    const detect =
      p.showChorus &&
      p.autoDetectChorus &&
      duration >= 25 &&
      duration <= 900 &&
      (t.path || sourceManifest(t.source)?.group === 'song') &&
      !this.reported.some((p) => p.kind === 'chorus' || p.kind === 'climax')
    if (detect && p.chorusAudio) this.audio ??= new ChorusAudio()
    else this.audio = undefined
    this.schedule(s, this.audio && sourceKey ? JSON.stringify([sourceKey, duration]) : '', sourceKey)
    this.repeats = detect ? lyricRepeats(s.lines, duration, p.offset) : undefined
    this.combine()
    return this.project(s)
  }

  stop() {
    this.scanTask?.abort()
    this.scanTask = undefined
    this.early = undefined
    this.scanned = undefined
    this.scanKey = ''
    this.publish = undefined
    clearTimeout(this.timer)
    this.controller?.abort()
    this.controller = undefined
    this.track = undefined
    this.chapters = undefined
    this.reported = []
    this.lyrics = undefined
    this.audio = undefined
    this.repeats = undefined
    this.length = 0
  }
  sync(s: State, recording: Local | undefined, publish: () => void) {
    const track = s.prefs.showSongSections && !recording?.video ? recording : undefined
    const chapters = track?.path && Array.isArray(track.chapters) ? track.chapters : undefined
    if (this.track === track && this.chapters === chapters) {
      this.update(s)
      return
    }
    this.stop()
    this.publish = publish
    this.track = track
    this.chapters = chapters
    s.songSections = undefined
    if (!track) return
    this.lookup(track, () => {
      if (this.update(s, true)) publish()
    })
    this.update(s, true)
  }
  private lookup(track: Local, complete: () => void) {
    const chapters = this.chapters
    if (track.path) {
      if (chapters?.length) this.reported = namedChapters(chapters, track.duration)
      return
    }
    if (!track.remote || !track.source) return
    const { remote, source, duration } = track
    const inline = songSections(remote.songSections, duration)
    const parts = inline.length ? inline : sectionFields(source, remote, duration)
    if (parts.length) {
      this.reported = parts
      if (parts.some((p) => p.kind !== 'vocal')) return
    }
    const read = sourceAdapter(source)?.songSections
    // 缺歌曲 MID 时该适配器无法查询段落，无需为无效查找推迟有效的本地估算。
    if (!read || (source === 'QQ' && !remote.id)) return
    const key = JSON.stringify([source, track.id, String(remote.id ?? ''), String(remote.hash ?? '')])
    const cached = this.cache.get(key)
    if (cached) {
      this.reported = songSections(cached, duration)
      return
    }
    // 快速连按上一首或下一首时避免逐次发送请求。
    const controller = (this.controller = new AbortController())
    this.timer = setTimeout(async () => {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(4000)])
      try {
        const response = await withAccountReads(source, () => read(track, signal))
        if (signal.aborted || !response.length) return
        const result = songSections([...response, ...parts], duration)
        if (!result.length) return
        if (this.cache.size >= 100) this.cache.delete(this.cache.keys().next().value!)
        this.cache.set(key, result)
        this.reported = result
      } catch {
        // 可选元数据不得中断播放、歌词或音质选择。
      } finally {
        if (!controller.signal.aborted) {
          this.controller = undefined
          complete()
        }
      }
    }, 180)
  }
}
