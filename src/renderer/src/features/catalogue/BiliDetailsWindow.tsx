import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LoaderCircle, RefreshCw } from 'lucide-react'
import { api } from '../../audio/audio'
import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { canComment } from '../../../../shared/comments'
import { tileCover } from '../../../../shared/picture'
import { canRequestDownload } from '../../../../shared/download'
import { VideoDetailsDialog } from './VideoDetailsDialog'
import { isBiliDetailTerm } from '../../../../shared/bili'
import { Layer, useLayerClosing } from '../../ui/Popups'
import { BiliPanel } from './BiliPanel'
import { Comments, type OpenAuthor, type CommentOptions } from '../comments/Comments'
import fallback from '../../../../../resources/icon/brand/cover.svg'

type Details = Awaited<ReturnType<typeof api.discover>>

type BiliDetailsProps = {
  term: string
  en: boolean
  commentOptions: CommentOptions
  initialTitle?: string
  close: () => void
  onAuthor: OpenAuthor
  openDetails: (term: string, title?: string) => void
}

type BiliDetailsRequest = { term: string; title: string }

// 启动期间也可能收到详情请求，订阅应早于主页面完成挂载。
export function useBiliDetails(main: boolean) {
  const [biliDetails, setBiliDetails] = useState<BiliDetailsRequest>()
  useEffect(() => {
    if (!main) return
    return api.onBiliDetails((detail) => {
      if (detail === null) setBiliDetails(undefined)
      else if (isBiliDetailTerm(detail?.term) && typeof detail.title === 'string' && detail.title.length <= 240)
        setBiliDetails(detail)
    })
  }, [main])
  return biliDetails
}

export function BiliDetailsLayer({ request: biliDetails, en, commentOptions, onAuthor }:
  Pick<BiliDetailsProps, 'en' | 'commentOptions' | 'onAuthor'> & { request?: BiliDetailsRequest }) {
  return (
    <Layer portal cssTransition>
      {biliDetails && (
        <BiliDetailsDialog
          key={biliDetails.term}
          en={en}
          commentOptions={commentOptions}
          term={biliDetails.term}
          initialTitle={biliDetails.title}
          onAuthor={onAuthor}
          close={() => void api.closeBiliDetails()}
          openDetails={(term, title) => void api.openBiliDetails(term, title?.slice(0, 240))}
        />
      )}
    </Layer>
  )
}

