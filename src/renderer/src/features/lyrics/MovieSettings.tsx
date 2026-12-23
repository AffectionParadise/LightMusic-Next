import { useEffect, useMemo, useRef, useState } from 'react'
import { currentLine, lineEnd, lyricWords, wordProgress } from '../../../../core/lyrics'
import { active, type State } from '../../../../shared/model'
import { lyricFamily } from '../../../../shared/fonts'
import { lyricBand } from '../../../../shared/lyricMovie'
import { SegmentSetting } from '../../ui/Controls'
import { Slider } from '../../ui/Inputs'
import './movie.css'

function framePainter(ctx: CanvasRenderingContext2D, s: State, accent: string) {
  const { lines, prefs: p } = s
  const duration = s.duration || active(s)?.duration || 0
  const { width, height } = ctx.canvas
  const size = width * 0.044
  const family = JSON.stringify(lyricFamily(p) || 'Segoe UI') + ', sans-serif'
  const font = '700 ' + size + 'px ' + family
  const y = height * 0.78
  let previous = -2
  let words: ReturnType<typeof lyricWords> = []
  let widths: number[] = []
  let textWidth = 0
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  return (position: number) => {
    const time = position + p.offset
    const index = currentLine(lines, time)
    const line = lines[index]
    ctx.clearRect(0, 0, width, height)
    if (!line || !line.text || line.kind === 'instrumental') return
    const end = lineEnd(lines, index, duration, p.offset)
    if (time >= end) return
    ctx.font = font
    if (index !== previous) {
      words = p.wordByWord ? (p.simulateLyrics ? lyricWords(line, end) : line.words) : []
      widths = words.map((w) => ctx.measureText(w.text).width)
      textWidth = Math.min(ctx.measureText(line.text).width, width * 0.9)
      previous = index
    }
    ctx.save()
    ctx.globalAlpha = Math.max(0, Math.min(1, (time - line.time) * 8, (end - time) * 8))
    ctx.fillStyle = '#ffffff'
    ctx.shadowColor = 'rgba(0,0,0,0.65)'
    ctx.shadowBlur = size * 0.12
    ctx.shadowOffsetY = size * 0.04
    ctx.fillText(line.text, width / 2, y, width * 0.9)
    if (p.translation && line.sub) {
      ctx.font = '500 ' + size * 0.52 + 'px ' + family
      ctx.fillText(line.sub, width / 2, y + size * 1.14, width * 0.85)
    }
    if (widths.length) {
      const sum = widths.reduce((a, b) => a + b, 0)
      const sung = widths.reduce((a, b, i) => a + b * wordProgress(words, i, time), 0)
      ctx.beginPath()
      ctx.rect((width - textWidth) / 2, y - size, (textWidth * sung) / Math.max(1, sum), size * 1.8)
      ctx.clip()
      ctx.font = font
      ctx.shadowColor = 'transparent'
      ctx.fillStyle = accent
      ctx.fillText(line.text, width / 2, y, width * 0.9)
    }
    ctx.restore()
  }
}

async function detectEncoder() {
  try {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { alpha: true, willReadFrequently: true })
    if (!ctx) return false
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.fillRect(1, 0, 1, 1)
    const rgba = ctx.getImageData(0, 0, 2, 1).data
    if (rgba[3] !== 0 || rgba[7] < 126 || rgba[7] > 129) return false
    return (await window.light.lyricMovie({ type: 'probe', token: crypto.randomUUID() })) === 'ok'
  } catch {
    return false
  }
}

