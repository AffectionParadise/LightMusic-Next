import { useEffect, useMemo, useRef, useState } from 'react'
import { lineEnd } from '../../../../core/lyrics'
import { active, type State } from '../../../../shared/model'
import {
  movieRates,
  movieSeconds,
  movieTimeline,
  type MovieAudio,
  type MovieCodec,
  type MovieStatus
} from '../../../../shared/lyricMovie'
import { PlaybackToggleIcon, SegmentSetting } from '../../ui/Controls'
import { Slider } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'
import { setExporting } from './useSampling'
import { exportFrames, framePainter, type CaptionPosition } from './movieFrames'
import './movie.css'

const timecode = (seconds: number) => {
  const ms = Math.max(0, Math.round(seconds * 1000))
  const n = Math.floor(ms / 1000)
  return (
    [...(n >= 3600 ? [Math.floor(n / 3600)] : []), Math.floor(n / 60) % 60, n % 60]
      .map((v) => String(v).padStart(2, '0'))
      .join(':') +
    (ms % 1000
      ? '.' +
        String(ms % 1000)
          .padStart(3, '0')
          .replace(/0+$/, '')
      : '')
  )
}
async function detectEncoder() {
  const ctx = document.createElement('canvas').getContext('2d', { alpha: true, willReadFrequently: true })
  if (!ctx) return false
  ctx.fillStyle = 'rgba(255,255,255,0.5)'
  ctx.fillRect(1, 0, 1, 1)
  const rgba = ctx.getImageData(0, 0, 2, 1).data
  if (rgba[3] !== 0 || rgba[7] < 126 || rgba[7] > 129) return false
  return (await window.light.lyricMovie({ type: 'probe', token: crypto.randomUUID() })) === 'ok'
}
function accent(el: HTMLCanvasElement) {
  return getComputedStyle(el).getPropertyValue('--accent').trim()
}

