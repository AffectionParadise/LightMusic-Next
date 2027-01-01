import { BusyIcon } from '../../ui/BusyIcon'
import { useLayoutEffect, useState } from 'react'
import { type Track } from '../../../../shared/model'
import { Icon } from '../../ui/Controls'
import { listInsets, returnOverlap } from '../../ui/listInsets'
import { type Props, translate, feedback } from './GuideSteps'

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
    const list = row?.closest<HTMLElement>('.scroll')
    if (!row || !list) {
      setVisible(false)
      return
    }
    // 矮窗口由外层滚动标题，内层列表另有虚拟滚动。底栏只扣除实际遮挡的部分。
    const root = list.closest<HTMLElement>('.content') ?? list
    let observer: IntersectionObserver | undefined
    let wasVisible = false
    let overlap = -1
    const resize = new ResizeObserver(() => {
      if (!row.isConnected) return
      // 只在布局收窄时保住原本可见的引导行，用户滚走后由“定位”按钮接管。
      if (wasVisible && phase === 'pick' && listInsets(root).overflow === 'auto')
        row.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
      const next = returnOverlap(root)
      if (overlap === next) return
      overlap = next
      observer?.disconnect()
      observer = new IntersectionObserver(([item], current) => {
        if (current !== observer) return
        wasVisible = item.intersectionRatio >= 0.99
        setVisible(wasVisible)
      }, { root, rootMargin: '0px 0px -' + overlap + 'px 0px', threshold: [0, 0.99, 1] })
      observer.observe(row)
    })
    resize.observe(root)
    resize.observe(list)
    const bar = root.closest('main')?.querySelector('.playback-bar')
    if (bar) resize.observe(bar)
    return () => {
      resize.disconnect()
      observer?.disconnect()
      observer = undefined
    }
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
