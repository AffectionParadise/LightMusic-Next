import { trackChanged } from '../../core/queueTransfer'
import { privateMode } from '../../shared/playHistory'
import { PlaybackSleep } from './playbackSleep'
import { isXmLive } from '../../shared/ximalaya'
import { ask } from '../decision'
import { albumMembers } from '../../shared/albumAnalysis'
import { randomUUID } from 'node:crypto'
import { renderScript } from '../../services/lyrics/ass'
import { SpeechModels } from '../../services/lyrics/speechModels'
import { capabilities, recognize, speechJob, offline } from '../../services/library/offlineTools'
import { asLyrics } from '../../services/lyrics/extraText'
import { writeFile } from 'node:fs/promises'
import { timedExport } from '../../core/timedExport'
import { dialog, shell, type BrowserWindow } from 'electron'
import { active, type State, type Local } from '../../shared/model'
import {
  chapterBoundary,
  freshTools,
  markSelector,
  resumePosition,
  type ToolCommand,
  type CaptionCorrection,
  type SubtitleRow
} from '../../shared/playbackTools'
import { matchingCaptions, captionFile, charsets } from '../../services/lyrics/captionFile'
import { available, type CaptionTrack } from '../../services/lyrics/captionEngine'
import { bitmapFormats, containers, subtitleExtensions } from '../../shared/lyricFiles'
import { readChapterFile } from '../../services/media/chapters'
import { extname, basename } from 'node:path'

