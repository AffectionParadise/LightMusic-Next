import { retentionDays } from '../../../../shared/podcast'
import { ListViewport } from '../../ui/ListViewport'
import { choice, recall, remember, useRecord, useText } from '../../ui/browseMemory'
import { useBrowsePosition } from '../../ui/useBrowsePosition'
import { viewId } from '../../../../core/browseMemory'
import { BusyIcon } from '../../ui/BusyIcon'
import { Choice } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import { iconHint } from '../../ui/Tooltip'
import { Icon, PlaybackToggleIcon } from '../../ui/Controls'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useMotion } from '../../lib/useMotion'
import { bindFeedList, revealFeed, usePodcastShelf } from './usePodcastShelf'
import { useArtworkMotion } from '../../lib/entityMotion'
import {
  ArrowDownUp,
  AudioLines,
  BellOff,
  CirclePlus,
  Headphones,
  Library,
  ListMusic,
  Rss,
  SearchX,
  Settings2
} from 'lucide-react'
import type { Shared } from '../../lib/appContract'
import { askUser } from '../../ui/DecisionDialog'
import { ValidatedForm } from '../../ui/ValidatedForm'
import { FieldClear } from '../../ui/Inputs'
import { active, timestamp } from '../../../../shared/model'
import { MediaDialog, MediaEmpty, MediaFeedback, MediaIntro, MediaSearch, useMediaTask } from './MediaDialog'
import { MediaLandscape } from './MediaLandscape'
import { EmptyState } from '../../ui/EmptyState'

function Cover({ id }: { id: string }) {
  return (
    <span className={'hub-cover tone-' + (parseInt(id.slice(0, 4), 16) % 5)} aria-hidden="true"
      data-entity-key={'podcast:' + id}>
      <AudioLines />
    </span>
  )
}