type Choice = 'whole' | 'remaining' | 'clip'
type Task = { done: number; stage: 'start' | 'render' | 'finish' | 'cancel' }
export function MovieSettings({ s, en, time }: { s: State; en: boolean; time: number }) {
  const tr = (zh: string, english: string) => (en ? english : zh)
  const [supported, setSupported] = useState<boolean>()
  const [available, setAvailable] = useState<MovieStatus>()
  const [mode, select] = useState<Choice>('whole')
  const [audio, sound] = useState<MovieAudio>('none')
  const [codec, encode] = useState<MovieCodec>('qtrle')
  const [proRes, setProRes] = useState<boolean>()
  const [vp9, setVp9] = useState<boolean>()
  const [check, retry] = useState(0)
  const region = useRef<HTMLDivElement>(null)
  const [fps, rate] = useState(24)
  const [size, resize] = useState(720)
  const [portrait, rotate] = useState(false)
  const [placement, place] = useState<CaptionPosition>('lower')
  const [startValue, choose] = useState(0)
  const [length, change] = useState(10)
  const [task, update] = useState<Task>()
  const exporting = !!task
  useEffect(() => {
    setExporting(exporting)
    return () => setExporting(false)
  },[exporting])
  const [status, report] = useState<MovieStatus>()
  const [preview, play] = useState(false)
  const ref = useRef<HTMLCanvasElement>(null)
  const pending = useRef<string | undefined>(undefined)
  const track = active(s)
  const offset = s.prefs.offset
  const first = useMemo(
    () => s.lines.find((l) => l.time >= 0 && l.text && l.kind !== 'instrumental'),
    [s.lines]
  )
  const { duration, estimated } = useMemo(
    () => movieTimeline(s.duration || track?.duration || 0, s.lines, offset),
    [s.duration, track?.duration, s.lines, offset]
  )
  const timed =
    !!first && s.lines[0].time >= 0 && !track?.video && duration > 0 && Number.isFinite(duration)
  const max = Math.max(0, Math.floor((duration - 0.1) * 10) / 10)
  const start = mode === 'whole' ? 0 : Math.min(max, startValue)
  const span = mode === 'clip' ? Math.min(length, duration - start) : duration - start
  const frames = Math.max(0, Math.ceil(span * fps - 1e-6))
  const end = start + span
  const width = portrait ? size : (size * 16) / 9,
    height = portrait ? (size * 16) / 9 : size
  const busy = !!task
  const progress = task ? task.done / frames : 0
  const anchor = useMemo(() => {
    if (!timed || !frames) return
    const index = s.lines.findIndex(
      (line, i) =>
        line.text &&
        line.kind !== 'instrumental' &&
        line.time - offset < end &&
        lineEnd(s.lines, i, duration, offset) - offset > start
    )
    if (index < 0) return
    const from = Math.max(start, s.lines[index].time - offset)
    const to = Math.min(end, lineEnd(s.lines, index, duration, offset) - offset)
    return Math.min(from + 0.4, (to + from) / 2)
  }, [timed, s.lines, offset, start, end, duration, frames])
  useEffect(() => {
    let mounted = true
    const observer = new IntersectionObserver(entries => {
      if (!mounted || !entries.some(item => item.isIntersecting)) return
      observer.disconnect()
      void window.light.lyricMovie({ type: 'probeProRes', token: crypto.randomUUID() })
        .then(result => { if (mounted) setProRes(result === 'ok') })
        .catch(() => { if (mounted) setProRes(false) })
        .then(async () => {
          if (!mounted) return
          const result = await window.light.lyricMovie({ type: 'probeVp9', token: crypto.randomUUID() })
          if (mounted) setVp9(result === 'ok')
        })
        .catch(() => { if (mounted) setVp9(false) })
    })
    if (region.current) observer.observe(region.current)
    return () => {
      mounted = false
      observer.disconnect()
    }
  }, [check])
  useEffect(() => {
    let mounted = true
    void detectEncoder()
      .then((ok) => {
        if (mounted) setSupported(ok)
      })
      .catch(() => {
        if (mounted) setSupported(false)
      })
    void window.light
      .lyricMovie({ type: 'audio', session: s.session, token: crypto.randomUUID() })
      .then((v) => {
        if (mounted) setAvailable(v)
      })
      .catch(() => {
        if (mounted) setAvailable('unavailable')
      })
    return () => {
      mounted = false
      const token = pending.current
      pending.current = undefined
      if (token) void window.light.lyricMovie({ type: 'cancel', token }).catch(() => undefined)
    }
  }, [s.session])
  useEffect(() => {
    report(undefined)
    play(false)
  }, [mode, start, length, fps, width, audio, placement])
  const latest = useRef(s)
  latest.current = s
  useEffect(() => {
    const canvas = ref.current
    if (!canvas || anchor === undefined || !supported) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const { paint } = framePainter(ctx, latest.current, accent(canvas), placement, duration)
    paint(anchor)
    if (!preview) return
    const begin = performance.now()
    let raf = 0,
      previous = -1
    const draw = (at: number) => {
      const elapsed = (at - begin) / 1000
      if (elapsed >= Math.min(8, end - anchor)) {
        play(false)
        return
      }
      const tick = Math.floor(elapsed * fps)
      if (tick !== previous) paint(anchor + tick / fps)
      previous = tick
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [
    anchor,
    duration,
    end,
    placement,
    portrait,
    preview,
    fps,
    supported,
    offset,
    s.prefs.wordByWord,
    s.prefs.translation,
    s.prefs.lyricFont,
    s.prefs.simulateLyrics,
    s.session
  ])
  function cancel() {
    const token = pending.current
    if (!token) return
    update((old) => old && { ...old, stage: 'cancel' })
    void window.light
      .lyricMovie({ type: 'cancel', token })
      .catch(() => undefined)
      .finally(() => {
        if (token === pending.current) {
          pending.current = undefined
          update(undefined)
          report('cancel')
        }
      })
  }
  async function save() {
    if (pending.current || !ref.current || anchor === undefined || !frames || span > movieSeconds) return
    const token = (pending.current = crypto.randomUUID())
    const color = accent(ref.current)
    const format = { width, height, fps, frames }
    report(undefined)
    play(false)
    update({ stage: 'start', done: 0 })
    const call = window.light.lyricMovie
    try {
      const ready = await call({ token, type: 'start', session: s.session, format, audio, start, codec })
      if (pending.current !== token) return
      if (ready !== 'ok') {
        report(ready)
        return
      }
      const render = exportFrames(format, s, color, placement, start, duration)
      let last = -Infinity
      for (let index = 0; index < frames;) {
        if (pending.current !== token) return
        const sample = render(index)
        const result = await call({ token, type: 'append', index, ...sample })
        if (pending.current !== token) return
        if (result !== 'ok') {
          await call({ token, type: 'cancel' }).catch(() => undefined)
          if (pending.current === token) report(result)
          return
        }
        index += sample.repeat
        if (performance.now() - last > 90) {
          update({ stage: 'render', done: index })
          last = performance.now()
        }
      }
      update({ stage: 'finish', done: frames })
      const finished = await call({ token, type: 'finish' })
      if (pending.current === token) report(finished)
    } catch {
      if (pending.current === token) {
        await call({ token, type: 'cancel' }).catch(() => undefined)
        if (pending.current === token) report('error')
      }
    } finally {
      if (pending.current === token) {
        pending.current = undefined
        update(undefined)
      }
    }
  }
  const feedback: Partial<Record<MovieStatus, string>> = {
    ok: tr('已保存', 'Saved'),
    cancel: tr('已取消', 'Cancelled'),
    short: tr(
      '音频短于所选范围，请缩短片段或更换音频。',
      'Audio is too short. Trim the range or choose another file.'
    ),
    decode: tr(
      '无法解码所选音频，请更换文件或选择无声。',
      'Cannot decode audio. Choose another file or export without sound.'
    ),
    encoder: tr('透明编码失败，可改用 QTRLE 重试。', 'Alpha encoding failed. Try QTRLE.'),
    space: tr('保存位置空间不足，请更换目录。', 'Not enough storage. Choose another folder.'),
    changed: tr('歌曲已切换，请重新导出。', 'Track changed. Start a new export.'),
    error: tr('导出失败，请检查文件名与保存权限。', 'Export failed. Check the file name and write access.')
  }
  const live = task
    ? task.stage === 'start'
      ? tr('准备导出与音轨…', 'Preparing export…')
      : task.stage === 'cancel'
        ? tr('正在取消…', 'Cancelling…')
        : task.stage === 'finish'
          ? codec === 'vp9' ? tr('正在编码透明 WebM…', 'Encoding WebM with alpha…')
            : codec === 'prores' ? tr('正在编码 ProRes 4444…', 'Encoding ProRes 4444…') : tr('正在封装…', 'Finalizing…')
          : Math.floor(progress * 100) + '% · ' + task.done + ' / ' + frames
    : undefined
  const summary = audio === 'none' ? tr('无声', 'Silent') : tr('立体声 · 48 kHz', 'Stereo · 48 kHz')
  const previewLabel = preview ? tr('停止预览', 'Stop preview') : tr('预览歌词动效', 'Preview captions')
  function range(value: string) {
    const next = value as Choice
    if (next === 'remaining' || mode === 'whole')
      choose(Math.min(max, Math.max(0, Math.floor(time * 10) / 10)))
    select(next)
  }
  const audioItems = [['none', tr('无声', 'Silent')]]
  if (available === 'local') audioItems.push(['track', tr('当前歌曲', 'Current track')])
  if (available === 'local' || available === 'external')
    audioItems.push(['file', tr('选择文件', 'Choose file')])
  return (
    <div className="lyric-movie" ref={region}>
      {supported === undefined ? (
        <p role="status">{tr('正在验证透明编码…', 'Checking alpha support…')}</p>
      ) : !supported ? (
        <p role="alert">{tr('透明画布或编码器不可用。', 'Alpha canvas or encoder unavailable.')}</p>
      ) : !timed ? (
        <p role="status">{tr('请播放带时间轴歌词的歌曲。', 'Choose a song with timed lyrics.')}</p>
      ) : (
        <>
          <section className="movie-composition">
            <div className="movie-preview" data-portrait={portrait || undefined}>
              {anchor !== undefined ? (
                <canvas
                  ref={ref}
                  width={portrait ? 360 : 640}
                  height={portrait ? 640 : 360}
                  aria-label={tr('歌词视频预览', 'Lyric video preview')}
                />
              ) : (
                <span>{tr('此范围没有歌词', 'No lyrics in range')}</span>
              )}
              {anchor !== undefined && (
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  data-tip={previewLabel}
                  aria-label={previewLabel}
                  aria-pressed={preview}
                  onClick={() => play(!preview)}
                >
                  <PlaybackToggleIcon playing={preview} size={15} />
                </button>
              )}
            </div>
            <div className="movie-meta">
              <div className="movie-tags">
                <span>{codec === 'vp9' ? 'WebM' : 'MOV'}</span>
                <span>{tr('透明背景', 'Alpha')}</span>
              </div>
              <strong>{track?.title}</strong>
              <small>
                {width} × {height} · {fps} FPS
              </small>
              <small>{summary}</small>
              <div className="movie-range">
                {timecode(start)} – {timecode(end)}
                <small>
                  {frames.toLocaleString(en ? 'en' : 'zh-CN')}
                  {tr(' 帧', ' frames')}
                </small>
              </div>
            </div>
          </section>
          <fieldset disabled={busy}>
            <SegmentSetting
              title={tr('透明编码', 'Alpha codec')}
              compact
              options={[['qtrle', 'QTRLE'], ['prores', 'ProRes 4444'], ['vp9', 'VP9']]}
              value={codec}
              disabled={id => (id === 'prores' && !proRes) || (id === 'vp9' && !vp9)}
              change={id => {
                encode(id === 'vp9' || id === 'prores' ? id : 'qtrle')
                report(undefined)
              }}
            />
            <p className="movie-note">
              {codec === 'vp9' ? tr(
                  '透明 WebM，合并音频时转为 Opus。请为两路临时视频预留空间。部分剪辑软件会忽略透明度。',
                  'WebM with alpha and optional Opus audio. Allow room for two temporary videos. Some editors ignore transparency.')
                : codec === 'prores'
                  ? tr('适用于剪辑。导出期间会在保存目录临时保留两份视频，请预留空间。', 'For editing. Allow space for both the temporary and final movies in the destination folder.')
                  : tr('无损 QuickTime 动画，保留透明通道。', 'Lossless QuickTime Animation with alpha.')}
            </p>
            <Reveal>{(!proRes || !vp9) && <div className="movie-probe">
              <p className="movie-note" role="status">
                {proRes === undefined || vp9 === undefined
                  ? tr('正在检测透明通道…', 'Checking alpha support…')
                  : [!proRes && 'ProRes', !vp9 && 'VP9'].filter(Boolean).join(' / ') +
                    tr(' 未通过透明度检测。', ' failed the alpha check.')}
              </p>
              <Reveal>{proRes !== undefined && vp9 !== undefined && <button type="button" className="pill" onClick={() => {
                if (!proRes) setProRes(undefined)
                if (!vp9) setVp9(undefined)
                retry(i => i + 1)
              }}>{tr('重新检测', 'Check again')}</button>}</Reveal>
            </div>}</Reveal>
            <SegmentSetting
              title={tr('导出范围', 'Range')}
              value={mode}
              change={range}
              options={[
                ['whole', estimated ? tr('全部歌词', 'All lyrics') : tr('整首歌曲', 'Full song')],
                ['remaining', tr('从当前位置', 'From playhead')],
                ['clip', tr('自选片段', 'Clip')]
              ]}
            />
            {estimated && (
              <p className="movie-note">
                {tr(
                  '歌曲时长未知，暂时导出至末句后 2 秒。完整音轨请等待读取歌曲时长。',
                  'Track length unknown. Export ends two seconds after the last lyric. Wait for the track length to include the full recording.'
                )}
              </p>
            )}
            <Reveal>
              {mode !== 'whole' && (
                <div className="movie-trim">
                  <Slider
                    label={tr('起点', 'Start')}
                    value={start}
                    min={0}
                    max={max || 0.1}
                    disabled={!max || busy}
                    step={0.1}
                    unit=" s"
                    change={choose}
                  />
                  {mode === 'clip' && (
                    <Slider
                      label={tr('时长', 'Length')}
                      min={0.1}
                      max={Math.max(0.1, Math.ceil((duration - start) * 10) / 10)}
                      step={0.1}
                      value={Math.min(length, Math.ceil((duration - start) * 10) / 10)}
                      unit=" s"
                      disabled={busy}
                      change={change}
                    />
                  )}
                </div>
              )}
            </Reveal>
            {audioItems.length > 1 && (
              <SegmentSetting
                title={tr('合并音频', 'Audio')}
                options={audioItems}
                value={audio}
                change={(v) => sound(v as MovieAudio)}
              />
            )}
            <p className="movie-note">
              {available === 'unavailable'
                ? tr(
                    '当前环境缺少音频解码器，可导出无声视频。',
                    'No audio decoder found. Silent export is available.'
                  )
                : audio === 'file'
                  ? tr(
                      '导出时选择本地音频。音频和歌词按同一起点裁切。',
                      'Pick a local file when exporting. Audio and lyrics share the same start time.'
                    )
                  : audio === 'track'
                    ? tr(
                        '使用本地原曲，不应用播放速度、音量或音效。',
                        'Uses the local recording without playback speed, volume or effects.'
                      )
                    : tr(
                        '适合导入剪辑软件叠加使用。保留逐字高亮、翻译和歌词偏移。',
                        'Layer over footage with word highlighting, translations and lyric timing intact.'
                      )}
            </p>
            <SegmentSetting
              title={tr('画面方向', 'Orientation')}
              value={portrait ? 'portrait' : 'landscape'}
              change={(v) => rotate(v === 'portrait')}
              options={[
                ['landscape', tr('横屏 16∶9', 'Landscape')],
                ['portrait', tr('竖屏 9∶16', 'Portrait')]
              ]}
            />
            <SegmentSetting
              title={tr('画面尺寸', 'Resolution')}
              value={String(size)}
              change={(v) => resize(Number(v))}
              options={[
                ['720', '720p'],
                ['1080', '1080p']
              ]}
            />
            <SegmentSetting
              title={tr('帧率', 'Frame rate')}
              compact
              value={String(fps)}
              change={(v) => rate(Number(v))}
              options={movieRates.map((v) => [String(v), v + ' FPS'])}
            />
            <SegmentSetting
              title={tr('字幕位置', 'Position')}
              compact
              value={placement}
              change={(v) => place(v as CaptionPosition)}
              options={[
                ['upper', tr('上方', 'Top')],
                ['center', tr('居中', 'Middle')],
                ['lower', tr('下方', 'Bottom')]
              ]}
            />
          </fieldset>
          {busy && (
            <p className="movie-note">
              {tr(
                '请留在本页，切歌或离开歌词设置会取消导出。',
                'Stay on this page. Changing tracks or leaving lyric settings cancels the export.'
              )}
            </p>
          )}
          <div className="movie-actions">
            <span role="status">
              {live ??
                (status && feedback[status]) ??
                (span > movieSeconds
                  ? tr('范围超过 6 小时，请分段导出。', 'Select up to six hours per export.')
                  : anchor === undefined
                    ? tr('请更换时间范围', 'Choose another range')
                    : codec === 'vp9' ? tr('WebM · 透明背景', 'WebM · Alpha')
                    : codec === 'prores' ? tr('ProRes 4444 · 透明背景', 'ProRes 4444 · Alpha')
                    : tr('无损透明编码 · 文件可能较大', 'Lossless alpha · Large files'))}
            </span>
            {busy ? (
              <button
                className="pill"
                disabled={(task.stage === 'finish' && codec === 'qtrle') || task.stage === 'cancel'}
                onClick={cancel}
              >
                {tr('取消导出', 'Cancel export')}
              </button>
            ) : (
              <>
                <button
                  className="pill"
                  onClick={() => {
                    choose(Math.min(max, Math.max(0, Math.floor((first.time - offset) * 10) / 10)))
                    select('remaining')
                  }}
                >
                  {tr('从首句开始', 'First line')}
                </button>
                <button
                  className="pill primary"
                  disabled={!frames || anchor === undefined || span > movieSeconds}
                  onClick={() => void save()}
                >
                  {tr('导出透明视频', 'Export alpha video')}
                </button>
              </>
            )}
          </div>
          {busy && (
            <div
              className="movie-progress"
              role="progressbar"
              aria-label={tr('导出进度', 'Export progress')}
              aria-valuemin={0}
              aria-valuemax={frames}
              aria-valuenow={task.done}
            >
              <span style={{ transform: 'scaleX(' + progress + ')' }} />
            </div>
          )}
        </>
      )}
    </div>
  )
}
