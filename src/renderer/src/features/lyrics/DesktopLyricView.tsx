import { useReadingLine } from './useReadingLine'
import { deskRubyRow } from '../../../../core/desktop'
import { introCountdown, type Line } from '../../../../core/lyrics'
import type { Prefs } from '../../../../shared/model'
import { useRef, useState, useLayoutEffect, useMemo, type CSSProperties, useEffect } from 'react'
import { useLyricFont } from './useLyricFont'
import { DeskLine } from './DeskLine'
import { api } from '../../audio/audio'
import { PlaybackToggleIcon, Segments } from '../../ui/Controls'
import { useOverflowHint } from '../../ui/Tooltip'

type Frame = {
  page?: ReturnType<typeof useReadingLine>['page']
  partner?: Line
  line?: Line
  next?: Line
  title: string
  artist?: string
  time: number
  end: number
  session: number
  playing?: boolean
  countdown?: string
  countdownSeconds?: number
}
const wordBreaks = new Intl.Segmenter(undefined, { granularity: 'word' })
// 仅翻译字幕可拆行，下一句原文始终一行。按请求尺寸测量，避免第二行适配反复触发拆行。
function Subtitle({ frame, p }: { frame: Frame; p: Prefs }) {
  const { line, next, time, end } = frame
  const bilingual = p.deskMode === 'dual'
  const translation = bilingual && p.translation ? line?.sub : undefined
  const roman = bilingual ? line?.roman : undefined
  const both = !!(roman && translation)
  const text = (bilingual ? roman || translation : next?.text) || ''
  const timed = bilingual && text ? (roman ? line?.romanWords : line?.subWords) : undefined
  const container = useRef<HTMLDivElement>(null)
  const typeface = useLyricFont(p)
  const [split, wrap] = useState(0)
  useLayoutEffect(() => {
    if (!text || !bilingual || both || timed?.length) {
      wrap(0)
      return
    }
    const el = container.current!
    const ctx = document.createElement('canvas').getContext('2d')
    if (!ctx) return
    const size = Math.max(14, p.deskSize * 0.53)
    ctx.font = '550 ' + size + 'px ' + getComputedStyle(el).fontFamily
    const width = ctx.measureText(text).width
    const measure = () => {
      if (width <= el.clientWidth) {
        wrap(0)
        return
      }
      let best = 0,
        error = width / 2,
        current = 0
      for (const { index, segment } of wordBreaks.segment(text)) {
        const diff = Math.abs(current - width / 2)
        if (diff < error) {
          best = index
          error = diff
        }
        if (current > width / 2) break
        current += ctx.measureText(segment).width
      }
      wrap(best)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [text, bilingual, both, p.deskSize, typeface, timed])
  const rows = useMemo(
    () =>
      roman && translation
        ? [
            { text: roman, words: timed ?? [], time: line?.time ?? time },
            { text: translation, words: line?.subWords ?? [], time: line?.time ?? time }
          ]
        : timed?.length
          ? [{ text, words: timed, time: timed[0].startTime }]
          : (split ? [text.slice(0, split).trimEnd(), text.slice(split).trimStart()] : [text]).map(
              (part) => ({
                text: part,
                furigana: bilingual ? undefined : next?.furigana,
                time: line?.time ?? time,
                words: []
              })
            ),
    [text, split, line?.time, timed, roman, translation, line?.subWords, bilingual, next?.furigana]
  )
  return (
    <div className={'desk-sub' + (rows.length > 1 ? ' two-rows' : '')} ref={container}>
      {rows.map((row, i) => (
        <DeskLine
          key={i}
          line={row}
          time={time}
          end={end}
          align={p.deskAlign}
          reduce={p.reduce}
          simulate={false}
          title=""
        />
      ))}
    </div>
  )
}
function Lines({ frame, p, live = false }: { frame: Frame; p: Prefs; live?: boolean }) {
  const { line, time, end, title } = frame
  const remaining = frame.countdown?.split(' ').length ?? 0
  // 锁定、设置预览和退场副本不参与键盘导航。
  const titleHint = useOverflowHint(live ? title : '')
  const artistHint = useOverflowHint(live ? frame.artist ?? '' : '')
  return (
    <div className="desk-lines">
      {p.deskTitle && line && (
        <small className="desk-title">
          <span className="desk-meter" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span ref={titleHint}>{title}</span>
          {frame.artist && <span ref={artistHint}>{frame.artist}</span>}
        </small>
      )}
      {frame.countdown ? (
        <div className="desk-dots" role="timer" aria-label={p.language === 'en'
          ? (remaining === 1 ? '1 second until lyrics' : remaining + ' seconds until lyrics')
          : '距首句还有 ' + remaining + ' 秒'}>
          {Array.from({ length: frame.countdownSeconds ?? p.deskCountdownSeconds }, (_, i) => (
            <i key={i} className={i < remaining ? 'lit' : ''} />
          ))}
        </div>
      ) : (
        <DeskLine
          align={line?.side === 'end' ? 'right' : line?.side === 'start' ? 'left' : p.deskAlign}
          simulate={p.deskSimulate}
          page={frame.page}
          line={line}
          time={time}
          title={title}
          end={end}
          reduce={p.reduce}
        />
      )}
      {p.deskMode !== 'single' && frame.partner ? (
        <div className="desk-sub desk-partner" data-agent={frame.partner.agent}>
          <DeskLine
            align={
              frame.partner.side === 'end' ? 'right' : frame.partner.side === 'start' ? 'left' : p.deskAlign
            }
            simulate={p.deskSimulate}
            line={frame.partner}
            time={time}
            end={frame.partner.endTime ?? end}
            title=""
            reduce={p.reduce}
          />
        </div>
      ) : !line && !frame.countdown && frame.artist ? (
        <div className="desk-sub idle-artist" ref={artistHint}>{frame.artist}</div>
      ) : (
        p.deskMode !== 'single' && (line || p.deskMode === 'next') && <Subtitle frame={frame} p={p} />
      )}
    </div>
  )
}

// 每次尺寸变化只测量整首歌一次。缺翻译时原文基线不动，纯单语曲目不留空行。
export function DesktopLyricView({
  p,
  all,
  bilingual = true,
  ...frame
}: Frame & { p: Prefs; all?: Line[]; bilingual?: boolean }) {
  const previous = useRef(frame)
  const surface = useRef<HTMLDivElement>(null)
  const [outgoing, fade] = useState<Frame>()
  const [two, reserve] = useState(false)
  const { session, line, time } = frame
  const mode = p.deskMode === 'dual' && !bilingual ? 'single' : p.deskMode
  const prefs = mode === p.deskMode ? p : { ...p, deskMode: mode }
  const typeface = useLyricFont(p)
  // 异步补齐注音、和声或下一句也要参与判断，切到没有假名的短句时不跳基线。
  const annotated = useMemo(
    () => all?.some((l) => l.furigana?.length || l.backing?.some((b) => b.furigana?.length)),
    [all]
  ) ?? !!(line?.furigana?.length || frame.next?.furigana?.length || frame.partner?.furigana?.length)
  const secondary = useMemo(
    () => (all && mode === 'dual' ? all.flatMap((l) => [l, ...(l.backing ?? [])]) : []),
    [mode, all]
  )
  const translations = useMemo(
    () =>
      secondary
        .map((l) =>
          l.roman ? (l.romanWords ? undefined : l.roman) : p.translation && !l.subWords ? l.sub : undefined
        )
        .filter((t): t is string => !!t),
    [secondary, p.translation]
  )
  useLayoutEffect(() => {
    if (p.translation && secondary.some((l) => l.roman && l.sub)) {
      reserve(true)
      return
    }
    if (!translations.length) {
      reserve(false)
      return
    }
    const view = surface.current!
    const ctx = document.createElement('canvas').getContext('2d')
    if (!ctx) return
    const size = Math.max(14, p.deskSize * 0.53)
    ctx.font = '550 ' + size + 'px ' + getComputedStyle(view).fontFamily
    const widest = translations.reduce((max, t) => Math.max(max, ctx.measureText(t).width), 0)
    const measure = () => reserve(widest > view.clientWidth - 2 * size)
    const observer = new ResizeObserver(measure)
    observer.observe(view)
    measure()
    return () => observer.disconnect()
  }, [translations, p.deskSize, typeface, secondary, p.translation])
  useLayoutEffect(() => {
    const last = previous.current
    if (
      !p.reduce &&
      line &&
      last.line &&
      last.next?.time === line.time &&
      last.session === session &&
      time >= last.time &&
      time - last.time <= 0.32
    ) {
      fade(last)
      const handle = window.setTimeout(() => fade(undefined), 195)
      return () => clearTimeout(handle)
    }
    fade(undefined)
  }, [session, line?.time, mode, p.reduce])
  useLayoutEffect(() => {
    previous.current = frame
  })

  // 各声部、注音和标题的对齐可不同，背景与原生裁剪共用合并边界。
  useLayoutEffect(() => {
    const view = surface.current!
    const lines = view.querySelector<HTMLElement>(':scope > .desk-lines')!
    const selector = '.desk-text,.desk-title,.desk-dots,.idle-artist'
    const measure = () => {
      const box = view.getBoundingClientRect()
      // 布局后译文可能拆为两行。
      const bounds = Array.from(lines.querySelectorAll(selector), (el) =>
        el.getBoundingClientRect()
      ).filter((r) => r.width > 0)
      if (!box.width || !bounds.length) return
      const left = Math.min(...bounds.map((r) => r.left)) - box.left
      const right = Math.max(...bounds.map((r) => r.right)) - box.left
      const size = parseFloat(getComputedStyle(view).fontSize)
      const width = Math.min(
        box.width,
        Math.max(150, Math.ceil(right - left + Math.max(36, size * 1.1) + 6))
      )
      const x = Math.max(0, Math.min(box.width - width, (left + right - width) / 2))
      view.style.setProperty('--ink-x', x + 'px')
      view.style.setProperty('--ink-width', width + 'px')
      if (session !== -1) {
        api.desk({
          type: 'ink',
          x: Math.max(0, Math.floor(box.left + x) - 12),
          width: Math.ceil(width) + 24
        })
      }
    }
    const observer = new ResizeObserver(measure)
    for (const text of lines.querySelectorAll(selector)) observer.observe(text)
    observer.observe(lines)
    measure()
    return () => observer.disconnect()
  }, [
    session,
    line?.text,
    line?.side,
    line?.time,
    line?.sub,
    line?.roman,
    frame.next?.text,
    frame.partner,
    frame.title,
    frame.artist,
    !!frame.countdown,
    p.deskSize,
    p.deskAlign,
    mode,
    p.deskTitle,
    p.translation,
    two
  ])
  const primary = annotated ? deskRubyRow : 1.5
  const extra = mode === 'single' ? 0 : mode === 'next' ? (annotated ? deskRubyRow * 0.6 : 0.84) : 0.72
  return (
    <div
      ref={surface}
      className={[
        'desk-view',
        p.deskBackground,
        mode,
        annotated && 'annotated',
        two && 'reserve-two',
        outgoing && 'blending',
        frame.playing && 'playing'
      ]
        .filter(Boolean)
        .join(' ')}
      data-align={p.deskAlign}
      style={
        {
          ...(p.desktopIndependent && {
            '--desk-ink':
              p.deskBackground === 'contrast'
                ? 'oklch(from ' + p.desktopText + ' max(.85, l) c h)'
                : p.desktopText,
            '--desk-accent':
              p.deskBackground === 'contrast'
                ? 'oklch(from ' + p.desktopAccent + ' max(.76, l) c h)'
                : p.desktopAccent
          }),
          '--desk-backing': (p.deskShade || 65) + '%',
          '--desk-opacity': p.opacity / 100,
          '--desk-size': p.deskSize + 'px',
          '--desk-row': primary,
          '--desk-rows': primary + extra,
          '--desk-sub-size': mode === 'next' ? '.6em' : '.53em',
          textAlign: p.deskAlign
        } as CSSProperties
      }
    >
      <Lines frame={frame} p={prefs} live={session !== -1 && !p.lock} />
      {outgoing && (
        <div className="desk-outgoing" aria-hidden="true">
          <Lines frame={outgoing} p={prefs} />
        </div>
      )}
    </div>
  )
}

// 来自轻音 messages_zh_CN 和 messages_en 的原始双语示例。
const zh = '越过山丘，沿着闪烁的河岸，看星光慢慢落在远方的窗前'
const english = 'Follow the river past the hills until the stars light up the windows'
const samples: Line[][] = [
  [
    { time: 0, text: zh, sub: english, words: [] },
    { time: 9, text: '天亮时，我们再出发', words: [] }
  ],
  [
    { time: 0, text: english, sub: zh, words: [] },
    { time: 9, text: 'At first light we set out again', words: [] }
  ]
]
export function DesktopLyricPreview({ p, en, image }: { p: Prefs; en: boolean; image?: string }) {
  const [scene, choose] = useState(2)
  const lead = p.deskCountdown ? p.deskCountdownSeconds : 0
  const [seconds, update] = useState(lead ? 0 : 3.3)
  const [paused, pause] = useState(false)
  const position = useRef(seconds)
  useLayoutEffect(() => {
    position.current = lead ? 0 : 3.3
    update(position.current)
  }, [lead])
  const target = useRef<HTMLDivElement>(null)
  const [line, next] = samples[Number(en)]
  const sampleLine = useMemo(
    () =>
      en
        ? line
        : {
            ...line,
            text: p.traditionalLyric ? '越過山丘，沿著閃爍的河岸，看星光慢慢落在遠方的窗前' : line.text,
            roman: p.romaji
              ? 'yuè guò shān qiū, yán zhe shǎn shuò de hé àn, kàn xīng guāng màn màn luò zài yuǎn fāng de chuāng qián'
              : undefined
          },
    [en, line, p.traditionalLyric, p.romaji]
  )
  const preview = useMemo(
    () => [sampleLine, p.traditionalLyric && !en ? { ...next, text: '天亮時，我們再出發' } : next],
    [sampleLine, next, en, p.traditionalLyric]
  )
  useEffect(() => {
    if (p.reduce || paused) return
    let timer = 0,
      visible = false,
      elapsed = position.current,
      start = 0
    const run = () => {
      if (visible && !document.hidden && !timer) {
        start = performance.now()
        timer = window.setInterval(() => {
          position.current = (elapsed + (performance.now() - start) / 1000) % (10 + lead)
          update(position.current)
        }, 33)
      } else if ((!visible || document.hidden) && timer) {
        elapsed = (elapsed + (performance.now() - start) / 1000) % (10 + lead)
        clearInterval(timer)
        timer = 0
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      run()
    })
    observer.observe(target.current!)
    document.addEventListener('visibilitychange', run)
    return () => {
      observer.disconnect()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', run)
    }
  }, [p.reduce, paused, lead])
  const time = p.reduce ? 4.5 : seconds - lead
  const countdown = lead ? introCountdown(preview, time, lead) : undefined
  return (
    <div className="desk-preview">
      <div className="row">
        <strong>{en ? 'Desktop lyrics' : '桌面歌词'}</strong>
        {!p.reduce && (
          <button
            className="btn preview-toggle"
            type="button"
            data-tip={paused ? (en ? 'Play preview' : '播放预览') : en ? 'Pause preview' : '暂停预览'}
            aria-label={paused ? (en ? 'Play preview' : '播放预览') : en ? 'Pause preview' : '暂停预览'}
            onClick={() => pause(!paused)}
          >
            <PlaybackToggleIcon playing={!paused} />
          </button>
        )}
        <div className="grow" />
        <Segments
          label={en ? 'Preview background' : '预览背景'}
          items={en ? ['Light', 'Dark', 'Image'] : ['浅色', '深色', '图片']}
          value={scene}
          change={choose}
        />
      </div>
      <div className={'desk-sample sample-' + scene} ref={target}>
        {scene === 2 && image && <img alt="" src={'light://theme/' + image} />}
        <DesktopLyricView
          p={p}
          line={countdown ? undefined : sampleLine}
          countdown={countdown}
          all={preview}
          bilingual={!!(sampleLine.roman || (p.translation && sampleLine.sub))}
          next={preview[1]}
          time={time}
          playing={!p.reduce && !paused}
          title={en ? 'LightMusic · Preview' : 'LightMusic · 预览'}
          end={9}
          session={-1}
        />
      </div>
    </div>
  )
}