export function BiliDetailsDialog({
  term,
  en,
  commentOptions,
  initialTitle = '',
  close,
  openDetails,
  onAuthor
}: BiliDetailsProps) {
  const closing = useLayerClosing()
  const generation = useRef(0)
  useLayoutEffect(() => {
    return () => {
      generation.current++
    }
  }, [term, closing])
  const audio = /^[0-9]/.test(term)
  const [data, setData] = useState<Details>()
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [comments, setComments] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  // 录音不可用时 AU 响应可能仅有关联视频。
  const track = data?.songs.find((song) => !audio || (!song.video && song.resourceId === term))
  const linked = audio && data?.songs.find((song) => song.video && song.resourceId)
  const linkedVideo = linked && (
    <button
      type="button"
      className="pill"
      disabled={!!busy}
      onClick={() => openDetails(linked.resourceId!, linked.title)}
    >
      <Icon name="relatedVideos" />
      {en ? 'Related video' : '关联视频'}
    </button>
  )
  const title = track?.title || initialTitle || (en ? 'Bilibili' : '哔哩哔哩')
  const artist = track?.artist || (en ? 'Bilibili' : '哔哩哔哩')

  useEffect(() => {
    if (closing) return
    let alive = true
    setFailed(false)
    setData(undefined)
    setMessage('')
    setComments(false)
    setBusy('')
    void api
      .discover('biliInfoId', term, 1, 'BI', retry > 0)
      .then((value) => {
        if (alive) setData(value)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [term, retry, closing])

  async function runVideoCommand(id: string, type: 'play' | 'insert' | 'append' | 'download') {
    if (busy || closing) return
    const current = generation.current
    setBusy(type)
    setMessage('')
    try {
      const details = id === track?.id ? data : await api.discover('biliInfoId', id, 1, 'BI')
      if (current !== generation.current) return
      const playable = details?.songs?.[0]
      if (!playable || (type === 'download' && !canRequestDownload(playable))) {
        setMessage(en ? 'This item is unavailable' : '这个条目暂时无法操作')
        return
      }
      const result = await api.send(
        type === 'download' ? { type: 'queueDownloads', ids: [playable.id] } : { type, ids: [playable.id] }
      )
      if (current !== generation.current) return
      if (type === 'play' && !result) {
        close()
        return
      }
      setMessage(
        result ||
          (type === 'download'
            ? en
              ? 'Download queued'
              : '已加入下载队列'
            : en
              ? 'Added to queue'
              : '已加入播放队列')
      )
    } catch {
      if (current === generation.current)
        setMessage(en ? 'The action could not be completed' : '操作未完成')
    } finally {
      if (current === generation.current) setBusy('')
    }
  }

  const command = (type: 'play' | 'insert' | 'append' | 'download') =>
    track && void runVideoCommand(track.id, type)

  const cover = tileCover(track?.cover) || fallback
  const count = track?.videoPlays ?? track?.plays ?? data?.bili?.plays
  const commentsAllowed = !!track && canComment(track)
  const downloadAllowed = !!track && canRequestDownload(track)
  const reload = () => setRetry((value) => value + 1)

  return (
    <VideoDetailsDialog
      source="BI"
      scrollRef={scroll}
      audio={audio}
      title={title}
      en={en}
      busy={!!busy || (!failed && !data)}
      close={close}
      message={message}
      video={
        track && {
          cover,
          artist,
          plays: count,
          replies: data?.bili?.replies,
          duration: track.duration,
          published: track.videoPublished,
          play: () => command('play'),
          next: () => command('insert'),
          append: () => command('append'),
          comments: commentsAllowed ? () => setComments((value) => !value) : undefined,
          commentsOpen: comments,
          download: downloadAllowed ? () => command('download') : undefined,
          tools: (
            <>
              {linkedVideo}
              <button type="button" className="pill" disabled={!!busy} onClick={reload}>
                <RefreshCw size={17} />
                {en ? 'Reload details' : '重新读取'}
              </button>
            </>
          )
        }
      }
    >
      {failed ? (
        <section className="bili-window-state" role="alert">
          <strong>{en ? 'Unable to load details' : '暂时无法读取详情'}</strong>
          <p>
            {en
              ? 'The public metadata request may have expired or been limited.'
              : '公开资料请求可能已过期或受到限制。'}
          </p>
          <button type="button" className="pill primary" onClick={reload}>
            <RefreshCw size={16} />
            {en ? 'Try again' : '重新加载'}
          </button>
        </section>
      ) : !data ? (
        <section className="bili-window-state" role="status">
          <LoaderCircle className="bili-window-spinner" size={28} />
          <strong>{en ? 'Loading details' : '正在读取详情'}</strong>
          <p>{term}</p>
        </section>
      ) : !track ? (
        <section className="bili-window-state" role="alert">
          <strong>{en ? 'No playable item was found' : '没有找到可用的内容'}</strong>
          <p>
            {en
              ? 'The public page did not return a playable item for this ID.'
              : '公开页面没有返回这个编号对应的可播放项目。'}
          </p>
          <button type="button" className="pill primary" onClick={reload}>
            <RefreshCw size={16} />
            {en ? 'Reload details' : '重新读取'}
          </button>
          {linkedVideo}
        </section>
      ) : (
        <>
          <Reveal>
            {comments && (
              <section className="bili-window-comments">
                <div className="bili-window-section-heading">
                  <h2>{en ? 'Comments' : '评论'}</h2>
                  <button
                    type="button"
                    className="bili-window-close-section"
                    onClick={() => setComments(false)}
                  >
                    {en ? 'Hide' : '收起'}
                  </button>
                </div>
                <Comments
                  track={track}
                  en={en}
                  commentOptions={commentOptions}
                  close={() => setComments(false)}
                  onAuthor={(author, origin) => {
                    close()
                    onAuthor(author, origin)
                  }}
                  embeddedIn={scroll}
                />
              </section>
            )}
          </Reveal>
          <Reveal>
            {!comments && data.bili && (
              <section className="bili-window-details" aria-label={en ? 'Public information' : '公开资料'}>
                <div className="bili-window-details-heading">
                  <span>{en ? 'PUBLIC INFORMATION' : '公开资料'}</span>
                  <h2>
                    {audio ? (en ? 'About this track' : '音频信息') : en ? 'About this video' : '视频信息'}
                  </h2>
                </div>
                <BiliPanel
                  details={data.bili}
                  en={en}
                  matches={() => true}
                  open={openDetails}
                  play={(id) => void runVideoCommand(id, 'play')}
                  next={(id) => void runVideoCommand(id, 'insert')}
                  append={(id) => void runVideoCommand(id, 'append')}
                  download={downloadAllowed ? (id) => void runVideoCommand(id, 'download') : undefined}
                  cover={cover}
                />
              </section>
            )}
          </Reveal>
        </>
      )}
    </VideoDetailsDialog>
  )
}