export class PlaybackTools {
  private models: SpeechModels
  private current?: Local
  private request?: AbortController
  private job?: AbortController
  private serial = 0
  private changes: { track: CaptionTrack; before: SubtitleRow; after: SubtitleRow }[] = []
  private tracks: CaptionTrack[] = []
  private savedAt = 0
  readonly sleep: PlaybackSleep
  constructor(
    private state: () => State,
    private refresh: () => void,
    private persist: () => void,
    private display: (data: ReturnType<typeof asLyrics>) => void,
    private library: () => Record<string, Local>,
    profile: string,
    quit: () => void
  ) {
    this.sleep = new PlaybackSleep(state, refresh, quit)
    this.models = new SpeechModels(profile)
  }
  private offlineState(name?: string) {
    const models = this.models.list()
    const speech = !!(
      offline.speech &&
      offline.ffmpeg &&
      (name ? models.some((m) => m.name === name && m.installed) : offline.model)
    )
    return { ...capabilities(), speech, models, mode: offline.speakers }
  }
  close() {
    this.job?.abort()
    this.request?.abort()
    this.sleep.clock.cancel()
    this.remember()
  }
  private remember() {
    const s = this.state(),
      t = this.current
    if (s.privateTrack || privateMode(s) || !t || !s.tools || !s.prefs.rememberLongMedia || s.duration < 600 || s.deferred) return
    const notes = s.tools.notes
    notes.position = resumePosition(s.time, s.duration)
    t.playbackNotes = notes
    this.savedAt = s.time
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
    if (!s.privateTrack && !privateMode(s) && Math.abs(s.time - this.savedAt) >= 5 && s.duration >= 600 && s.prefs.rememberLongMedia) {
      this.remember()
      this.savedAt = s.time
      this.persist()
    }
    return false
  }
  start(t: Local | undefined, key: string, time: number) {
    const s = this.state()
    if (s.tools && s.tools.key === key && t && t.id === this.current?.id) return time
    this.remember()
    s.privateTrack = privateMode(s)
    this.job?.abort()
    this.current = t
    this.request?.abort()
    this.tracks = []
    this.changes = []
    this.savedAt = 0
    const revision = ++this.serial
    if (!t) {
      this.sleep.clock.cancel()
      s.tools = undefined
      return time
    }
    const notes = t.playbackNotes && Array.isArray(t.playbackNotes.marks) ? t.playbackNotes : { marks: [] }
    t.playbackNotes = notes
    const tools = (s.tools = freshTools(key, notes, t.chapters))
    tools.offline = this.offlineState(t.playbackNotes?.speechModel)
    tools.live = isXmLive(t)
    this.sleep.attach()
    tools.revision = revision
    if (t.video && t.path) {
      const task = (this.request = new AbortController())
      void matchingCaptions(t.path, task.signal)
        .then((tracks) => {
          if (task.signal.aborted || tools !== s.tools || !tracks.length) return
          this.install(tracks, false)
          this.refresh()
        })
        .catch(() => {})
    }
    return !privateMode(s) && !time && s.prefs.rememberLongMedia && t.duration >= 600
      ? resumePosition(notes.position, t.duration)
      : time
  }
  private install(tracks: CaptionTrack[], secondary: boolean) {
    const tools = this.state().tools!
    if (!tracks.length) return
    const old = secondary ? this.tracks : []
    if (!secondary) this.changes = []
    if (old.length >= 16) {
      const remove = tools.primary === 15 ? 14 : 15
      old.splice(remove, 1)
      if (tools.primary > remove) tools.primary--
    }
    this.changes = this.changes.filter((c) => old.includes(c.track))
    tools.undoCount = this.changes.length
    const index = old.length
    this.tracks = [...old, ...tracks].slice(0, 16)
    tools.captionLabels = this.tracks.map((t) => t.label)
    tools.scriptFormats = this.tracks.map((t) =>
      t.ass ? (t.ass.source.some((line) => /^\[V4 Styles\]/i.test(line)) ? 'ssa' : 'ass') : ''
    )
    if (secondary && tools.primary >= 0) tools.secondary = index
    else {
      tools.primary = 0
      tools.secondary = -1
    }
    tools.issue = ''
    tools.revision = ++this.serial
  }
  get(revision: number) {
    const tools = this.state().tools
    if (!tools || tools.revision !== revision) return []
    return [tools.primary, tools.secondary].map((i) => {
      const track = this.tracks[i]
      if (!track?.ass || !track.cues.length) return track?.cues || []
      const rows: SubtitleRow[] = track.cues.slice()
      rows[0] = { ...rows[0], assScript: renderScript(track.ass, rows) }
      return rows
    })
  }
  async load(win: BrowserWindow, id: string, mode?: string) {
    const s = this.state(),
      tools = s.tools,
      t = this.current
    if (!tools || !t?.video || t.id !== id || active(s)?.id !== id) return ''
    const embedded = mode === 'embedded'
    const file = embedded
      ? t.path
      : (
          await dialog.showOpenDialog(win, {
            properties: ['openFile'],
            filters: [
              { name: '字幕与歌词 / Timed text', extensions: subtitleExtensions },
              { name: '媒体内嵌轨 / Embedded', extensions: containers }
            ]
          })
        ).filePaths[0]
    if (!file || !file.trim() || tools !== s.tools) return ''
    this.request?.abort()
    const task = (this.request = new AbortController())
    tools.busy = true
    tools.issue = ''
    this.refresh()
    try {
      const rows = await captionFile(
        file,
        tools.notes.fps || 25,
        tools.notes.encoding || 'auto',
        task.signal,
        tools.notes.pjsFrames,
        tools.notes
      )
      if (!rows.length) throw Error()
      if (!task.signal.aborted && tools === s.tools)
        this.install(rows, mode === 'secondary' || (embedded && tools.primary !== -1))
    } catch {
      if (task.signal.aborted || tools !== s.tools) return ''
      const en = s.prefs.language === 'en'
      const advanced = [...bitmapFormats, ...containers].includes(extname(file).slice(1).toLowerCase())
      tools.issue =
        advanced && !available()
          ? en
            ? 'Caption engine not installed'
            : '尚未构建扩展字幕引擎'
          : en
            ? 'No readable captions. Check the format, encoding and file size.'
            : '未读到有效字幕，请检查格式、编码、配套文件及大小'
      return tools.issue
    } finally {
      if (!task.signal.aborted && tools === s.tools) {
        tools.busy = false
        this.refresh()
      }
    }
    return ''
  }
  correct(c: CaptionCorrection) {
    const s = this.state(),
      tools = s.tools
    if (!tools || tools.revision !== c.revision) return ''
    const track = this.tracks[c.secondary ? tools.secondary : tools.primary]
    const before = track?.cues[c.index]
    if (!before || before.image || !c.text.trim() || c.end <= c.start)
      return s.prefs.language === 'en' ? 'Invalid cue' : '请检查正文及起止时间'
    const after = { ...before, start: c.start, end: c.end, text: c.text.trim() }
    if (after.text !== before.text) delete after.tokens
    if (after.text !== before.text || after.start !== before.start || after.end !== before.end)
      delete after.runs
    this.changes.push({ track, before, after })
    if (this.changes.length > 100) this.changes.shift()
    tools.undoCount = this.changes.length
    track.cues[c.index] = after
    track.cues.sort((a, b) => a.start - b.start)
    tools.revision = ++this.serial
    this.refresh()
    return ''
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
  private async process(action: 'ocr' | 'stems' | 'speech', win: BrowserWindow) {
    const s = this.state(),
      tools = s.tools,
      t = this.current
    if (!t || !tools?.offline?.[action] || tools.processing) return ''
    const cn = (a: string, b: string) => (s.prefs.language === 'en' ? b : a)
    if (action !== 'ocr' && (!t.path || t.source)) return ''
    const image = action === 'ocr' ? this.tracks[tools.primary] : undefined
    if (action === 'ocr' && !image?.cues.some((c) => c.image))
      return cn('请先选择位图主字幕', 'Select a bitmap as primary')
    const output =
      action === 'stems'
        ? (await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] }))
            .filePaths[0]
        : undefined
    if ((action === 'stems' && !output) || s.tools !== tools || tools.processing) return ''
    const job = (this.job = new AbortController())
    const { signal } = job
    tools.processing = action
    tools.result = ''
    this.refresh()
    try {
      const result = image
        ? {
            cues: await recognize(image.cues, signal, (i, n) => {
              if (signal.aborted) return
              tools.processing = 'OCR ' + i + '/' + n
              this.refresh()
            }),
            target: undefined
          }
        : await speechJob(t.path!, s.duration, signal, output, {
            ...offline,
            model:
              !output && tools.notes.speechModel
                ? await this.models.verify(tools.notes.speechModel, signal)
                : offline.model,
            speakers: tools.notes.voiceMode ?? offline.speakers
          })
      if (s.tools !== tools || signal.aborted) return ''
      if (result.target) {
        tools.result = cn('已生成分轨目录 ', 'Created folder ') + basename(result.target)
      } else if (result.cues?.length) {
        if (t.video) {
          if (image && this.tracks[tools.primary] !== image) return ''
          this.request?.abort()
          tools.busy = false
          this.install([{ label: image ? 'OCR' : 'Whisper', cues: result.cues }], tools.primary !== -1)
        } else this.display(asLyrics(result.cues))
        tools.result = cn('已加载识别结果，请校对后另存', 'Loaded. Review and export to keep the result.')
      }
    } catch {
      if (!signal.aborted)
        tools.result = cn(
          '处理失败，请检查本地工具、模型、文件时长与剩余空间',
          'Check tools, models, length and free space'
        )
    } finally {
      if (this.job === job) {
        this.job = undefined
        tools.processing = ''
        this.refresh()
      }
    }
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
        const format = c.label
        const second = c.value === 1
        const index = second ? tools.secondary : tools.primary
        const script =
          t.video && format && format === tools.scriptFormats?.[index] ? this.tracks[index]?.ass : undefined
        if (!format || (!script && !['srt', 'vtt', 'lrc'].includes(format))) return ''
        const rows = t.video
          ? this.tracks[second ? tools.secondary : tools.primary]?.cues || []
          : s.lines
              .map((line, i) => ({
                start: line.time,
                end:
                  line.endTime ?? (s.lines[i + 1]?.time > line.time ? s.lines[i + 1].time : line.time + 4),
                text: [line.text, line.sub, line.roman].filter(Boolean).join('\n')
              }))
              .filter((l) => l.start >= 0)
        const offset = t.video
          ? s.prefs.subtitleOffset + (n.offset || 0) + (second ? n.secondaryOffset || 0 : 0)
          : s.prefs.offset
        const text = script
          ? renderScript(script, rows)
          : timedExport(rows, format, offset, t.video ? n.scale : 1)
        if (!text)
          return cn('没有可导出的定时文本，位图需先识别文字', 'No timed text. Bitmap tracks require OCR')
        const { filePath } = await dialog.showSaveDialog(win, {
          defaultPath: 'captions.' + format,
          filters: [{ name: format.toUpperCase(), extensions: [format] }]
        })
        if (!filePath || s.tools !== tools) return ''
        if (extname(filePath).toLowerCase() !== '.' + format)
          return cn('请保留文件扩展名', 'Keep the file extension')
        try {
          await writeFile(filePath, text, { flag: 'wx' })
        } catch {
          return cn('无法写入，请选择未使用的文件名', 'Could not save. Choose a new file name')
        }
        return ''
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
        const end = chapterBoundary(tools.chapters, v, s.duration)
        if (end - v < 0.3) return cn('章节过短或未知长度', 'Chapter too short or unknown')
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
        if (!Number.isInteger(v) || v < -1 || v >= this.tracks.length) return ''
        tools[c.action] = v
        if (tools.primary === tools.secondary) tools[c.action === 'primary' ? 'secondary' : 'primary'] = -1
        tools.revision = ++this.serial
        break
      case 'speechModel':
        if (
          tools.processing ||
          (c.label && !this.models.list().some((m) => m.installed && m.name === c.label))
        )
          return ''
        n.speechModel = c.label || undefined
        tools.offline = this.offlineState(n.speechModel)
        break
      case 'voiceMode':
        if (!tools.processing && ['', 'stereo', 'turns'].includes(c.label || ''))
          n.voiceMode = c.label || ''
        break
      case 'installModel':
      case 'removeModel': {
        if (tools.processing || !c.label) return ''
        const name = c.label,
          remove = c.action === 'removeModel'
        if (!this.models.list().some((m) => m.name === name && m.installed === remove)) return ''
        if (remove) {
          const answer = await ask({
            kind: 'trash',
            danger: true,
            title: cn('移除 Whisper 模型？', 'Remove Whisper model?'),
            description: cn(
              '将本地模型文件移到回收站。再次使用时需要重新下载。',
              'The model file will move to the trash. Download it again to use it.'
            ),
            items: [{ title: name }],
            confirm: cn('移到回收站', 'Move to trash')
          })
          if (answer !== 'confirm' || s.tools !== tools || tools.processing) return ''
        }
        const job = (this.job = new AbortController())
        tools.processing = 'Whisper · ' + name
        tools.result = ''
        this.refresh()
        try {
          if (remove) {
            const path = await this.models.verify(name, job.signal)
            job.signal.throwIfAborted()
            await shell.trashItem(path)
          } else
            await this.models.install(name, job.signal, (mb) => {
              if (s.tools === tools && !job.signal.aborted) {
                tools.processing = 'Whisper · ' + name + ' · ' + mb + ' MB'
                this.refresh()
              }
            })
          if (this.job === job && !job.signal.aborted) {
            if (!remove) n.speechModel = name
            else if (n.speechModel === name) delete n.speechModel
          }
        } catch {
          if (!job.signal.aborted)
            tools.result = cn(
              '模型操作失败，请检查网络、容量和文件校验',
              'Model operation failed. Check network, space and checksum.'
            )
        } finally {
          if (this.job === job) {
            this.job = undefined
            tools.processing = ''
            tools.offline = this.offlineState(n.speechModel)
            this.refresh()
          }
        }
        return ''
      }
      case 'cancelProcessing':
        this.job?.abort()
        return ''
      case 'ocr':
      case 'speech':
      case 'stems':
        return this.process(c.action, win)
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
        const change = this.changes.pop()
        if (!change) return ''
        const index = change.track.cues.indexOf(change.after)
        if (index < 0) return ''
        change.track.cues[index] = change.before
        change.track.cues.sort((a, b) => a.start - b.start)
        tools.undoCount = this.changes.length
        tools.revision = ++this.serial
        break
      }
      case 'clearCaptions':
        this.changes = []
        tools.undoCount = 0
        this.request?.abort()
        this.tracks = []
        tools.primary = tools.secondary = -1
        tools.captionLabels = []
        tools.scriptFormats = []
        tools.revision = ++this.serial
        tools.busy = false
        tools.issue = ''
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
      case 'private':
        s.prefs.privateControls = !s.prefs.privateControls
        break
      case 'remember':
        s.prefs.rememberLongMedia = !s.prefs.rememberLongMedia
        break
      case 'loudness':
        if (n.measurement) n.target = v === 0 ? undefined : clamp(-30, -10)
        break
      case 'contrast':
        s.prefs.highContrastCaptions = !s.prefs.highContrastCaptions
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
