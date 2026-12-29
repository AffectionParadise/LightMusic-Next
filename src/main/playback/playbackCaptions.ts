import { dialog, type BrowserWindow } from 'electron'
import { extname } from 'node:path'
import { active, type State, type Local } from '../../shared/model'
import type { PlaybackTools, CaptionCorrection, SubtitleRow, ToolCommand } from '../../shared/playbackTools'
import { matchingCaptions, captionFile } from '../../services/lyrics/captionFile'
import { renderScript } from '../../services/lyrics/ass'
import { writeFile } from 'node:fs/promises'
import { timedExport } from '../../core/timedExport'
import { available, type CaptionTrack } from '../../services/lyrics/captionEngine'
import { bitmapFormats, containers, subtitleExtensions } from '../../shared/lyricFiles'

// 字幕轨、撤销记录和修订号必须一起切换。清空或重开时同时撤销文件读取和待返回的选取框。
export class PlaybackCaptions {
  private request?: AbortController
  private picker = 0
  private serial = 0
  private changes: { track: CaptionTrack; before: SubtitleRow; after: SubtitleRow }[] = []
  private tracks: CaptionTrack[] = []
  constructor(
    private state: () => State,
    private refresh: () => void
  ) {}
  cancel() {
    ++this.picker
    this.request?.abort()
    this.request = undefined
  }
  reset() {
    this.cancel()
    this.tracks = []
    this.changes = []
    return ++this.serial
  }
  start(t: Local, tools: PlaybackTools) {
    if (t.video && t.path) {
      const task = (this.request = new AbortController())
      void matchingCaptions(t.path, task.signal)
        .then((tracks) => {
          if (task.signal.aborted || tools !== this.state().tools || !tracks.length) return
          this.install(tracks, false)
          this.refresh()
        })
        .catch(() => {})
    }
  }
  primary(tools: PlaybackTools) {
    return this.tracks[tools.primary]
  }
  recognized(tools: PlaybackTools, track: CaptionTrack) {
    this.cancel()
    tools.busy = false
    this.install([track], tools.primary !== -1)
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
  async load(win: BrowserWindow, t: Local | undefined, id: string, mode?: string) {
    const s = this.state(),
      tools = s.tools
    if (!tools || !t?.video || t.id !== id || active(s)?.id !== id) return ''
    const picker = ++this.picker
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
    if (!file?.trim() || tools !== s.tools || picker !== this.picker) return ''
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
  select(tools: PlaybackTools, action: 'primary' | 'secondary', v: number) {
    if (!Number.isInteger(v) || v < -1 || v >= this.tracks.length) return false
    tools[action] = v
    if (tools.primary === tools.secondary) tools[action === 'primary' ? 'secondary' : 'primary'] = -1
    tools.revision = ++this.serial
    return true
  }
  undo(tools: PlaybackTools) {
    const change = this.changes.pop()
    if (!change) return false
    const index = change.track.cues.indexOf(change.after)
    if (index < 0) return false
    change.track.cues[index] = change.before
    change.track.cues.sort((a, b) => a.start - b.start)
    tools.undoCount = this.changes.length
    tools.revision = ++this.serial
    return true
  }
  clear(tools: PlaybackTools) {
    tools.revision = this.reset()
    tools.undoCount = 0
    tools.primary = tools.secondary = -1
    tools.captionLabels = []
    tools.scriptFormats = []
    tools.busy = false
    tools.issue = ''
  }
  async save(c: ToolCommand, win: BrowserWindow, t: Local, tools: PlaybackTools) {
    const s = this.state()
    const n = tools.notes
    const revision = tools.revision
    const picker = this.picker
    const cn = (a: string, b: string) => (s.prefs.language === 'en' ? b : a)
    const format = c.label
    const second = c.value === 1
    const index = second ? tools.secondary : tools.primary
    const script =
      t.video && format && format === tools.scriptFormats?.[index] ? this.tracks[index]?.ass : undefined
    if (!format || (!script && !['srt', 'vtt', 'lrc'].includes(format))) return ''
    const rows = t.video
      ? this.tracks[index]?.cues || []
      : s.lines
          .map((line, i) => ({
            start: line.time,
            end: line.endTime ?? (s.lines[i + 1]?.time > line.time ? s.lines[i + 1].time : line.time + 4),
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
    if (
      !filePath ||
      picker !== this.picker ||
      s.tools !== tools ||
      s.session !== c.session ||
      tools.revision !== revision
    )
      return ''
    if (extname(filePath).toLowerCase() !== '.' + format)
      return cn('请保留文件扩展名', 'Keep the file extension')
    try {
      await writeFile(filePath, text, { flag: 'wx' })
    } catch {
      return cn('无法写入，请选择未使用的文件名', 'Could not save. Choose a new file name')
    }
    return ''
  }
}
