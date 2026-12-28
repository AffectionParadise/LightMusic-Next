import { BusyIcon } from '../../ui/BusyIcon'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { guideMedia } from '../../../../core/quickStart'
import { Icon } from '../../ui/Controls'
import { type Props, translate, Shortcuts } from './GuideSteps'

// 提示位于实际播放栏上方，调整大小时箭头追随真实按钮，紧凑布局隐藏相邻控件也不受影响。
export function PlayerHint({
  guide,
  en,
  s,
  lyrics,
  inline
}: Props & { lyrics: () => void; inline: boolean }) {
  const { soundHelp: help, setSoundHelp: setHelp } = guide
  const [fallback, setFallback] = useState(inline)
  const ref = useRef<HTMLElement>(null)
  const cn = translate(en)
  const track = guide.current
  const done = guide.task.phase === 'done'
  const media = useMemo(() => guideMedia(track, s), [track, s.lines, s.lyricGraphic, s.loadingLyrics])
  const words = media === 'graphic' || media === 'lyrics'
  const point = !done && !help && !!track && (words || !!s.loadingLyrics || !!track.video)
  // 行内卡片与浮动卡片父级不同。仅在本次提交存在替代卡片时转移焦点，关闭后不转移。
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return
    return () => {
      const focused = document.activeElement
      const keysOpen = box.querySelector('details')?.open
      const controls = 'button, summary'
      const index = Array.from(box.querySelectorAll(controls)).findIndex((el) => el === focused)
      if (index < 0 && !keysOpen) return
      queueMicrotask(() => {
        const next = document.querySelector<HTMLElement>('.qs-player')
        if (!next || !!next.closest('.content') === inline) return
        const keys = next.querySelector('details')
        if (keys && keysOpen) keys.open = true
        if (index < 0 || document.activeElement !== document.body) return
        const target =
          next.querySelectorAll<HTMLElement>(controls)[index] ??
          document.querySelector<HTMLElement>('footer .open-cover')
        target?.focus({ preventScroll: true })
      })
    }
  }, [inline])
  useLayoutEffect(() => {
    const box = ref.current
    const bar = document.querySelector<HTMLElement>('footer.playback-bar')
    const control = bar?.querySelector<HTMLElement>(help ? '.volume' : '.open-cover')
    if (!bar || !box) return
    if (inline) {
      // 仅滚动卡片，避免矮视口下滚动祖先将当前曲目挤到播放栏下。
      const observer = new ResizeObserver(() => {
        const focused = document.activeElement
        if (!focused || !box.contains(focused)) return
        const edge = box.getBoundingClientRect()
        const button = focused.getBoundingClientRect()
        if (button.bottom > edge.bottom - 4) box.scrollTop += Math.ceil(button.bottom - edge.bottom + 4)
        else if (button.top < edge.top + 4) box.scrollTop -= Math.ceil(edge.top + 4 - button.top)
      })
      observer.observe(box)
      return () => observer.disconnect()
    }
    if (!control) {
      setFallback(true)
      box.style.left = '12px'
      box.style.bottom = innerHeight - bar.getBoundingClientRect().top + 10 + 'px'
      return
    }
    // 紧凑栏隐藏滑块后静音按钮仍可操作。
    const described = control.querySelector('button') ?? control
    const old = described.getAttribute('aria-describedby')
    let frame = 0
    function update() {
      box!.closest('main')?.style.setProperty('--qs-space', box!.offsetHeight + 12 + 'px')
      const anchor = control!.getBoundingClientRect()
      const edge = bar!.getBoundingClientRect()
      const valid = anchor.width > 0 && anchor.height > 0 && anchor.left >= 0 && anchor.right <= innerWidth
      const center = anchor.x + anchor.width / 2
      const left = Math.max(12, Math.min(innerWidth - box!.offsetWidth - 12, center - 36))
      box!.style.left = valid ? left + 'px' : '12px'
      box!.style.bottom = Math.max(12, innerHeight - edge.top + 10) + 'px'
      box!.style.setProperty(
        '--pointer',
        Math.max(15, Math.min(box!.offsetWidth - 15, center - left)) + 'px'
      )
      control!.classList.toggle('qs-target', valid && (point || help))
      box!.toggleAttribute('data-point', valid && (point || help))
      setFallback(!valid)
    }
    const layout = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    }
    if (point || help || done)
      described.setAttribute('aria-describedby', [old, 'qs-instructions'].filter(Boolean).join(' '))
    update()
    const observer = new ResizeObserver(layout)
    for (const node of [control, bar, box]) observer.observe(node)
    window.addEventListener('resize', layout)
    bar.addEventListener('transitionend', layout)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', layout)
      bar.removeEventListener('transitionend', layout)
      cancelAnimationFrame(frame)
      bar.closest('main')?.style.removeProperty('--qs-space')
      control.classList.remove('qs-target')
      if (old) described.setAttribute('aria-describedby', old)
      else described.removeAttribute('aria-describedby')
    }
  }, [point, help, done, inline])
  if (!track) return null
  const title = track.title || cn('未命名曲目', 'Untitled track')
  const caption = help
    ? cn('检查音量和输出设备', 'Check volume and output')
    : done
      ? guide.liked
        ? cn('已加入我的收藏', 'Saved to Favorites')
        : cn('下次也可以点封面打开播放页', 'Open the cover to return here')
      : !s.playing
        ? cn('已暂停', 'Paused')
        : s.prefs.mute
          ? cn('播放中，当前已静音', 'Playing · Muted')
          : cn('正在播放', 'Now playing')
  const message = help
    ? cn('先看底栏是否静音，再检查音量和输出设备。', 'Check mute and volume, then the output device.')
    : done
      ? cn('试着自己播放另一首歌。', 'Try playing another track on your own.')
      : media === 'video'
        ? fallback
          ? cn('打开视频播放页。', 'Open the video player.')
          : cn('点击封面返回视频播放页。', 'Select the cover to watch the video.')
        : media === 'loading'
          ? cn('正在查找歌词，音乐会继续播放。', 'Looking for lyrics. Playback continues.')
          : media === 'instrumental'
            ? cn('纯音乐，可直接收藏。', 'Instrumental track. You can save it to Favorites.')
            : media === 'graphic' && !fallback
              ? cn(
                  '点击底栏封面查看图形歌词，按 Esc 返回。',
                  'Select the cover for graphic lyrics. Press Esc to return.'
                )
              : !words
                ? cn(
                    track.source
                      ? '暂未找到歌词，可以先收藏。'
                      : '暂未找到歌词。可将同名 .lrc 文件放在歌曲旁，再重新播放。',
                    track.source
                      ? 'No lyrics found. You can still save this song.'
                      : 'No lyrics found. Add a matching .lrc beside the track, then replay it.'
                  )
                : fallback
                  ? cn(
                      '打开播放页查看歌词，按 Esc 返回。',
                      'Open Now playing for lyrics. Press Esc to return.'
                    )
                  : cn(
                      '点击底栏封面看歌词，按 Esc 返回。',
                      'Select the cover in the bottom bar for lyrics. Press Esc to return.'
                    )
  return (
    <section ref={ref} className="qs-player" aria-label={cn('歌词与收藏', 'Lyrics & favorites')}>
      <div className="qs-caption">
        <strong data-tip={title} aria-hidden="true">
          3/3　{caption} · {title}
        </strong>
        <button onClick={guide.close}><Icon name="apply" size={15} />{cn('完成', 'Done')}</button>
      </div>
      <p
        id="qs-instructions"
        role="status"
        aria-atomic="true"
        aria-label={
          done
            ? caption +
              cn(
                '。试着自己播放另一首歌。按 Esc 收起指南。',
                '. Try another track. Press Esc to dismiss the guide.'
              )
            : point && words && !track.video
              ? caption +
                cn(
                  '《' + title + '》。按回车键看歌词，按 Esc 返回。第 3 步，共 3 步。',
                  ' ' + title + '. Press Enter for lyrics and Esc to return. Step 3 of 3.'
                )
              : undefined
        }
      >
        <span className="qs-announcement">
          {cn('第 3 步，共 3 步。', 'Step 3 of 3. ')}
          {caption} · {title}{' '}
        </span>
        {!help && !done && media === 'loading' && <BusyIcon />}{message}
      </p>
      <div className="qs-actions">
        {help ? (
          <>
            <button onClick={() => guide.settings('output')}><Icon name="outputSettings" size={15} />{cn('输出设备', 'Devices')}</button>
            <button onClick={() => setHelp(false)}><Icon name="back" size={15} />{cn('返回提示', 'Back')}</button>
          </>
        ) : (
          <>
            {guide.liked || guide.saveError ? (
              <button onClick={guide.favorites}><Icon name="likedLibrary" size={15} />{cn('在我的收藏中查看', 'View in Favorites')}</button>
            ) : (
              <button disabled={guide.saving} onClick={guide.favorite}>
                <Icon name="favorite" size={15} />
                {cn('收藏这首歌', 'Add to favorites')}
              </button>
            )}
            {!done && <button onClick={() => setHelp(true)}><Icon name="guideSound" size={15} />{cn('听不到声音？', 'No sound?')}</button>}
            {(!point || fallback) && !done && (
              <button data-open-player aria-describedby="qs-instructions" onClick={lyrics}>
                <Icon name="expandCover" size={15} />
                {cn('打开播放页', 'Now playing')}
              </button>
            )}
          </>
        )}
      </div>
      {guide.saveError && <p role="alert">{cn('暂时没能确认收藏结果。', 'Could not confirm the save.')}</p>}
      {done && <Shortcuts s={s} en={en} guide={guide} />}
    </section>
  )
}