export function PodcastPanel({ en, s, open, send }: Shared) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const view = s.podcasts
  const [tab, choose] = useState(() => Number(choice('tab', 'podcasts.tab', ['0','1','2'], view?.feeds.length ? '0' : '1')))
  useRecord('tab', 'podcasts.tab', String(tab))
  const [address, edit] = useState('')
  const [filter, setFilter] = useText('podcasts.filter')
  const feedKey = 'podcasts.' + viewId(view?.selected || '')
  const [query, search] = useState(() => recall('text', feedKey) ?? '')
  const [reverse, setReverse] = useState(() => recall('sort', feedKey) === 'reverse')
  const previousFeed = useRef(feedKey)
  useLayoutEffect(() => {
    if (previousFeed.current === feedKey) return
    previousFeed.current = feedKey
    search(recall('text', feedKey) ?? '')
    setReverse(recall('sort', feedKey) === 'reverse')
  }, [feedKey])
  useRecord('detail', 'podcasts.selected', view?.selected ? viewId(view.selected) : '', !!view?.selected)
  const task = useMediaTask(en, view?.busy)
  const focus = usePodcastShelf(task.busy)
  function editAddress(value: string) {
    edit(value)
    task.clear()
  }
  const menu = useItemMenu()
  const episodesMenu = useItemMenu()
  function openFeed(id: string, el: HTMLElement) {
    if (id !== view?.selected) covers.capture(el.querySelector<HTMLElement>('.hub-cover'))
    focus.pending.current = feeds.findIndex(feed => feed.id === id)
    void load(id)
  }
  const browser = useRef<HTMLDivElement>(null)
  useBrowsePosition(browser, tab === 0 && view?.episodes.length ? feedKey + '.' + viewId(query) : '', undefined, '.hub-tracks')
  const resume = useRef(recall('detail', 'podcasts.selected'))
  useLayoutEffect(() => {
    if (!view || view.busy || tab !== 0 || !resume.current) return
    const feed = view.feeds.find((f) => viewId(f.id) === resume.current)
    resume.current = undefined
    if (feed && !view.selected && s.prefs.rememberDetails)
      void task.run({ type: 'podcast', action: 'open', id: feed.id }, cn('正在刷新单集…', 'Refreshing episodes…'))
  }, [view, tab])
  const covers = useArtworkMotion(useMotion(s.prefs).collections || tab !== 0)
  useLayoutEffect(() => {
    if (task.error) covers.cancel()
    else if (view?.selected) covers.arrive(browser.current)
  }, [covers, view?.selected, task.error])
  const dates = useMemo(
    () => new Intl.DateTimeFormat(en ? 'en-US' : 'zh-CN', { dateStyle: 'medium' }),
    [en]
  )
  const episodeRows = useMemo(
    () =>
      view?.episodes.map((item) => {
        const published = Date.parse(item.date)
        return {
          ...item,
          published: Number.isFinite(published) ? dates.format(published) : ''
        }
      }) ?? [],
    [dates, view?.episodes]
  )
  if (!view) return null
  const selected = view.feeds.find((f) => f.id === view.selected)
  const feeds = view.feeds.filter((f) => f.title.toLowerCase().includes(filter.trim().toLowerCase()))
  const episodes = episodeRows.filter((item) =>
    item.title.toLowerCase().includes(query.trim().toLowerCase())
  )
  if (reverse) episodes.reverse()
  const load = (id: string, add = false) =>
    task.run(
      { type: 'podcast', action: add ? 'add' : 'open', id },
      add ? cn('正在订阅…', 'Subscribing…') : cn('正在刷新单集…', 'Refreshing episodes…'),
      () => {
        if (add) {
          edit('')
          setFilter('')
          choose(0)
        }
      }
    )
  const remove = async (feed: { id: string; title: string }) => {
    const answer = await askUser({
      kind: 'audio',
      title: cn('取消订阅播客？', 'Unsubscribe from podcast?'),
      description: cn(
        '此播客将从订阅列表移除，已下载的单集仍保留在本地音乐。',
        'Downloaded episodes will stay in Local Music.'
      ),
      items: [{ title: feed.title }],
      danger: true,
      confirm: cn('取消订阅', 'Unsubscribe')
    })
    if (answer === 'confirm') {
      focus.pending.current = feeds.findIndex(item => item.id === feed.id)
      void task.run(
        { type: 'podcast', action: 'remove', id: feed.id },
        cn('正在移除…', 'Removing…'),
        () => {
          if (view.feeds.length === 1) {
            setFilter('')
            choose(1)
          }
        }
      )
    }
  }
  const download = cn('下载到本地音乐', 'Download to Local Music')
  const current = active(s)?.id
  return (
    <MediaDialog
      en={en}
      title={cn('播客订阅', 'Podcasts')}
      icon="podcast"
      close={() => open('')}
      choices={[
        [Library, cn('我的订阅', 'My shows')],
        [CirclePlus, cn('添加订阅', 'Add feed')],
        [Settings2, cn('下载设置', 'Downloads')]
      ]}
      active={tab}
      choose={choose}
      task={task}
    >
      <MediaFeedback en={en} task={task} cancel={() => send({ type: 'podcast', action: 'cancel', id: '' })} />
      {tab === 1 && (
        <MediaIntro
          caption={cn('离线收听', 'Listen offline')}
          icon={Headphones}
          hint={cn(
            '下载单集后，在「本地音乐」里收听。',
            'Download episodes to listen anytime in Local Music.'
          )}
        >
          <h3>{cn('订阅新播客', 'Follow a podcast')}</h3>
          <p>
            {cn(
              '粘贴节目的公开订阅地址，查看最新单集。',
              'Paste a public feed URL to see the latest episodes.'
            )}
          </p>
          <ValidatedForm
            en={en}
            onSubmit={(e) => {
              e.preventDefault()
              focus.pending.current = 'selected'
              void load(address.trim(), true)
            }}
          >
            <div className="hub-field">
              <label htmlFor="podcast-address">{cn('RSS / Atom 订阅地址', 'RSS / Atom feed URL')}</label>
              <span className="hub-input">
                <Rss aria-hidden="true" />
                <input
                  id="podcast-address"
                  ref={focus.address}
                  value={address}
                  type="url"
                  maxLength={2000}
                  required
                  placeholder="https://example.org/feed.xml"
                  autoComplete="off"
                  aria-label="RSS / Atom"
                  disabled={task.busy}
                  onChange={(e) => editAddress(e.target.value)}
                />
                <FieldClear
                  visible={!!address && !task.busy}
                  label={cn('清空订阅地址', 'Clear feed URL')}
                  onClear={() => editAddress('')}
                />
              </span>
            </div>
            <p className="hub-help">
              {cn(
                '仅支持公开 HTTPS 地址，不能包含账号、密码、查询参数或片段。',
                'Use HTTPS without credentials, query parameters or fragments.'
              )}
            </p>
            <button className="hub-action strong" disabled={task.busy} type="submit">
              <CirclePlus />
              {cn('订阅', 'Subscribe')}
            </button>
          </ValidatedForm>
        </MediaIntro>
      )}
      {tab === 0 && !view.feeds.length && (
        <div className="hub-empty podcast-welcome">
          <div className="podcast-art" aria-hidden="true">
            <span>
              <AudioLines />
            </span>
            <span>
              <Headphones />
            </span>
            <MediaLandscape home={false} />
          </div>
          <h3>{cn('还没有订阅播客', 'No subscriptions yet')}</h3>
          <p>
            {cn(
              '添加公开的 RSS 或 Atom 地址，就能在这里查看和下载单集。',
              'Add a public RSS or Atom feed to browse and download episodes here.'
            )}
          </p>
          <button className="hub-action strong" onClick={() => choose(1)}>
            <CirclePlus />
            {cn('添加第一个订阅', 'Add your first feed')}
          </button>
        </div>
      )}
      {tab === 0 && !!view.feeds.length && (
        <div className="podcast-split">
          <div className="podcast-shelf" ref={focus.shelf}>
            <MediaSearch en={en} label={cn('搜索订阅', 'Find shows')} value={filter} edit={setFilter} />
            <ListViewport en={en} className="podcast-feeds scroll" ref={bindFeedList}>
              {!feeds.length && (
                <EmptyState
                  compact
                  icon={SearchX}
                  title={cn('未找到订阅', 'No matching shows')}
                  description={cn('换一个关键词试试。', 'Try another search phrase.')}
                />
              )}
              {feeds.map((feed) => (
                <div
                  key={feed.id}
                  className="podcast-feed"
                  {...menu.bind(feed.id)}
                  ref={selected?.id === feed.id ? revealFeed : undefined}
                >
                  <button
                    disabled={task.busy}
                    aria-pressed={selected?.id === feed.id}
                    data-tip={feed.title}
                    onClick={(event) => openFeed(feed.id, event.currentTarget)}
                  >
                    <Cover id={feed.id} />
                    <b className="hub-line">{feed.title}</b>
                  </button>
                  {menu.render(feed.id, feed.title, (row) => (
                    <>
                      <Choice icon={selected?.id === feed.id ? 'podcastSync' : 'open'} disabled={task.busy}
                        click={() => openFeed(feed.id, row)}>
                        {selected?.id === feed.id ? cn('刷新', 'Refresh') : cn('打开', 'Open')}
                      </Choice>
                      <button role="menuitem" disabled={task.busy} onClick={() => void remove(feed)}>
                        <BellOff /><span>{cn('取消订阅', 'Unsubscribe')}</span>
                      </button>
                    </>
                  ))}
                  <button
                    className="hub-icon"
                    disabled={task.busy}
                    {...iconHint(cn('取消订阅', 'Unsubscribe') + ' · ' + feed.title)}
                    onClick={() => void remove(feed)}
                  >
                    <BellOff />
                  </button>
                </div>
              ))}
            </ListViewport>
          </div>
          {selected ? (
            <div className="hub-browser" ref={browser} data-cover-viewport="">
              <div className="hub-bar">
                <Cover id={selected.id} />
                <div className="hub-copy">
                  <h3 className="hub-line" data-tip={selected.title}>
                    {selected.title}
                  </h3>
                  <p>{cn('共 ' + view.episodes.length + ' 集', view.episodes.length + ' episodes')}</p>
                </div>
                <button className="hub-action" disabled={task.busy} onClick={() => void load(selected.id)}>
                  <Icon name="podcastSync" />
                  {cn('刷新', 'Refresh')}
                </button>
              </div>
              <div className="hub-bar">
                <MediaSearch en={en} label={cn('查找单集', 'Find episodes')} value={query} edit={(value) => { search(value); remember('text', feedKey, value) }} />
                <button className="hub-action" aria-pressed={reverse} onClick={() => { remember('sort', feedKey, reverse ? '' : 'reverse'); setReverse(!reverse) }}>
                  <ArrowDownUp />
                  {reverse ? cn('倒序', 'Reversed') : cn('原始顺序', 'Feed order')}
                </button>
              </div>
              <ListViewport en={en} className="hub-tracks scroll" key={JSON.stringify([selected.id, query, reverse])}>
                {!episodes.length && (
                  <MediaEmpty icon={SearchX} title={cn('没有匹配的单集', 'No matching episodes')} />
                )}
                {episodes.map((item) => {
                  const local = s.tracks[item.localId]
                  const downloaded = local && !local.missing
                  const duration = downloaded && local.duration > 0 ? local.duration : item.duration
                  const playing = current === item.localId && s.playing
                  const play = playing ? cn('暂停', 'Pause') : cn('播放', 'Play')
                  const retry = view.failed === item.id
                  const downloading = view.downloading === item.id
                  const label = downloading
                    ? cn('下载中…', 'Downloading…')
                    : retry
                      ? cn('重试', 'Retry')
                      : cn('下载', 'Download')
                  const activate = () => {
                    if (downloaded) send(current === local.id ? { type: 'toggle' } : { type: 'play', ids: [local.id] })
                    else {
                      task.clear()
                      send({ type: 'podcast', action: 'get', id: item.id })
                    }
                  }
                  return (
                    <div className="hub-entry" key={item.id} {...episodesMenu.bind(item.id)}>
                      {episodesMenu.render(item.id, item.title, () => (
                        <button role="menuitem" disabled={!downloaded && task.busy} onClick={activate}>
                          {downloaded ? <PlaybackToggleIcon playing={playing} /> :
                            <Icon name={retry ? 'downloadAgain' : 'podcastDownload'} />}
                          {downloaded ? play : label}
                        </button>
                      ))}
                      <div className="hub-copy">
                        <b data-tip={item.title}>{item.title}</b>
                        <p>
                          {[
                            item.published,
                            duration && timestamp(duration),
                            item.format,
                            downloaded && cn('已下载', 'Downloaded')
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      {downloaded ? (
                        <button
                          className="hub-action"
                          data-tip={play + ' · ' + item.title}
                          onClick={activate}
                        >
                          <PlaybackToggleIcon playing={playing} />
                          {play}
                        </button>
                      ) : (
                        <button
                          className="hub-action"
                          disabled={task.busy}
                          {...iconHint((retry || downloading ? label : download) + ' · ' + item.title)}
                          onClick={activate}
                        >
                          {downloading ? <BusyIcon inline={false} /> : retry ? <Icon name="downloadAgain" /> : <Icon name="podcastDownload" />}
                          {label}
                        </button>
                      )}
                    </div>
                  )
                })}
              </ListViewport>
            </div>
          ) : (
            <MediaEmpty icon={ListMusic} title={cn('选择播客查看单集', 'Choose a show')}>
              <p>{cn('点选订阅时会刷新节目列表。', 'Selecting a show refreshes its episodes.')}</p>
            </MediaEmpty>
          )}
        </div>
      )}
      {tab === 2 && (
        <div className="hub-page scroll">
          <h3>{cn('下载与存储', 'Downloads & storage')}</h3>
          <div className="hub-setting">
            <Icon name="local" />
            <div className="hub-copy">
              <b>{cn('本地音乐', 'Local Music')}</b>
              <p>
                {cn(
                  '在「我的订阅」中选择单集下载。每次最多读取 300 集，单集最大 1 GiB。取消订阅会保留已下载的单集。',
                  'Download individual episodes from My shows. Up to 300 episodes per feed, 1 GiB per episode. Unsubscribing keeps downloads.'
                )}
              </p>
            </div>
          </div>
          <label className="hub-setting">
            <Icon name="episodeCleanup" />
            <span className="hub-copy">
              <b>{cn('自动清理已播完的单集', 'Clean up finished episodes')}</b>
              <span>
                {cn(
                  '启动时将超过保留期限的已听完下载移入回收站。跳过收藏、歌单、队列、导入和修改过的文件。',
                  'On launch, move expired finished downloads to the Trash. Favorites, playlists, queued episodes, imported and changed files are skipped.'
                )}
              </span>
            </span>
            <input
              type="checkbox"
              checked={view.cleanup}
              disabled={task.busy}
              onChange={(e) =>
                void task.run(
                  { type: 'podcast', action: 'cleanup', id: e.target.checked ? 'yes' : 'no' },
                  cn('正在保存…', 'Saving…')
                )
              }
            />
          </label>
          {view.cleanup && <label className="hub-setting">
            <Icon name="episodeCleanup" />
            <span className="hub-copy">{cn('听完后保留', 'Keep after finishing')}</span>
            <select aria-label={cn('听完后保留', 'Keep after finishing')} value={view.retentionDays ?? 7} disabled={task.busy}
              onChange={e => void task.run({ type: 'podcast', action: 'cleanup', id: e.target.value + 'd-trash' }, cn('正在保存…', 'Saving…'))}>
              {retentionDays.map(days => <option key={days} value={days}>{days + cn(' 天', ' days')}</option>)}
            </select>
          </label>}
        </div>
      )}
    </MediaDialog>
  )
}
