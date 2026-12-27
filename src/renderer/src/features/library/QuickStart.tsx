import { BusyIcon } from '../../ui/BusyIcon'
import { tileCover } from '../../../../shared/picture'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Check, ChevronRight, FolderInput, Keyboard, Search } from 'lucide-react'
import { duration, type State, type Track } from '../../../../shared/model'
import { candidate, firstCandidate, guideMedia } from '../../../../core/quickStart'
import { Icon } from '../../ui/Controls'
import type { Guide } from './useQuickStart'
import './quickStart.css'
import { WallChoice } from '../player/WallIndex'
import type { Shared } from '../../App'

type Props = { s: State; en: boolean; guide: Guide }
const translate = (en: boolean) => (zh: string, english: string) => (en ? english : zh)

function Steps({
  en,
  step,
  complete,
  select
}: {
  en: boolean
  step: number
  complete: number
  select?: (step: number) => void
}) {
  const labels = en
    ? ['Add music', 'Play a track', 'Lyrics & favorites']
    : ['选择音乐', '播放歌曲', '歌词与收藏']
  return (
    <ol className="qs-steps" aria-label={en ? 'Getting started' : '入门步骤'}>
      {labels.map((label, i) => (
        <li key={i} aria-current={i === step ? 'step' : undefined}>
          <button type="button" onClick={() => select?.(i)} disabled={!select}>
            <b aria-hidden>{i < complete && i !== step ? <Check size={14} /> : i + 1}</b>
            {label}
          </button>
        </li>
      ))}
    </ol>
  )
}

