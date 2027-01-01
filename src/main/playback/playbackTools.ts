import { PlaybackOffline } from './playbackOffline'
import { PlaybackCaptions } from './playbackCaptions'
import { trackChanged } from '../../core/queueTransfer'
import { privateMode } from '../../shared/playHistory'
import { PlaybackSleep } from './playbackSleep'
import { isXmLive } from '../../shared/ximalaya'
import { ask } from '../decision'
import { albumMembers } from '../../shared/albumAnalysis'
import { randomUUID } from 'node:crypto'
import type { asLyrics } from '../../services/lyrics/extraText'
import { dialog, type BrowserWindow } from 'electron'
import { active, type State, type Local } from '../../shared/model'
import {
  chapterBoundary,
  chapterLoopEnd,
  canRememberPosition,
  freshTools,
  markSelector,
  resumePosition,
  type ToolCommand,
  type CaptionCorrection
} from '../../shared/playbackTools'
import { charsets } from '../../services/lyrics/captionFile'
import { readChapterFile } from '../../services/media/chapters'

export class PlaybackTools {
  private readonly offline: PlaybackOffline
  private current?: Local
  private readonly captions: PlaybackCaptions
  private savedAt = 0
  private rewindUntil = 0
  readonly sleep: PlaybackSleep
  constructor(
    private state: () => State,
    private refresh: () => void,
    private persist: () => void,
    display: (data: ReturnType<typeof asLyrics>) => void,
    private library: () => Record<string, Local>,
    profile: string,
    quit: () => void
  ) {
    this.captions = new PlaybackCaptions(state, refresh)
    this.sleep = new PlaybackSleep(state, refresh, quit)
    this.offline = new PlaybackOffline(profile, state, refresh, display, this.captions)
  }
  close() {
    this.offline.cancel()
    this.captions.cancel()
    this.sleep.clock.cancel()
    this.remember()
  }
  private remember() {
    const s = this.state(),
      t = this.current
    // 仅听了回放片段就退出时，不能把更早的位置当作新进度，否则每次重开都会继续后退。
    if (s.time < this.rewindUntil) return
    this.rewindUntil = 0
    if (s.privateTrack || privateMode(s) || !t || !s.tools || !canRememberPosition(s.duration, s.prefs) || s.deferred) return
    const notes = s.tools.notes
    notes.position = resumePosition(s.time, s.duration)
    t.playbackNotes = notes
    this.savedAt = s.time
    return true
  }
  beforeSeek() {
    this.rewindUntil = 0
  }
  tick() {
    const s = this.state(),
      tools = s.tools
    if (!tools) return false
    if (s.playing && tools.stopAt != null && s.time >= tools.stopAt - 0.035) {
      this.sleep.end('chapter')
      tools.stopAt = undefined
      s.playing = false
      this.refresh()
      return true
    }
    if (Math.abs(s.time - this.savedAt) >= 5 && this.remember()) this.persist()
    return false
  }
  start(t: Local | undefined, key: string, time: number, explicit = false) {
    const s = this.state()
    if (s.tools && s.tools.key === key && t && t === this.current) {
      if (explicit) this.beforeSeek()
      return time
    }
    this.remember()
    this.rewindUntil = 0
    s.privateTrack = privateMode(s)
    this.offline.cancel()
    this.current = t
    const revision = this.captions.reset()
    this.savedAt = 0
    if (!t) {
      this.sleep.clock.cancel()
      s.tools = undefined
      return time
    }
    const notes = t.playbackNotes && Array.isArray(t.playbackNotes.marks) ? t.playbackNotes : { marks: [] }
    t.playbackNotes = notes
    const tools = (s.tools = freshTools(key, notes, t.chapters))
    tools.offline = this.offline.status(t.playbackNotes?.speechModel)
    tools.live = isXmLive(t)
    this.sleep.attach()
    tools.revision = revision
    this.captions.start(t, tools)
    if (explicit || privateMode(s) || time || !canRememberPosition(t.duration, s.prefs)) return time
    const saved = resumePosition(notes.position, t.duration)
    if (!saved || !s.prefs.resumeRewindSeconds) return saved
    this.rewindUntil = saved
    this.savedAt = Math.max(0, saved - s.prefs.resumeRewindSeconds)
    return this.savedAt
  }
  get(revision: number) {
    return this.captions.get(revision)
  }
  load(win: BrowserWindow, id: string, mode?: string) {
    return this.captions.load(win, this.current, id, mode)
  }
  correct(c: CaptionCorrection) {
    return this.captions.correct(c)
  }
  albumMeasurement({
    session,
    lufs,
    peak,
    ids
  }: {
    session: number
    lufs: number
    peak: number
    ids: string[]
  }) {
    const s = this.state(),
      t = this.current
    if (!t?.path || !s.tools || s.session !== session) return ''
    const members = albumMembers(t, s.tracks)
    const data = this.library()
    if (
      !members.includes(t.id) ||
      members.length !== ids.length ||
      members.some((id, i) => id !== ids[i] || !data[id]?.path || data[id].source)
    )
      return s.prefs.language === 'en' ? 'Album changed. Analyze again.' : '专辑成员已变更，请重新分析'
    const group = randomUUID()
    for (const id of members) {
      const notes = (data[id].playbackNotes ??= { marks: [] })
      notes.albumAnalysis = { lufs, peak, count: ids.length, group }
    }
    this.refresh()
    return ''
  }
  measurement({
    session,
    lufs,
    peak,
    wave,
    bpm,
    musicalKey
  }: {
    session: number
    lufs: number
    peak: number
    wave: number[]
    bpm?: number
    musicalKey?: string
  }) {
    const s = this.state()
    if (s.session !== session || !this.current?.path || !s.tools) return ''
    s.tools.notes.measurement = { lufs, peak, wave, bpm, musicalKey }
    s.tracks[this.current.id].bpm = this.current.bpm ?? bpm
    s.tracks[this.current.id].musicalKey = this.current.musicalKey || musicalKey
    s.tracks[this.current.id].energy = lufs
    trackChanged(s, this.current.id)
    this.current.playbackNotes = s.tools.notes
    this.refresh()
    return ''
  }
  async command(c: ToolCommand, win: BrowserWindow) {
    const s = this.state(),
      tools = s.tools,
      t = this.current
    const cn = (a: string, b: string) => (s.prefs.language === 'en' ? b : a)
    if (c.session !== s.session || !tools || !t || t.id !== active(s)?.id)
      return c.action === 'sleep' ? cn('播放内容已变化，请重新确认定时', 'Playback changed. Check the timer again.') : ''
    const n = tools.notes
    const v = c.value ?? s.time
    const point = Math.max(0, Math.min(v, s.duration || 604800))
    const clamp = (a: number, b: number) => Math.max(a, Math.min(v, b))
    if (['a', 'b', 'repeatLine', 'chapterLoop'].includes(c.action) && tools.remainingTracks) {
      const id = tools.sleepId
      const answer = await ask({
        kind: 'warning',
        title: cn('结束定时并设置循环？', 'Cancel the timer and loop?'),
        description: cn('区间循环会阻止曲目自然结束。', 'A loop prevents the track from ending.'),
        confirm: cn('取消定时并继续', 'Cancel timer and continue')
      })
      if (answer !== 'confirm' || s.session !== c.session || tools.sleepId !== id) return ''
    }
    switch (c.action) {
      case 'audioLanguage':
      case 'captionLanguage':
        n[c.action] = c.label
        break
      case 'saveTranscript': {
        return this.captions.save(c, win, t, tools)
      }
      case 'note':
      case 'mark':
        if (c.action === 'note') {
          if (!c.label?.trim()) return cn('请输入笔记内容', 'Enter a note')
          if (n.marks.some((m) => !m.moment && Math.abs(m.time - point) <= 0.1))
            return cn('此处已有书签，请选择其他时间', 'Bookmark already exists here')
        }
        if (n.marks.filter(m => m.moment?.kind !== 'tag').length >= 1000) return cn('书签已满', 'Bookmark limit reached')
        n.marks = [
          ...n.marks.filter((m) => m.moment || Math.abs(m.time - point) > 0.1),
          { time: point, label: c.label?.trim() || cn('书签 ', 'Bookmark ') + (n.marks.length + 1) }
        ].sort((a, b) => a.time - b.time)
        break
      case 'unmark':
        n.marks = n.marks.filter((m) => m.time !== v || (c.label != null ? c.label !== markSelector(m) : !!m.moment))
        break
      case 'a':
        tools.a = point
        tools.b = undefined
        tools.stopAt = undefined
        break
      case 'b':
        if (tools.a == null || point - tools.a < 0.3)
          return cn('B 点须在 A 点之后至少 0.3 秒', 'Choose B at least 0.3 seconds after A')
        tools.b = point
        break
      case 'clearLoop':
        tools.a = tools.b = undefined
        break
      case 'repeatLine': {
        const i = s.lines.findLastIndex((l) => l.time >= 0 && l.time <= s.time + s.prefs.offset)
        const line = s.lines[i]
        if (!line) return cn('当前没有定时歌词', 'No synced line here')
        const start = Math.max(0, line.time - s.prefs.offset)
        const end = (line.endTime ?? s.lines[i + 1]?.time ?? s.duration) - s.prefs.offset
        if (end - start < 0.3) return cn('本行过短', 'Line too short')
        tools.a = start
        tools.b = end
        tools.stopAt = undefined
        s.time = start
        win.webContents.send('seek', { session: s.session, time: start })
        break
      }
      case 'preparePractice': {
        if (s.deferred || s.error || s.stopping || !s.duration)
          return cn('请先加载曲目', 'Load the track first')
        s.playing = false
        s.time = point
        win.webContents.send('seek', { session: s.session, time: point })
        break
      }
      case 'albumTarget':
      case 'clearAlbumAnalysis': {
        const group = n.albumAnalysis?.group
        if (!group) return ''
        for (const p of Object.values(this.library())) {
          const notes = p.playbackNotes
          if (!notes?.albumAnalysis || notes.albumAnalysis.group !== group) continue
          if (c.action === 'clearAlbumAnalysis') delete notes.albumAnalysis
          else notes.albumAnalysis.target = v === 0 ? undefined : clamp(-30, -10)
        }
        break
      }
      case 'clearMeasurement':
        s.tracks[t.id].bpm = t.bpm
        s.tracks[t.id].musicalKey = t.musicalKey
        delete n.measurement
        delete n.target
        delete s.tracks[t.id].energy
        trackChanged(s, t.id)
        break
      case 'chapterLoop': {
        const chapter = tools.chapters.find((m) => m.time === v)
        if (!chapter) return ''
        const end = chapterLoopEnd(tools.chapters, chapter, s.duration)
        if (end == null) return cn('章节过短或未知长度', 'Chapter too short or unknown')
        tools.a = v
        tools.b = end
        tools.stopAt = undefined
        s.time = v
        win.webContents.send('seek', { session: s.session, time: v })
        break
      }
      case 'chapterEnd':
        tools.stopAt = tools.stopAt ? undefined : chapterBoundary(tools.chapters, s.time, s.duration)
        tools.a = tools.b = undefined
        break
      case 'sleep': {
        const message = this.sleep.command(c)
        if (message) return message
        break
      }
      case 'importChapters': {
        const file = (
          await dialog.showOpenDialog(win, {
            properties: ['openFile'],
            filters: [
              {
                name: 'CUE / OGM / WebVTT / Matroska / FFmetadata',
                extensions: ['cue', 'txt', 'chapters', 'vtt', 'xml', 'ffmeta']
              }
            ]
          })
        ).filePaths[0]
        if (!file || s.tools !== tools) return ''
        const list = await readChapterFile(file, t.path).catch(() => [])
        if (s.tools !== tools) return ''
        if (!list.length) return cn('未找到适用于当前文件的章节', 'No matching chapters')
        t.chapters = tools.chapters = list
        break
      }
      case 'primary':
      case 'secondary':
        if (!this.captions.select(tools, c.action, v)) return ''
        break
      case 'speechModel':
        if (
          tools.processing ||
          (c.label && !this.offline.installed(c.label))
        )
          return ''
        n.speechModel = c.label || undefined
        tools.offline = this.offline.status(n.speechModel)
        break
      case 'voiceMode':
        if (!tools.processing && ['', 'stereo', 'turns'].includes(c.label || ''))
          n.voiceMode = c.label || ''
        break
      case 'installModel':
      case 'removeModel': {
        return this.offline.changeModel(c, tools)
      }
      case 'cancelProcessing':
        this.offline.cancel()
        return ''
      case 'ocr':
      case 'speech':
      case 'stems':
        return this.offline.process(t, c.action, win)
      case 'announce':
        n.announce = !n.announce
        break
      case 'holdSeconds':
        n.holdSeconds = v > 0 ? clamp(0.05, 600) : undefined
        break
      case 'anchorEnd':
        n.anchorEnd = !n.anchorEnd
        break
      case 'plainAss':
        n.plainAss = !n.plainAss
        break
      case 'pjsFrames':
        n.pjsFrames = !n.pjsFrames
        break
      case 'safeArea':
        n.safeArea = v ? clamp(5, 50) : undefined
        break
      case 'undoCaption': {
        if (!this.captions.undo(tools)) return ''
        break
      }
      case 'clearCaptions':
        this.captions.clear(tools)
        break
      case 'encoding':
        if (c.label && charsets.includes(c.label)) n.encoding = c.label
        break
      case 'speed':
        n.speed = v === 0 ? undefined : clamp(0.5, 3)
        break
      case 'offset':
      case 'secondaryOffset':
        n[c.action] = clamp(-600, 600)
        break
      case 'scale':
        n.scale = clamp(0.5, 2)
        break
      case 'fps':
        n.fps = clamp(1, 120)
        break
      case 'loudness':
        if (n.measurement) n.target = v === 0 ? undefined : clamp(-30, -10)
        break
    }
    if (['a', 'b', 'clearLoop', 'repeatLine', 'chapterLoop', 'chapterEnd'].includes(c.action)) {
      if (tools.remainingTracks && !['clearLoop', 'chapterEnd'].includes(c.action)) this.sleep.clock.cancel()
      this.sleep.changeLoop()
    }
    t.playbackNotes = n
    this.refresh()
    return ''
  }
}
