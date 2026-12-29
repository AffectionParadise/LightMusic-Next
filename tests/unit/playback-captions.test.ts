import { expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'
import { empty, type Local } from '../../src/shared/model'
import { freshTools } from '../../src/shared/playbackTools'
import { PlaybackOffline } from '../../src/main/playback/playbackOffline'
import { PlaybackCaptions } from '../../src/main/playback/playbackCaptions'

const { open, save, load, write, speechJob } = vi.hoisted(() => ({
  open: vi.fn(),
  save: vi.fn(),
  load: vi.fn(),
  write: vi.fn(),
  speechJob: vi.fn()
}))
vi.mock('../../src/services/lyrics/speechModels', () => ({ SpeechModels: class {} }))
vi.mock('../../src/services/library/offlineTools', () => ({ speechJob, offline: {} }))
vi.mock('../../src/main/decision', () => ({}))
vi.mock('electron', () => ({ dialog: { showOpenDialog: open, showSaveDialog: save } }))
vi.mock('node:fs/promises', () => ({ writeFile: write }))
vi.mock('../../src/services/lyrics/captionFile', () => ({ captionFile: load }))

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function setup() {
  vi.clearAllMocks()
  const s = empty()
  const track = { id: 'video', title: '视频', duration: 40, video: true } as Local
  s.current = 'A'
  s.queue = [{ key: 'A', id: track.id }]
  s.tracks[track.id] = track
  const tools = (s.tools = freshTools('A'))
  const captions = new PlaybackCaptions(() => s, vi.fn())
  const win = {} as BrowserWindow
  const sample = (label: string) => ({ label, cues: [{ start: 0, end: 2, text: label }] })
  load.mockImplementation(async (path: string) => [sample(path)])
  return { s, tools, track, captions, win, sample }
}

it('两次打开字幕选择框，后发先到且先发迟到只能保留后选轨', async () => {
  const { captions, tools, track, win } = setup()
  const first = deferred<{ filePaths: string[] }>()
  open.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ filePaths: ['新.srt'] })
  const pending = captions.load(win, track, track.id)
  await captions.load(win, track, track.id)
  first.resolve({ filePaths: ['旧.srt'] })
  await pending
  expect(tools.captionLabels).toEqual(['新.srt'])
  expect(load).toHaveBeenCalledTimes(1)
  expect(tools.busy).toBe(false)
})

it('清空字幕和关闭分别取消尚未返回的文件选择和读取', async () => {
  const { captions, tools, track, win, sample } = setup()
  open.mockResolvedValue({ filePaths: ['轨.srt'] })
  const pending = captions.load(win, track, track.id)
  captions.clear(tools)
  await pending
  expect(load).not.toHaveBeenCalled()
  const read = deferred<ReturnType<typeof sample>[]>()
  load.mockReturnValueOnce(read.promise)
  const second = captions.load(win, track, track.id)
  await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1))
  captions.cancel()
  read.resolve([sample('迟到')])
  await second
  expect(tools.captionLabels).toEqual([])
})

it('导出期间校对使旧版本作废，撤销后可另存且不会覆盖同名文件', async () => {
  const { captions, tools, track, win, sample, s } = setup()
  captions.recognized(tools, sample('原文'))
  const revision = tools.revision
  save.mockResolvedValue({ filePath: '轨.srt' })
  const exportTrack = () =>
    captions.save(
      {
        type: 'playbackTools',
        session: s.session,
        action: 'saveTranscript',
        label: 'srt'
      },
      win,
      track,
      tools
    )
  const pending = exportTrack()
  captions.correct({
    type: 'captionCorrection',
    revision,
    secondary: false,
    index: 0,
    text: '修订',
    start: 1,
    end: 3
  })
  await pending
  expect(write).not.toHaveBeenCalled()
  expect(captions.get(revision)).toEqual([])
  expect(captions.get(tools.revision)[0][0].text).toBe('修订')
  expect(captions.undo(tools)).toBe(true)
  await exportTrack()
  expect(write).toHaveBeenCalledWith('轨.srt', expect.stringContaining('原文'), { flag: 'wx' })
})

it('取消后返回的分轨目录不能启动任务，正常确定后仅执行一次', async () => {
  const { captions, tools, track, win, s } = setup()
  const offline = new PlaybackOffline('', () => s, vi.fn(), vi.fn(), captions)
  tools.offline = { stems: true, speech: false, ocr: false }
  track.path = 'sample.wav'
  open.mockResolvedValue({ filePaths: ['out'] })
  const pending = offline.process(track, 'stems', win)
  offline.cancel()
  await pending
  expect(speechJob).not.toHaveBeenCalled()
  speechJob.mockResolvedValueOnce({ target: 'out' })
  await offline.process(track, 'stems', win)
  expect(speechJob).toHaveBeenCalledOnce()
  expect(tools.result).toContain('out')
  expect(tools.processing).toBe('')
})
