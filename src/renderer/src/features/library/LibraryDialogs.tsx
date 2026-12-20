import { BusyIcon } from '../../ui/BusyIcon'
import { tileCover } from '../../../../shared/picture'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  FolderInput,
  Keyboard,
  Library,
  Search
} from 'lucide-react'
import { active, duration, type Track } from '../../../../shared/model'
import { canAttemptPlayback } from '../../../../shared/sources'
import { Icon } from '../../ui/Controls'
import type { Shared } from '../../App'
import './libraryDialogs.css'

export type GuidePage = 'local' | 'search' | 'lyrics'
type GuideProps = Pick<Shared, 's' | 'en' | 'send'> & {
  time: number
  visit: (page: GuidePage) => void
  settings: (tab: 'local' | 'storage' | 'shortcuts') => void
}

function playable(track?: Track) {
  return track && !track.missing && canAttemptPlayback(track) ? track : undefined
}

export function QuickStart({ s, en, time, send, visit, settings }: GuideProps) {
  const cn = (a: string, b: string) => (en ? b : a)
  const prefs = s.prefs
  const current = useMemo(() => playable(active(s)), [s])
  const local = useMemo(() => s.lists.find((l) => l.id === 'local')?.ids ?? [], [s.lists])
  const first = useMemo(() => local.find((id) => playable(s.tracks[id])), [local, s.tracks])
  const [picked, pick] = useState<string>()
  const track = playable(s.tracks[picked ?? '']) ?? current ?? (first ? s.tracks[first] : undefined)
  const playing = !!current && s.playing && !s.deferred && !s.error && time > 0
  const [step, go] = useState(playing ? 2 : track ? 1 : 0)
  const [pending, busy] = useState(false)
  const [message, notify] = useState('')
  const [folderResult, showScanHelp] = useState(false)
  const [waiting, waitFor] = useState<{ id: string; session: number; time: number }>()
  const previous = useRef(local)
  const stage = useRef<HTMLDivElement>(null)
  const liked = useMemo(
    () => current && s.lists.find((l) => l.id === 'liked')?.ids.includes(current.id),
    [current, s.lists]
  )
  const steps = [
    cn('添加音乐', 'Add music'),
    cn('播放歌曲', 'Play a track'),
    cn('歌词与收藏', 'Lyrics & favorites')
  ]
  const keys = [
    [prefs.keyToggle, cn('播放或暂停', 'Play or pause')],
    [prefs.keyDesktop, cn('桌面歌词', 'Desktop lyrics')],
    [prefs.keyMini, cn('迷你模式', 'Mini player')]
  ].filter(([key]) => key)

  // Both the picker and a drop append unique IDs. Prefer newly added tracks
  // without interpreting localized messages or playing anything automatically.
  useEffect(() => {
    const old = previous.current
    previous.current = local
    if (local.length <= old.length) return
    const added = local.slice(old.length).find((id) => playable(s.tracks[id]))
    if (added) {
      pick(added)
      waitFor(undefined)
      go(1)
    }
  }, [local, s.tracks])

  const advanced =
    waiting &&
    current?.id === waiting.id &&
    playing &&
    time > (s.session === waiting.session ? waiting.time : 0)
  useEffect(() => {
    if (advanced) change(2)
  }, [advanced])

  useEffect(() => {
    if (pending) return
    const button = stage.current?.querySelector<HTMLButtonElement>('.primary')
    if (button && !button.closest('[inert]')) button.focus({ preventScroll: true })
  }, [step, pending])

  function change(next: number) {
    waitFor(undefined)
    showScanHelp(false)
    notify('')
    go(next)
  }
  async function add(type: 'files' | 'folder') {
    if (pending) return
    busy(true)
    showScanHelp(false)
    notify('')
    try {
      const result = await window.light.send({ type })
      showScanHelp(type === 'folder' && !!result)
      notify(
        result ||
          cn(
            '已取消选择。可以重新选择，或将歌曲拖到这里。',
            'Selection canceled. Choose again or drop a file here.'
          )
      )
    } catch {
      notify(
        cn(
          '导入失败，请检查文件能否打开后重试。',
          'Import failed. Check that you can open the file and try again.'
        )
      )
    } finally {
      busy(false)
    }
  }

  function play(song: Track) {
    if (song.id === current?.id && s.playing) return change(2)
    notify('')
    waitFor({ id: song.id, session: s.session, time })
    if (song.id === current?.id) return send({ type: 'toggle' })
    const ids = local.filter((id) => playable(s.tracks[id]))
    const index = ids.indexOf(song.id)
    if (index < 0) return change(0)
    send({ type: 'play', ids, index, doubleClick: true })
  }

  const adding = step === 0 || (step === 1 && !track)
  function content() {
    if (adding) {
      const start = step === 0
      return {
        title: start
          ? cn('从一首歌开始', 'Start with a song')
          : cn('双击歌曲开始播放', 'Double-click a track to play'),
        help: start
          ? cn(
              '选择电脑里的歌曲，或直接拖到这里。歌曲会加入「本地音乐」，下一步就能播放。',
              'Choose a song on your computer or drop it here. It will appear in Local music, ready to play.'
            )
          : cn(
              '先选一个音乐文件。也可以打开在线搜索，输入歌名或歌手，按回车搜索。',
              'Choose a file below, or search online by title or artist and press Enter.'
            ),
        actions: (
          <>
            <button className="pill primary" disabled={pending} onClick={() => void add('files')}>
              <Icon name="file" />
              {cn('选择文件', 'Choose files')}
            </button>
            <button className="pill" disabled={pending} onClick={() => void add('folder')}>
              <Icon name="addFolder" />
              {cn('添加文件夹', 'Add folder')}
            </button>
          </>
        )
      }
    }
    if (step === 1 && track) {
      const same = track.id === current?.id
      const failed = same && !!s.error
      const next = same && s.playing
      const title = track.title || cn('未命名曲目', 'Untitled track')
      let help = cn(
        '试着播放这首歌。以后也可以在「本地音乐」里双击歌名。',
        'Try it below. Next time, double-click a song in Local music to play it.'
      )
      if (failed)
        help = cn(
          '这首歌暂时无法播放。请检查文件或网络，也可以去曲库换一首。',
          'Check the file or connection, then retry or pick another track in your library.'
        )
      else if (next)
        help = cn(
          '用底栏中间的按钮暂停或继续播放。点击「下一步」了解歌词与收藏。',
          'Pause or resume in the bottom bar. Choose Next to explore lyrics and favorites.'
        )
      return {
        title,
        cover: track.cover,
        detail: [track.artist, track.format, duration(track.duration)].filter(Boolean).join(' · '),
        help,
        actions: (
          <>
            <button className="pill primary" onClick={() => play(track)}>
              {next ? <ChevronRight /> : <Icon name={failed ? 'retryPlay' : 'playSolid'} size={16} />}
              {next
                ? cn('下一步', 'Next')
                : failed
                  ? cn('重试播放', 'Retry')
                  : cn('播放这首歌', 'Play this track')}
            </button>
            <button className="pill" onClick={() => visit('local')}>
              <Library />
              {cn('打开本地音乐', 'Local music')}
            </button>
          </>
        )
      }
    }
    const lyrics = !!s.lines.length || !!s.lyricGraphic
    let help = cn(
      '点击底栏封面打开歌词，按 Esc 返回。点亮爱心后，可在「我的收藏」找到这首歌。',
      'Click the cover in the bottom bar for lyrics. Press Esc to return. Use the heart to save the song to Favorites.'
    )
    if (current?.video)
      help = cn(
        '点击底栏封面返回视频。点击爱心，下次可在「我的收藏」找到它。',
        'Click the cover in the bottom bar to return to the video. Use the heart to save it to Favorites.'
      )
    else if (current && !lyrics && !s.loadingLyrics)
      help = cn(
        '这首歌暂无歌词。本地歌曲可在同一文件夹放入同名 .lrc 文件，再重新播放。',
        'No lyrics yet. For local music, put a matching .lrc file next to the track and play it again.'
      )
    return {
      title: current?.video
        ? cn('打开视频播放页', 'Watch your video')
        : cn('边听边看歌词', 'Follow the lyrics'),
      detail: current?.title,
      cover: current?.cover,
      help,
      actions: current ? (
        <>
          <button className="pill primary" onClick={() => visit('lyrics')}>
            <Icon name={!current.video && lyrics ? 'lyricsView' : 'mainWindow'} size={16} />
            {!current.video && lyrics ? cn('查看歌词', 'View lyrics') : cn('打开播放页', 'Now playing')}
          </button>
          <button
            className="pill"
            aria-pressed={!!liked}
            onClick={() => send({ type: 'like', ids: [current.id] })}
          >
            <Icon name={liked ? 'favorited' : 'favorite'} />
            {liked ? cn('已收藏', 'Saved') : cn('收藏这首歌', 'Add to favorites')}
          </button>
        </>
      ) : (
        <button className="pill primary" onClick={() => change(track ? 1 : 0)}>
          {track ? cn('先播放一首歌', 'Play a track first') : cn('先添加一首歌', 'Add a song first')}
          <ChevronRight />
        </button>
      )
    }
  }
  const { title, cover, detail, help, actions } = content()
  return (
    <>
      <div className="guide-steps" role="group" aria-label={cn('入门步骤', 'Getting started')}>
        {steps.map((name, index) => (
          <button
            key={index}
            aria-current={index === step ? 'step' : undefined}
            onClick={() => change(index)}
            disabled={pending}
          >
            <span aria-hidden="true">
              {index < step && (index ? playing : !!track) ? <Check /> : index + 1}
            </span>
            {name}
          </button>
        ))}
      </div>
      <div className="guide-intro" ref={stage} aria-labelledby="guide-heading">
        <div className="guide-art" aria-hidden="true">
          <i />
          <b>
            {cover && (
              <img
                key={cover}
                src={tileCover(cover)}
                alt=""
                onError={(e) => {
                  e.currentTarget.hidden = true
                }}
              />
            )}
          </b>
        </div>
        <div className="guide-copy" aria-live="polite">
          <h3 id="guide-heading" data-tip={title}>
            {title}
          </h3>
          {detail && <small data-tip={detail}>{detail}</small>}
          <p>{help}</p>
        </div>
        <div className="row">{actions}</div>
        <div className="guide-feedback" role="status">
          {pending && <BusyIcon />}{pending ? cn('正在选择或读取音乐…', 'Choosing or reading music…') : message}
        </div>
        {folderResult && adding && (
          <button className="guide-recover" onClick={() => settings('local')}>
            {cn('检查子文件夹和最短时长设置', 'Check subfolder and duration settings')}
            <ArrowUpRight />
          </button>
        )}
      </div>
      <div className="guide-links">
        <button onClick={() => visit('search')}>
          <Search />
          <span>
            <strong>{cn('在线搜索', 'Search online')}</strong>
            <small>{cn('输入歌名或歌手，按回车搜索', 'Enter a title or artist and press Enter')}</small>
          </span>
          <ChevronRight />
        </button>
        <button className="legacy-link" onClick={() => settings('storage')}>
          <FolderInput />
          <span>
            <strong>{cn('导入旧版数据', 'Import a previous library')}</strong>
            <small>
              {cn(
                '迁移歌单与收藏，音乐文件需另行复制',
                'Move playlists and favorites. Copy audio files separately.'
              )}
            </small>
          </span>
          <ChevronRight />
        </button>
      </div>
      <div className="guide-keys">
        <div className="row">
          <Keyboard aria-hidden="true" />
          <strong className="grow">{cn('常用快捷键', 'Shortcuts')}</strong>
          <button onClick={() => settings('shortcuts')}>
            {cn('快捷键设置', 'Shortcut settings')}
            <ArrowUpRight />
          </button>
        </div>
        {prefs.shortcutsOn && keys.length ? (
          <dl>
            {keys.map(([key, label]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <kbd>{key}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>
            {cn('还没有可用的快捷键，可在设置中启用或绑定。', 'Enable or assign shortcuts in Settings.')}
          </p>
        )}
      </div>
    </>
  )
}