function Shortcuts({ s, en, guide }: Props) {
  const cn = translate(en)
  const p = s.prefs
  const keys = [
    [p.keyToggle, cn('播放或暂停', 'Play or pause')],
    [p.keyDesktop, cn('桌面歌词', 'Desktop lyrics')],
    [p.keyMini, cn('迷你模式', 'Mini player')]
  ].filter(([key]) => key)
  return (
    <details className="guide-keys">
      <summary>
        <Keyboard size={16} /> {cn('常用快捷键', 'Shortcuts')}
      </summary>
      {p.shortcutsOn && keys.length ? (
        <dl>
          {keys.map(([key, name]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                <kbd>{key}</kbd>
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>{cn('还没有可用的快捷键，可在设置中启用或绑定。', 'Enable or assign shortcuts in Settings.')}</p>
      )}
      <button onClick={() => guide.settings('shortcuts')}>
        {cn('快捷键设置', 'Shortcut settings')}
        <ArrowUpRight />
      </button>
    </details>
  )
}

function feedback(guide: Guide, en: boolean) {
  const cn = translate(en)
  if (guide.task.busy) return cn('正在选择或读取音乐…', 'Choosing or reading music…')
  switch (guide.task.result?.kind) {
    case 'cancelled':
      return cn(
        '已取消选择。可以重新选择，或将歌曲拖到这里。',
        'Selection canceled. Choose again or drop a file here.'
      )
    case 'empty':
      return cn('没有可导入的音乐。请换一个文件或文件夹。', 'No music found. Try another file or folder.')
    case 'failed':
      return cn(
        '暂时读不到文件。请检查文件位置和访问权限。',
        'Check the file location and access permissions.'
      )
    case 'listMissing':
      return cn('歌单已不可用，请返回本地音乐。', 'Playlist unavailable. Return to Local music.')
    case 'imported':
      return cn(
        '没有可播放的曲目，请检查文件或换一首。',
        'No playable tracks. Check the files or choose another.'
      )
  }
}

export function StartCard({ s, guide, en, open, send }: Props & Pick<Shared,'send'> & { open?: () => void }) {
  const cn = translate(en)
  const inline = !!open
  const description = useId()
  const { task, current } = guide
  const local = useMemo(() => {
    if (inline) return
    const ids = s.lists.find((l) => l.id === 'local')?.ids ?? []
    return firstCandidate(ids.map((id) => s.tracks[id]))
  }, [s.lists, s.tracks, inline])
  const track = candidate(current) ?? local
  const initial = inline ? 0 : guide.playing ? 2 : track ? 1 : 0
  const [selected, select] = useState<number>()
  const step = selected ?? initial
  const root = useRef<HTMLDivElement>(null)
  const ready = !!track && step === 1
  const last = step === 2 && !!current && !!guide.playing
  const blank = !ready && !last
  const fromQueue = useMemo(
    () => !!track && !s.lists.find((l) => l.id === 'local')?.ids.includes(track.id),
    [s.lists, track?.id]
  )
  const pick = () => guide.show(fromQueue ? 'queue' : 'local', track?.id)
  const title =
    blank && step > 0
      ? track
        ? cn('先播放一首歌', 'Play a track first')
        : cn('先添加一首歌', 'Add a song first')
      : ready
        ? track.title || cn('未命名曲目', 'Untitled track')
        : last
          ? cn('正在播放', 'Now playing') + ' · ' + current.title
          : cn('先选一首喜欢的歌', 'Pick a song you like')
  useEffect(() => {
    if (task.busy || root.current?.closest('[inert]')) return
    if (inline && (!task.result || document.activeElement !== document.body)) return
    const focused = document.activeElement
    if (focused && root.current?.contains(focused) && !focused.matches('.qs-steps button,.pill')) return
    if (task.result && task.folder) {
      root.current?.querySelector<HTMLButtonElement>('.pill:not(.primary)')?.focus({ preventScroll: true })
      return
    }
    root.current?.querySelector<HTMLButtonElement>('.primary')?.focus({ preventScroll: true })
  }, [inline, selected, step, task.busy])
  return (
    <div className={'qs-start' + (inline ? ' qs-inline' : '')} ref={root}>
      {inline && (
        <div className="qs-caption">
          <button onClick={open} aria-label={cn('首次使用指南', 'Quick start')}>
            <Icon name="settingsGuide" size={16} />
            {cn('首次使用指南', 'Quick start')}
          </button>
          <button onClick={guide.close}>
            {cn('先自己探索', 'Explore on my own')} <Icon name="exitGuide" size={15} />
          </button>
        </div>
      )}
      <Steps
        en={en}
        step={step}
        complete={guide.playing ? 2 : track ? 1 : 0}
        select={task.busy ? undefined : select}
      />
      <section className="guide-intro">
        <div className="guide-art" aria-hidden>
          <i />
          <b>
            {!blank && track?.cover && (
              <img
                src={tileCover(track.cover)}
                key={track.cover}
                alt=""
                onError={(e) => {
                  e.currentTarget.hidden = true
                }}
              />
            )}
          </b>
        </div>
        <div className="guide-copy" id={description}>
          <h3 data-tip={title}>{title}</h3>
          {ready && (
            <small>
              {[track.artist, track.format, duration(track.duration)].filter(Boolean).join(' · ')}
            </small>
          )}
          <p>
            {blank && step > 0 && track
              ? cn(
                  '播放开始后，就能看歌词或收藏这首歌。',
                  'Start playback to explore lyrics and favorites.'
                )
              : last
                ? cn(
                    '试试底栏封面和爱心，下次就知道从哪里打开歌词和收藏。',
                    'Find the cover and heart in the bottom bar to open lyrics or save a song.'
                  )
                : ready
                  ? cn(
                      '回到歌曲所在行，点播放按钮，或选中后按 Enter。',
                      'Find this track in the list. Select Play or press Enter.'
                    )
                  : cn(
                      '从电脑中选择，或把歌曲拖到这里。添加后由你决定何时播放。',
                      'Choose a file or drop it here. You decide when to play it.'
                    )}
          </p>
        </div>
        <div className="row">
          {ready ? (
            <button className="pill primary" aria-describedby={description} onClick={pick}>
              <Icon name={fromQueue ? 'locatePlaying' : 'local'} size={16} />
              {fromQueue ? cn('定位当前曲目', 'Find in queue') : cn('打开本地音乐', 'Local music')}
            </button>
          ) : last ? (
            <button
              className="pill primary"
              aria-describedby={description}
              onClick={() => guide.explore(current)}
            >
              <Icon name="guideBar" size={16} />
              {cn('带我看底栏', 'Show player controls')}
            </button>
          ) : step > 0 ? (
            <button
              className="pill primary"
              aria-describedby={description}
              onClick={() => select(track ? 1 : 0)}
            >
              {track ? cn('先播放一首歌', 'Play a track first') : cn('先添加一首歌', 'Add a song first')}
              <ChevronRight />
            </button>
          ) : (
            <>
              <button
                className="pill primary"
                aria-describedby={description}
                disabled={task.busy}
                onClick={() => void guide.add('files')}
              >
                <Icon name="file" />
                {inline ? cn('添加歌曲文件', 'Add files') : cn('选择文件', 'Choose files')}
              </button>
              <button
                className="pill"
                aria-describedby={description}
                disabled={task.busy}
                onClick={() => void guide.add('folder')}
              >
                <Icon name="addFolder" />
                {cn('添加文件夹', 'Add folder')}
              </button>
            </>
          )}
          {(last || ready) && (
            <button className="pill" onClick={() => select(0)}>
              <Icon name="guideRestart" size={15} />
              {cn('从头开始', 'Start over')}
            </button>
          )}
        </div>
        {blank && task.phase === 'choose' && (
          <div className="guide-feedback" role="status">
            {task.busy && <BusyIcon />}{feedback(guide, en)}
          </div>
        )}
        {blank && task.folder && task.result?.kind === 'empty' && (
          <button className="guide-recover" onClick={() => guide.settings('local')}>
            {cn('检查子文件夹和最短时长设置', 'Check subfolder and duration settings')}
            <ArrowUpRight />
          </button>
        )}
      </section>
      {blank && (
        <div className="guide-links">
          <button disabled={task.busy} onClick={() => guide.show('search')}>
            <Search />
            <span>
              <strong>{cn('在线搜索', 'Search online')}</strong>
              <small>
                {cn('没有本地音乐？输入歌名或歌手找歌', 'No local files? Find a song by title or artist.')}
              </small>
            </span>
            <ChevronRight />
          </button>
          <button className="legacy-link" disabled={task.busy} onClick={() => guide.settings('storage')}>
            <FolderInput />
            <span>
              <strong>{cn('从旧版迁移', 'Import a previous library')}</strong>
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
      )}
      {blank && <div className="guide-wall">
        <strong>{cn('封面墙布局','Cover layout')}</strong>
        <WallChoice en={en} value={s.prefs.wallSuite}
          change={wallSuite => send({type:'settings',patch:{wallSuite}})} />
      </div>}
      {!inline && <Shortcuts s={s} en={en} guide={guide} />}
    </div>
  )
}

type HintProps = Props & {
  online: boolean
  row: HTMLDivElement | null
  track?: Track
  filtered: boolean
  clear: () => void
  play: () => void
  locate: () => void
  blocked?: Track
  locked?: boolean
  replaceQueue: boolean
  searching: boolean
}

export function TrackHint({
  guide,
  s,
  en,
  online,
  row,
  track,
  filtered,
  clear,
  play,
  locate,
  blocked,
  locked,
  replaceQueue,
  searching
}: HintProps) {
  const { task } = guide
  const cn = translate(en)
  const { phase, result } = task
  const target = track?.title || cn('未命名曲目', 'Untitled track')
  const migration =
    s.lastMigration && s.lastMigration.revision !== task.migration ? s.lastMigration : undefined
  const resume = guide.current?.id === track?.id && !s.playing && !s.error
  const step = phase === 'migrate' || phase === 'choose' || (online && phase === 'search' && !track) ? 1 : 2
  const waiting = phase === 'starting'
  const error = task.failed && (task.reason || s.error)
  const [visible, setVisible] = useState(true)
  useLayoutEffect(() => {
    const root = row?.closest('.scroll')
    if (!row || !root) {
      setVisible(false)
      return
    }
    const footer = document.querySelector('footer.playback-bar')
    const bottom = footer?.getBoundingClientRect().top ?? innerHeight
    const margin = Math.max(0, root.getBoundingClientRect().bottom - bottom)
    const observer = new IntersectionObserver(([item]) => setVisible(item.intersectionRatio >= 0.99), {
      root,
      rootMargin: '0px 0px -' + margin + 'px 0px',
      threshold: [0, 0.99, 1]
    })
    observer.observe(row)
    return () => observer.disconnect()
  }, [row, phase])
  let title = cn('选一首歌播放', 'Choose a song')
  let text = cn('点击歌曲行的播放按钮，或选中后按 Enter。', 'Select Play in the row or press Enter.')
  let action = <button onClick={guide.another}><Icon name="chooseAnother" size={15} />{cn('换一首', 'Choose another')}</button>
  if (phase === 'migrate') {
    title = migration ? cn('导入完成', 'Import complete') : cn('旧版歌单与收藏', 'Previous library')
    text = migration?.target
      ? cn('打开导入的歌单，试着播放一首。', 'Open the imported playlist to try a song.')
      : migration
        ? cn(
            '未找到可播放的文件。请检查音乐文件位置，或在存储与备份中恢复。',
            'Check file locations or restore a backup in Storage.'
          )
        : cn(
            '文件需要另行复制。完整导入会替换队列与历史。',
            'Copy media separately. Full import replaces the queue and history.'
          )
    action =
      migration?.list && migration.target ? (
        <button onClick={() => guide.show(migration.list!, migration.target)}>
          <Icon name="playlistFolder" size={15} />
          {cn('查看导入的歌单', 'View imported playlist')}
        </button>
      ) : (
        <button onClick={() => guide.settings('storage')}><Icon name="storageSettings" size={15} />{cn('导入与备份', 'Import & backup')}</button>
      )
  } else if (phase === 'choose') {
    title = cn('添加音乐', 'Add music')
    text = feedback(guide, en) ?? cn('选择一首歌开始。', 'Choose a song to begin.')
    action = (
      <>
        <button disabled={task.busy} onClick={() => void guide.add('files')}>
          <Icon name="file" size={15} />
          {cn('选择文件', 'Choose files')}
        </button>
        <button disabled={task.busy} onClick={() => void guide.add('folder')}>
          <Icon name="addFolder" size={15} />
          {cn('添加文件夹', 'Add folder')}
        </button>
      </>
    )
  } else if (waiting) {
    title = cn('正在准备播放…', 'Getting ready…')
    text = task.slow
      ? cn('仍在准备，可以再等一会儿或换一首。', 'Still loading. Wait or choose another track.')
      : target
  } else if (filtered) {
    title = cn('歌曲被筛选条件隐藏了', 'Track hidden by filter')
    text = cn('清除筛选后可以定位这首歌。', 'Clear the filter to find this song.')
    action = <button onClick={clear}><Icon name="clearFilters" size={15} />{cn('清除筛选', 'Clear filter')}</button>
  } else if (error) {
    title = cn('这首歌暂时无法播放', 'This track couldn’t play')
    text = error
    if (track)
      action = (
        <>
          <button onClick={play}><Icon name="retryPlay" size={15} />{cn('重试播放', 'Retry')}</button>
          {action}
        </>
      )
  } else if (online && !track && phase === 'search') {
    title = cn('在线搜索', 'Search online')
    text = searching
      ? cn('正在搜索，可以继续输入。', 'Searching. You can keep typing.')
      : locked
        ? cn(
            '来源限制访问。可在原站核对登录状态，或切换音源。',
            'Access restricted. Check sign-in on the source site or change sources.'
          )
        : blocked?.restrictionHint === 'login'
          ? cn('需在原站登录。可以换个版本。', 'Sign in on the source site or try a different version.')
          : blocked?.restricted
            ? cn('当前版本暂不可用，请换个版本。', 'This version is unavailable. Try another.')
            : blocked
              ? cn(
                  '该结果需到原站查看，请换个版本。',
                  'This result opens on the source site. Try another version.'
                )
              : cn('输入歌名或歌手，按 Enter 搜索。', 'Enter a song or artist and press Enter.')
    action = <button onClick={guide.choose}><Icon name="local" size={15} />{cn('改用本地文件', 'Use local files')}</button>
  } else if (task.target && !track) {
    title = cn('这首歌已不在列表', 'Track unavailable')
    text = cn('检查文件位置，或换一首。', 'Check the file location or choose another track.')
  } else if (track) {
    if (online) title = cn('核对歌手和版本', 'Check the artist and version')
    else if (result?.kind === 'imported')
      title = result.added
        ? cn('已添加 ' + result.added + ' 首到本地音乐', 'Added ' + result.added + ' to Local music') +
          (result.updated ? cn('，更新 ' + result.updated + ' 首', ' · Updated ' + result.updated) : '')
        : cn(
            '已在本地音乐中，更新 ' + result.updated + ' 首',
            'Already in Local music · Updated ' + result.updated
          )
    text = track.video
      ? cn(
          '点《' + target + '》左侧的播放按钮打开视频。',
          'Select Play next to “' + target + '” to watch the video.'
        )
      : cn(
          '点《' + target + '》左侧的播放按钮，或选中后按 Enter。',
          'Select Play next to “' + target + '” or press Enter.'
        )
    if (replaceQueue) text = cn('播放后将使用当前列表。', 'Playback will use this list. ') + text
    if (!visible || resume)
      action = (
        <>
          <button onClick={play}>
            <Icon name={resume ? 'resumeTrack' : track.video ? 'playVideo' : 'playSolid'} size={15} />
            {resume
              ? cn('继续播放', 'Resume')
              : track.video
                ? cn('播放视频', 'Play video')
                : cn('播放这首歌', 'Play this track')}
          </button>
          {!visible && <button onClick={locate}><Icon name="locatePlaying" size={15} />{cn('定位', 'Locate')}</button>}
          {action}
        </>
      )
  } else action = <button onClick={guide.choose}><Icon name="addMusic" size={15} />{cn('添加音乐', 'Add music')}</button>
  return (
    <section className="qs-hint" aria-label={cn('入门步骤', 'Getting started')}>
      <span className="qs-number" aria-hidden="true">
        {step}/3
      </span>
      <div
        role="status"
        aria-atomic="true"
        id="qs-row"
        aria-label={
          track && phase === 'pick' && !error
            ? title + cn('。按回车键播放。第 2 步，共 3 步。', '. Press Enter to play. Step 2 of 3.')
            : undefined
        }
      >
        <span className="qs-announcement">
          {cn('第 ' + step + ' 步，共 3 步。', 'Step ' + step + ' of 3. ')}
        </span>
        <strong data-tip={title}>{waiting && <BusyIcon />}{title}</strong>
        <span data-tip={text}>{online && !track && phase === 'search' && searching && <BusyIcon />}{text}</span>
      </div>
      <div className="qs-actions">{action}</div>
      <button className="qs-dismiss" aria-label={cn('收起指南', 'Dismiss guide')} onClick={guide.close}>
        <Icon name="hideGuide" size={16} />
      </button>
    </section>
  )
}

// The tip lives above the real playback bar. The arrow follows the actual
// button on resize, even when a compact layout hides neighboring controls.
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
  // The inline and floating cards live under different parents. Transfer
  // focus only to a replacement in this commit, never after dismissal.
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
      // Only the card should scroll. Scrolling its ancestors can displace
      // the current track under the playback bar on a short viewport.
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
    // The slider disappears on compact bars. The mute button stays operable.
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
