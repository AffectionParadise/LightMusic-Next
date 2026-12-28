import { useMemo, type ComponentProps } from 'react'
import type { foliaContent } from '../../../../shared/folia'
import { Btn } from '../../ui/Btn'
import type { Shared } from '../../lib/appContract'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { useDialogFocus } from '../../ui/Popups'
import { iconHint } from '../../ui/Tooltip'
import { Lyrics } from './lyrics'
import { lyricGaps } from '../../../../core/lyricSync'
import { FoliaSync } from './FoliaSync'
import './foliaReading.css'

export function FoliaStatus({ s, en, content, open, send }: Shared & {
  content: Exclude<ReturnType<typeof foliaContent>, 'timed'>
}) {
  const read = content !== 'empty'
  if (!read && s.loadingLyrics)
    return (
      <span className="folia-status" role="status" aria-label={en ? 'Loading lyrics' : '正在加载歌词'}>
        <BusyIcon inline={false} />
        <span>{en ? 'Loading lyrics…' : '正在加载歌词…'}</span>
      </span>
    )
  const mixed = content === 'mixed'
  const action = mixed ? (en ? 'Find untimed lines' : '定位未同步歌词')
    : read ? (en ? 'Read lyrics' : '阅读歌词') : (en ? 'Open lyrics file' : '打开歌词文件')
  const detail = read
    ? content === 'mixed' ? (en ? 'Includes untimed lines' : '部分歌词未同步') : (en ? 'Unsynced lyrics' : '歌词未同步')
    : en ? 'No lyrics available' : '暂无歌词'
  return (
    <button className="pill folia-status" {...iconHint(action)} aria-description={detail} data-tip={detail + ' · ' + action}
      aria-haspopup="dialog" onClick={() => read ? open('foliaReading') : send({ type: 'openLyrics' })}>
      <Icon name={mixed ? 'lyricTiming' : read ? 'lyricsView' : 'lyricOpen'} size={16} />
      <span>{detail}</span>
      <b>{mixed ? (en ? 'Review' : '定位') : read ? (en ? 'Read' : '阅读') : (en ? 'Open file' : '打开文件')}</b>
    </button>
  )
}

export function FoliaReading(props: ComponentProps<typeof Lyrics>) {
  const { en, open, send, s } = props
  const dialog = useDialogFocus<HTMLElement>('foliaReading', '.folia-status, .folia-launch')
  const review = useMemo(() => lyricGaps(s.lines), [s.lines])
  const mixed = !!review.timed && !!review.gaps.length
  const title = mixed ? (en ? 'Review lyric timing' : '部分歌词未同步') : (en ? 'Read lyrics' : '阅读歌词')
  const close = () => open('')
  return (
    <div className="backdrop folia-reading" onMouseDown={(e) => {
      if (e.target === e.currentTarget) close()
    }}>
      <section className={mixed ? 'dialog folia-sync' : 'dialog'} role="dialog" ref={dialog}
        aria-modal="true" aria-label={title} tabIndex={-1}>
        {mixed ? (
          <FoliaSync key={s.session + '-' + s.lyricDocument} {...props} review={review} title={title} close={close} />
        ) : (
          <>
            <div className="row">
              <h2>{title}</h2>
              <div className="grow" />
              <Btn title={en ? 'Open lyrics file' : '打开歌词文件'} click={() => send({ type: 'openLyrics' })}>
                <Icon name="lyricOpen" />
              </Btn>
              <Btn title={en ? 'Close' : '关闭'} click={close}><Icon name="close" /></Btn>
            </div>
            <Lyrics {...props} />
          </>
        )}
      </section>
    </div>
  )
}