export function MovieSettings({ s, en, time }: { s: State; en: boolean; time: number }) {
  const tr = (zh: string, english: string) => (en ? english : zh)
  const [supported, setSupported] = useState<boolean>()
  useEffect(() => {
    let mounted = true
    void detectEncoder().then((ok) => {
      if (mounted) setSupported(ok)
    })
    return () => {
      mounted = false
    }
  }, [])
  const ref = useRef<HTMLCanvasElement>(null)
  const first = useMemo(
    () => s.lines.find((line) => line.time >= 0 && line.text && line.kind !== 'instrumental'),
    [s.lines]
  )
  const duration = s.duration || active(s)?.duration || 0
  const max = Math.max(0, Math.floor((duration - 1) * 10) / 10)
  const [cue, choose] = useState(() => Math.min(max, Math.max(0, Math.floor(time))))
  const start = Math.min(cue, max)
  const [seconds, change] = useState(10)
  const [fps, rate] = useState(24)
  const [width, resize] = useState(1280)
  const height = (width * 9) / 16
  const frames = Math.floor(Math.min(seconds, duration - start) * fps)
  const [progress, update] = useState<number>()
  const [status, report] = useState<'ok' | 'error' | 'cancel'>()
  const pending = useRef<string | undefined>(undefined)
  const busy = progress !== undefined
  const hasLyrics = !!first && s.lines[0].time >= 0 && !active(s)?.video && duration > 0
  const inRange = useMemo(
    () =>
      hasLyrics &&
      s.lines.some(
        (line, i) =>
          line.text &&
          line.kind !== 'instrumental' &&
          line.time - s.prefs.offset < start + frames / fps &&
          lineEnd(s.lines, i, duration, s.prefs.offset) - s.prefs.offset > start
      ),
    [hasLyrics, s.lines, s.prefs.offset, start, frames, fps, duration]
  )
  const accent = () => getComputedStyle(ref.current!).getPropertyValue('--accent').trim()
  useEffect(() => {
    if (!ref.current || !inRange) return
    const ctx = ref.current.getContext('2d')
    if (!ctx) return
    const head = s.lines.find(
      (line) => line.time >= start + s.prefs.offset && line.text && line.kind !== 'instrumental'
    )
    const anchor = currentLine(s.lines, start + s.prefs.offset)
    const current = s.lines[anchor]
    const visible =
      current &&
      current.kind !== 'instrumental' &&
      lineEnd(s.lines, anchor, duration, s.prefs.offset) > start + s.prefs.offset
    const preview = visible ? start : (head?.time ?? start) - s.prefs.offset
    framePainter(ctx, s, accent())(Math.min(preview + 0.4, start + (frames - 1) / fps))
  }, [s.lines, s.prefs, start, frames, inRange, fps, duration, supported])
  function cancel() {
    const token = pending.current
    pending.current = undefined
    if (token) void window.light.lyricMovie({ type: 'cancel', token }).catch(() => undefined)
  }
  useEffect(() => cancel, [])
  async function save() {
    if (pending.current || !inRange || !frames) return
    const token = (pending.current = crypto.randomUUID())
    report(undefined)
    update(0)
    try {
      const result = await window.light.lyricMovie({
        token,
        type: 'start',
        session: s.session,
        format: { width, height, fps, frames }
      })
      if (pending.current !== token) return
      if (result !== 'ok') {
        report(result)
        return
      }
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d', { alpha: true, willReadFrequently: true })
      if (!ctx) throw Error('Canvas')
      const paint = framePainter(ctx, s, accent())
      for (let index = 0; index < frames; index++) {
        if (pending.current !== token) return
        paint(start + index / fps)
        const band = lyricBand(height)
        const rgba = new Uint8Array(ctx.getImageData(0, height - band, width, band).data.buffer)
        const result = await window.light.lyricMovie({ token, type: 'append', index, rgba })
        if (pending.current !== token) return
        if (result !== 'ok') throw Error('Frame')
        update(index + 1)
      }
      const finished = await window.light.lyricMovie({ token, type: 'finish' })
      if (pending.current === token) report(finished)
    } catch {
      if (pending.current === token) {
        report('error')
        cancel()
        update(undefined)
      }
    } finally {
      if (pending.current === token) {
        pending.current = undefined
        update(undefined)
      }
    }
  }
  return (
    <div className="lyric-movie">
      <p>
        {tr(
          '无声 MOV · 内置 QuickTime Animation 编码。导出当前歌曲的定时歌词，保留逐字高亮、翻译和透明背景。',
          'Silent MOV · Built-in QuickTime Animation. Exports timed lyrics with word highlighting, translation and alpha.'
        )}
      </p>
      {supported === undefined ? (
        <p role="status">{tr('正在验证透明编码…', 'Checking alpha support…')}</p>
      ) : !supported ? (
        <p role="alert">{tr('透明画布或编码器不可用。', 'Alpha canvas or encoder unavailable.')}</p>
      ) : !hasLyrics ? (
        <p role="status">{tr('请播放带时间轴歌词的歌曲。', 'Choose a song with timed lyrics.')}</p>
      ) : (
        <>
          <div className="movie-preview">
            {inRange ? (
              <canvas
                ref={ref}
                width={640}
                height={360}
                aria-label={tr('歌词视频预览', 'Lyric video preview')}
              />
            ) : (
              <span>{tr('此范围没有歌词', 'No lyrics in this range')}</span>
            )}
          </div>
          <fieldset disabled={busy}>
            <SegmentSetting
              title={tr('画面尺寸', 'Resolution')}
              value={String(width)}
              options={[
                ['1280', '1280 × 720'],
                ['1920', '1920 × 1080']
              ]}
              change={(v) => resize(Number(v))}
            />
            <SegmentSetting
              title={tr('帧率', 'Frame rate')}
              value={String(fps)}
              options={[
                ['24', '24 FPS'],
                ['30', '30 FPS']
              ]}
              change={(v) => rate(Number(v))}
            />
            <Slider
              label={tr('起点', 'Start')}
              value={start}
              disabled={!max || busy}
              min={0}
              max={max || 1}
              step={0.1}
              unit=" s"
              change={choose}
            />
            <Slider
              label={tr('片段时长上限', 'Clip limit')}
              value={seconds}
              min={1}
              max={30}
              unit=" s"
              disabled={busy}
              change={change}
            />
          </fieldset>
          <div className="movie-actions">
            <span role="status">
              {busy
                ? progress + ' / ' + frames
                : status === 'ok'
                  ? tr('已保存', 'Saved')
                  : status === 'error'
                    ? tr('导出失败，请检查空间和文件名。', 'Export failed. Check space and file name.')
                    : status === 'cancel'
                      ? tr('已取消', 'Cancelled')
                      : (frames / fps).toFixed(1) + ' s · ' + frames + tr(' 帧', ' frames')}
            </span>
            {busy ? (
              <button
                className="pill"
                disabled={progress === frames}
                onClick={() => {
                  cancel()
                  update(undefined)
                  report('cancel')
                }}
              >
                {tr('取消导出', 'Cancel export')}
              </button>
            ) : (
              <>
                <button
                  className="pill"
                  onClick={() =>
                    choose(Math.min(max, Math.max(0, Math.floor((first.time - s.prefs.offset) * 10) / 10)))
                  }
                >
                  {tr('从首句开始', 'First line')}
                </button>
                <button className="pill primary" disabled={!frames || !inRange} onClick={() => void save()}>
                  {tr('导出透明视频', 'Export alpha video')}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
}
