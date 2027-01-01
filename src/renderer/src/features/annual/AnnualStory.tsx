import { type Data, Chapter, label } from './StoryChapter'
import { type PrintStyle, drawPoster, encodePoster } from './annualArt'
import { useRef, useState, useLayoutEffect } from 'react'
import { api } from '../../audio/audio'
import type { Send } from '../../lib/appContract'
import { Check, AudioLines, ArrowLeft, ArrowRight } from 'lucide-react'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { storyPosition, rewindStory, enterArtwork } from './annualMotion'
import { openModal, closeModal } from '../../ui/modalMotion'
import { periodTitle } from './reportLabels'
import './story.css'
export { Calendar } from './StoryChapter'

type StoryProps = Data & { reduce: boolean; studio: boolean; close: () => void; autoAdvance: boolean; send: Send }
const chapterMs = 9000
const last = 5

type Print = { style: PrintStyle; hide: boolean }
function Studio({
  report: r,
  en,
  options,
  update
}: Data & { options: Print; update: (print: Print) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { style, hide } = options
  const [saving, busy] = useState(false)
  const [message, note] = useState('')
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const styles: [PrintStyle, string][] = [
    ['vinyl', t('海岸黑胶', 'Vinyl')],
    ['orbit', t('落日星环', 'Orbit')],
    ['aurora', t('极光之夜', 'Aurora')],
    ['sea', t('暮色海岸', 'Dusk')],
    ['paper', t('日光纸笺', 'Sunlight')]
  ]
  useLayoutEffect(() => {
    drawPoster(ref.current!, r, en, style, hide)
    note('')
  }, [r, en, style, hide])
  async function save() {
    if (!ref.current || saving) return
    busy(true)
    note('')
    try {
      const ok = await api.saveListeningPoster(r.range, await encodePoster(ref.current))
      if (ok) note(t('海报已保存', 'Poster saved'))
    } catch {
      note(t('无法写入，请更换保存位置', 'Could not save. Choose another folder.'))
    } finally {
      busy(false)
    }
  }
  return (
    <>
      <div className="story-copy story-editor">
        <div className="story-kicker">1200 × 1600　/　PNG</div>
        <h2>{t('留住这一刻', 'Keep this moment')}</h2>
        <p>
          {style === 'orbit'
            ? t(
                '星环上的光点随收听时长变化，最亮的白点标出高峰。',
                'Each dot reflects listening time. White marks the peak.'
              )
            : style === 'aurora'
              ? t('极光的起伏，来自这段时间的收听曲线。', 'Your listening time shapes the northern lights.')
              : style === 'vinyl'
                ? t('唱片中央印着年份，下方的柱形图记录收听时长。', 'The label shows the year. The bars below show listening time.')
                : t('听歌时长，勾勒出山峦的轮廓。', 'Your listening time shapes the mountain ridge.')}
        </p>
        <div className="story-styles" role="group" aria-label={t('海报样式', 'Poster style')}>
          {styles.map(([key, name]) => (
            <button
              key={key}
              data-print={key}
              aria-pressed={key === style}
              disabled={saving}
              onClick={() => update({ ...options, style: key })}
            >
              <i>{key === style && <Check />}</i>
              {name}
            </button>
          ))}
        </div>
        <label>
          <input
            type="checkbox"
            checked={hide}
            disabled={saving}
            onChange={(e) => update({ ...options, hide: e.target.checked })}
          />
          {t('隐藏曲名和歌手', 'Hide track and artist')}
        </label>
        <button className="story-save" aria-disabled={saving} aria-busy={saving} onClick={save}>
          {saving ? <BusyIcon inline={false} /> : <Icon name="reportPoster" />}
          {saving ? t('正在生成…', 'Saving…') : t('保存海报', 'Save poster')}
        </button>
        <div className="annual-notice" role="status">
          {message}
        </div>
      </div>
      <div className="story-graphic story-print">
        <canvas key={style} ref={ref} data-modal-frame aria-label={t('导出预览', 'Poster preview')} />
      </div>
    </>
  )
}

export function AnnualStory({ report, en, studio, reduce, close, autoAdvance, send }: StoryProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const [options, update] = useState<Print>({ style: 'vinyl', hide: false })
  const [page, setPage] = useState(studio ? last : 0)
  const [destination, request] = useState({ index: page, replay: false })
  const viewport = useRef<HTMLDivElement>(null)
  const resume = useRef<ReturnType<typeof storyPosition>>(undefined)
  const [back, setBack] = useState<boolean>()
  // 偏好只决定下一次打开的起始状态，编辑海报、临时暂停和从头回看都留在当前阅读会话中。
  const [startAutomatically] = useState(autoAdvance)
  const [paused, pause] = useState(studio || !startAutomatically)
  const [hidden, hide] = useState(document.hidden)
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const titles = en
    ? ['Intro', report.daily.length === 1 ? 'Day' : 'Calendar', 'Rhythm', 'Patterns', 'Tracks', 'Poster']
    : ['序章', report.daily.length === 1 ? '节奏' : '日历', '时段', '足迹', '单曲', '海报']
  const still = reduce
  const turning = destination.index !== page
  const running = !paused && !hidden && !still && !turning && page < last
  function select(target: number, replay = false) {
    request({ index: target, replay })
  }
  const next = () => request(({ index }) => ({ index: Math.min(last, index + 1), replay: false }))
  const prev = () => request(({ index }) => ({ index: Math.max(0, index - 1), replay: false }))
  useLayoutEffect(() => {
    const el = ref.current!
    const opener = document.activeElement
    resume.current = storyPosition(el)
    openModal(el)
    function visibility() {
      hide(document.hidden)
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      closeModal(el, rewindStory)
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true })
    }
  }, [])
  useLayoutEffect(() => {
    if (page === 0 && back === undefined)
      enterArtwork(viewport.current?.querySelector('.story-orbit') ?? null, resume.current)
    resume.current = undefined
  }, [page, back])
  // 退场期间只更新目的章节。反向回到原章时浏览器从当前帧折返，不重挂图表或重置进度。
  useLayoutEffect(() => {
    if (!turning) return
    const pane = viewport.current!
    const leaving = still ? [] : [...pane.children].flatMap(el =>
      el.getAnimations().filter(a => a instanceof CSSTransition && a.transitionProperty === 'opacity')
    )
    let cancelled = false
    function commit() {
      if (cancelled) return
      setBack(destination.replay ? undefined : destination.index < page)
      setPage(destination.index)
    }
    if (leaving.length) void Promise.allSettled(leaving.map(a => a.finished)).then(commit)
    else commit()
    return () => { cancelled = true }
  }, [page, destination, turning, still])
  useLayoutEffect(() => {
    const modal = ref.current!
    if (!modal.contains(document.activeElement)) {
      modal.querySelector<HTMLButtonElement>('[aria-current="step"]')?.focus({ preventScroll: true })
    }
  }, [page, still, turning])
  return (
    <dialog
      ref={ref}
      className="year-story"
      aria-label={t('沉浸回顾', 'Listening story')}
      data-page={page}
      data-back={back}
      data-paused={!running}
      data-still={still}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') {
          e.preventDefault()
          close()
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault()
          next()
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault()
          prev()
        }
        if (e.key === ' ' && !(e.target as HTMLElement).closest('button,input') && !still) {
          e.preventDefault()
          pause(!paused)
        }
      }}
    >
      <div className="story-wash" aria-hidden="true" />
      <div className="story-halo" aria-hidden="true" />
      <svg className="story-current" viewBox="0 0 1200 400" preserveAspectRatio="none" aria-hidden="true">
        {Array.from({ length: 22 }, (_, i) => (
          <path
            key={i}
            d={
              'M-50 ' +
              (140 + i * 6) +
              ' C270 ' +
              (60 - i * 6) +
              ' 360 ' +
              (440 + i * 5) +
              ' 640 ' +
              (225 + i * 2) +
              ' S950 ' +
              (40 + i * 13) +
              ' 1250 ' +
              (190 - i * 6)
            }
          />
        ))}
      </svg>
      <div className="story-top">
        <b>
          <AudioLines /> LIGHTMUSIC <i /> {periodTitle(report, en)}
        </b>
        <span>{t('听歌报告', 'Listening report')}</span>
        <button type="button" className="story-advance" role="switch" aria-checked={autoAdvance}
          data-tip={still
            ? t('下次打开生效。减少动效时仍需手动翻页。', 'Applies next time. Reduced motion keeps page turns manual.')
            : t('下次打开生效。本次仍可暂停或继续。', 'Applies next time. Pause or resume the current story separately.')}
          onClick={() => send({ type: 'settings', patch: { annualAutoAdvance: !autoAdvance } })}>
          <i aria-hidden="true" />
          {t('下次自动翻页', 'Auto-advance next time')}
        </button>
        <button className="story-close" aria-label={t('关闭回顾', 'Close story')} onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      <div
        ref={viewport}
        key={page}
        className="story-viewport"
        data-leaving={turning ? (destination.index < page ? 'back' : 'next') : undefined}
        aria-hidden={turning || undefined}
        inert={turning}
        data-modal-scroll
        data-modal-frame="group"
        tabIndex={-1}
        aria-live="polite"
        aria-atomic="true"
      >
        {page === last ? (
          <Studio report={report} en={en} options={options} update={update} />
        ) : (
          <Chapter index={page} report={report} en={en} />
        )}
      </div>
      <div className="story-nav">
        <div className="story-controls">
          {!still && page !== last && (
            <button
              aria-label={paused ? t('继续回顾', 'Resume story') : t('暂停回顾', 'Pause story')}
              onClick={() => pause(!paused)}
            >
              {paused ? <Icon name="resumeSlides" /> : <Icon name="pauseSlides" />}
            </button>
          )}
          {page === last && (
            <button
              aria-label={t('重新回顾', 'Replay story')}
              onClick={() => {
                select(0, true)
                pause(!startAutomatically)
              }}
            >
              <Icon name="replayStory" />
            </button>
          )}
          <span>
            {label(page)}　/　{label(last)}
          </span>
        </div>
        <div className="story-steps">
          {titles.map((name, i) => (
            <button
              key={name}
              aria-current={i === page ? 'step' : undefined}
              onClick={() => select(i)}
              className={page > i ? 'past' : ''}
            >
              <span>
                <i
                  key={page}
                  style={{ animationDuration: chapterMs + 'ms' }}
                  onAnimationEnd={(e) => {
                    if (e.animationName === 'story-progress' && i === page && running) next()
                  }}
                />
              </span>
              {name}
            </button>
          ))}
        </div>
        <div className="story-controls">
          <button aria-label={t('上一章', 'Previous chapter')} disabled={destination.index === 0} onClick={prev}>
            <ArrowLeft />
          </button>
          <button
            aria-label={page === last ? t('返回报告', 'Back to report') : t('下一章', 'Next chapter')}
            onClick={page === last ? close : next}
          >
            {page === last ? <Check /> : <ArrowRight />}
          </button>
        </div>
      </div>
    </dialog>
  )
}
