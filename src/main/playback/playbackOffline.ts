import { dialog, shell, type BrowserWindow } from 'electron'
import type { Local, State } from '../../shared/model'
import type { PlaybackTools, ToolCommand } from '../../shared/playbackTools'
import { ask } from '../decision'
import { asLyrics } from '../../services/lyrics/extraText'
import type { PlaybackCaptions } from './playbackCaptions'
import { SpeechModels } from '../../services/lyrics/speechModels'
import { capabilities, recognize, speechJob, offline } from '../../services/library/offlineTools'
import { basename } from 'node:path'

// 模型变更与推理共用同一任务。取消、换曲或关闭后，旧任务不得清除新任务状态。
export class PlaybackOffline {
  private models: SpeechModels
  private job?: AbortController
  private generation = 0
  constructor(
    profile: string,
    private state: () => State,
    private refresh: () => void,
    private display: (data: ReturnType<typeof asLyrics>) => void,
    private captions: Pick<PlaybackCaptions, 'primary' | 'recognized'>
  ) {
    this.models = new SpeechModels(profile)
  }
  cancel() {
    ++this.generation
    this.job?.abort()
  }
  installed(name: string) {
    return this.models.list().some((m) => m.installed && m.name === name)
  }
  status(name?: string) {
    const models = this.models.list()
    const speech = !!(
      offline.speech &&
      offline.ffmpeg &&
      (name ? models.some((m) => m.name === name && m.installed) : offline.model)
    )
    return { ...capabilities(), speech, models, mode: offline.speakers }
  }
  async process(t: Local, action: 'ocr' | 'stems' | 'speech', win: BrowserWindow) {
    const s = this.state(),
      tools = s.tools
    if (!tools?.offline?.[action] || tools.processing) return ''
    const cn = (a: string, b: string) => (s.prefs.language === 'en' ? b : a)
    if (action !== 'ocr' && (!t.path || t.source)) return ''
    const image = action === 'ocr' ? this.captions.primary(tools) : undefined
    if (action === 'ocr' && !image?.cues.some((c) => c.image))
      return cn('请先选择位图主字幕', 'Select a bitmap as primary')
    const generation = this.generation
    const output =
      action === 'stems'
        ? (await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] }))
            .filePaths[0]
        : undefined
    if (
      generation !== this.generation ||
      (action === 'stems' && !output) ||
      s.tools !== tools ||
      tools.processing
    )
      return ''
    ++this.generation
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
          if (image && this.captions.primary(tools) !== image) return ''
          this.captions.recognized(tools, { label: image ? 'OCR' : 'Whisper', cues: result.cues })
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
  async changeModel(c: ToolCommand, tools: PlaybackTools) {
    const s = this.state()
    const n = tools.notes
    const cn = (a: string, b: string) => (s.prefs.language === 'en' ? b : a)
    const generation = this.generation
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
      if (answer !== 'confirm' || generation !== this.generation || s.tools !== tools || tools.processing)
        return ''
    }
    ++this.generation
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
        tools.offline = this.status(n.speechModel)
        this.refresh()
      }
    }
    return ''
  }
}
