import { showArtwork } from '../../ui/ResourceTools'
import { useEffect, useRef, useState, type Ref } from 'react'
import type { Track } from '../../../../shared/model'
import type { BrowseKind } from '../../../../shared/catalogue'
import { recordingLive, type FmRecording, type XmDetails, type XmOption } from '../../../../shared/ximalaya'
import { api } from '../../audio/audio'
import { Icon, PlaybackToggleIcon } from '../../ui/Controls'
import { SegmentNav } from '../../ui/SegmentNav'
import { FilterField } from './FilterField'
import { ClearField } from '../../ui/Inputs'
import './ximalaya.css'

type Props = {
  recording?: FmRecording
  record: (key:string)=>void
  initialEpisode?: string
  episodePicker: Ref<HTMLSelectElement>
  kind: string
  term: string
  en: boolean
  data?: XmDetails
  songs: Track[]
  playing: boolean
  current: string
  busy: boolean
  play: (id: string) => void
  open: (kind: BrowseKind, id: string, label: string) => void
}
function Station({ recording, record, data, term, en, songs, current, playing, play, busy }: Props) {
  const [day, setDay] = useState('1')
  const [latest, update] = useState<XmDetails['station']>()
  const [stale, mark] = useState(false)
  const [pending, start] = useState(false)
  const [lookup, setLookup] = useState('')
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState<{key:string;id:string}>()
  const version = useRef(0)
  const pick = useRef(0)
  const running = recordingLive(recording)
  async function replay(key:string) {
    if (selected?.key===key && current===selected.id) return play(current)
    const request=++pick.current
    setLookup(key)
    setFailed(false)
    try {
      const r=await api.discover('radioId',key,1,'XM',true)
      if (request!==pick.current) return
      const t=r.songs[0]
      if (!t || t.resourceId!==key) throw Error()
      setSelected({key,id:t.id})
      play(t.id)
    } catch {
      if (request===pick.current) setFailed(true)
    } finally {
      if (request===pick.current) setLookup('')
    }
  }
  useEffect(()=>()=>{pick.current++},[])
  const now = useRef<HTMLLIElement>(null)
  const info = latest || data?.station
  const song = songs[0]
  const active = !!song && song.id === current && playing
  const schedule = info?.days[Number(day)] || []
  const cn = (zh: string, english: string) => (en ? english : zh)
  async function refresh() {
    const request = ++version.current
    start(true)
    try {
      const r = await api.discover('radioId', term, 1, 'XM', true)
      if (request !== version.current) return
      if (!r.xm?.station) throw Error()
      update(r.xm.station)
      mark(false)
    } catch {
      if (request === version.current) mark(true)
    } finally {
      if (request === version.current) start(false)
    }
  }
  useEffect(() => {
    if (busy) return
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh()
    }, 60000)
    return () => {
      window.clearInterval(timer)
      version.current++
    }
  }, [term, busy])
  useEffect(() => {
    const row = now.current,
      box = row?.parentElement
    if (row && box) box.scrollTop = Math.max(0, row.offsetTop - box.clientHeight / 3)
  }, [day, info?.current])
  if (!info || !song) return null
  return (
    <section className="xm-live" aria-label={cn('直播节目单', 'Live schedule')}>
      <div className="xm-line">
        <span className="xm-badge">
          <Icon name="liveFm" size={18} />
          {cn('正在直播', 'On air')}
        </span>
        <strong>{info.now || info.name}</strong>
        <button className="pill xm-listen" type="button" onClick={() => {pick.current++; setLookup(''); setFailed(false); play(song.id)}}>
          <PlaybackToggleIcon playing={active} size={16} />
          {active ? cn('暂停收听', 'Pause') : cn('收听直播', 'Listen live')}
        </button>
        <button
          type="button"
          className="pill xm-record"
          data-running={running || undefined}
          onClick={()=>record(running?'':term)}
          data-tip={running ? recording?.title : cn('保存公开直播为 AAC，暂停收听不影响录制','Save live FM as AAC independently of playback')}
        >
          <Icon name={running?'fmRecordStop':'fmRecord'} size={16}/>
          {running?cn('停止录制','Stop recording'):cn('录制直播','Record live')}
        </button>
        <button
          type="button"
          className="pill"
          aria-label={cn('刷新节目单', 'Refresh schedule')}
          disabled={busy || pending}
          onClick={() => void refresh()}
        >
          <Icon name="refresh" size={16} />
        </button>
      </div>
      {recording && (running || recording.key===term) && (
        <small role="status" className="xm-recording">
          {recording.title} · {{
            starting:cn('连接录制流…','Connecting…'),active:cn('录制中','Recording'),
            retry:cn('录制重连中…','Reconnecting…'),cancelled:cn('已取消录制','Cancelled'),
            saved:cn('录制已保存','Saved'),failed:recording.seconds?cn('录制中断，已保留写入部分','Interrupted, partial file kept'):cn('未能录制，请检查网络并选择新文件','Check connection and choose a new file')
          }[recording.phase]}
          {recording.seconds>0 && ' · '+Math.floor(recording.seconds/60)+':'+String(Math.floor(recording.seconds%60)).padStart(2,'0')}
          {recording.missed>0 && ' · '+cn('缺失分片 ','Missing segments ')+recording.missed}
        </small>
      )}
      <div className="xm-line">
        <SegmentNav
          label={cn('日期', 'Day')}
          value={day}
          options={[
            ['0', cn('昨天', 'Yesterday')],
            ['1', cn('今天', 'Today')],
            ['2', cn('明天', 'Tomorrow')]
          ]}
          onChange={setDay}
        />
        <small>{cn('北京时间 · 已结束节目可按源站提供的时段回听', 'China Standard Time · Replay where available')}</small>
      </div>
      {failed && <small role="status">{cn('该时段回听不可用，请刷新节目单。','Replay unavailable. Refresh the schedule.')}</small>}
      {stale && (
        <small role="status">
          {cn('刷新失败，暂时保留上次节目单。', 'Refresh failed. Showing the previous schedule.')}
        </small>
      )}
      {schedule.length ? (
        <ol key={day} tabIndex={0} aria-label={cn('节目时段', 'Broadcast times')}>
          {schedule.map((t) => {
            const replaying = selected?.key === t.replay && selected?.id === current && playing
            const on = day === '1' && t.id === info.current
            return (
              <li key={t.id} aria-current={on ? 'time' : undefined} ref={on ? now : undefined}>
                <time>
                  {t.start} – {t.end}
                </time>
                <span>{t.name}</span>
                <small>{on ? cn('直播中', 'Live') : t.hosts.join(' / ')}</small>
                {t.replay && !on && (
                  <button type="button" className="pill xm-replay" disabled={!!lookup}
                    aria-label={(replaying ? cn('暂停回听','Pause replay'):cn('回听','Replay'))+' '+t.name+' '+t.start}
                    onClick={()=>void replay(t.replay!)}>
                    {replaying ? <PlaybackToggleIcon playing size={15}/> : <Icon name="fmReplay" size={16}/>}
                    {lookup===t.replay ? cn('连接中','Loading') : replaying?cn('暂停','Pause'):cn('回听','Replay')}
                  </button>
                )}
              </li>
            )
          })}
        </ol>
      ) : (
        <small role="status">
          {cn(
            '这一天暂无节目单，仍可尝试收听直播。',
            'No schedule for this day. Live listening is still available.'
          )}
        </small>
      )}
    </section>
  )
}

export function XmPanel(props: Props) {
  const { data, kind, term, songs, en, busy, open } = props
  const cn = (zh: string, english: string) => (en ? english : zh)
  const label = (o: XmOption) => (en && o.en ? o.en : o.label)
  const [query, setQuery] = useState(kind === 'xmSearch' ? term.slice(term.indexOf('_') + 1) : '')
  const [selected, select] = useState(props.initialEpisode || '')
  const album = kind === 'radioId' || kind === 'radioDescId'
  const host = kind === 'userId' || kind === 'userDescId'
  const search = ['programSearch', 'radio', 'user'].includes(kind) && term && !/^https?:|^id:/i.test(term)
  const episode = songs.find((t) => t.resourceId === selected) || songs[0]
  const id = episode?.resourceId
  const words = kind === 'xmHome' && term === 'words'
  const find = (q: string) => open('xmSearch', 'track_' + q.trim().slice(0, 160), q.trim())
  if (data?.station) return <Station {...props} />
  if (!album && !host && !search && !data && !id) return null
  const partial = data?.partial
  return (
    <section className="xm-panel" aria-label={cn('喜马拉雅内容导航', 'Ximalaya navigation')}>
      <div className="catalogue-filters">
        {data?.groups?.map((g, i) => {
          if (!g.options.length) return null
          const title = en ? g.en : g.label
          const selected = g.options.find((o) => o.term === g.selected)
          const choose = (value: string) => {
            const o = g.options.find((o) => o.term === value)
            if (o && !busy) open(o.kind || (kind as BrowseKind), o.term, label(o))
          }
          return (
            <FilterField
              key={i}
              label={title}
              size={g.options.length > 8 ? 'choice' : g.options.length > 3 ? 'wide' : 'switch'}
            >
              {g.options.length > 8 ? (
                <select
                  aria-label={title}
                  data-tip={selected && label(selected)}
                  disabled={busy}
                  value={g.selected}
                  onChange={(e) => choose(e.target.value)}
                >
                  {!selected && (
                    <option value={g.selected} disabled>
                      {cn('请选择', 'Select…')}
                    </option>
                  )}
                  {g.options.map((o) => (
                    <option key={o.term} value={o.term}>
                      {label(o)}
                    </option>
                  ))}
                </select>
              ) : (
                <SegmentNav
                  label={title}
                  value={g.selected}
                  options={g.options.map((o) => [o.term, label(o)] as const)}
                  onChange={choose}
                />
              )}
            </FilterField>
          )
        })}
        {(words || kind === 'xmSearch') && (
          <FilterField label={cn('关键词', 'Keywords')} size="query">
            <form
              className="catalogue-query"
              onSubmit={(e) => {
                e.preventDefault()
                if (query.trim()) find(query)
              }}
            >
              <ClearField
                searchIcon="search"
                maxLength={160}
                clearLabel={cn('清空搜索', 'Clear search')}
                value={query}
                change={setQuery}
                aria-label={cn('搜索喜马拉雅', 'Search Ximalaya')}
                placeholder={cn('搜索声音、专辑或主播', 'Find episodes, albums or hosts')}
              />
              <button type="submit" className="pill" disabled={busy || !query.trim()}>
                {cn('网页搜索', 'Website search')}
              </button>
            </form>
          </FilterField>
        )}
        {id && /^\d+$/.test(id) && (
          <div className="episode-tools">
            {songs.length > 1 && (
              <FilterField label={cn('单期', 'Episode')} size="wide">
                <select
                  ref={props.episodePicker}
                  data-tip={episode.title}
                  aria-label={cn('选择单期', 'Select episode')}
                  value={id}
                  onChange={(e) => select(e.target.value)}
                >
                  {songs.map((t) => (
                    <option key={t.id} value={t.resourceId}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </FilterField>
            )}
            <div className="episode-actions">
              <button
                className="pill"
                type="button"
                disabled={kind === 'xmContext' && id === term}
                onClick={() => open('xmContext', id, episode.title)}
              >
                {cn('相邻节目', 'Nearby episodes')}
              </button>
              <button
                className="pill"
                type="button"
                onClick={() => open('xmRelated', '2_' + id, episode.title)}
              >
                {cn('单期相关推荐', 'Episode recommendations')}
              </button>
            </div>
          </div>
        )}
      </div>
      {data?.latestByAlbum && (
        <small role="status">
          {cn('按专辑更新时间排列，每张专辑展示最新一期。', 'Latest episode per album, in order of album updates.')}
          {!!data.missingUpdates && cn('有 ' + data.missingUpdates + ' 张专辑暂未取得单期资料。', ' Episode details unavailable for ' + data.missingUpdates + ' albums.')}
        </small>
      )}
      {!!data?.tags?.length && (
        <div className="xm-line xm-tags">
          {data.tags.map((t) => (
            <button className="pill" type="button" key={t} onClick={() => find(t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      {data?.subjects?.map((t) => (
        <div key={t.id} className="xm-line xm-subject">
          {t.cover && (
            <button
              className="xm-poster"
              type="button"
              aria-label={cn('查看专题封面', 'View collection cover') + ' · ' + t.title}
              onClick={() => showArtwork(t.cover!, t.title)}
            >
              <img src={t.cover} loading="lazy" alt="" />
            </button>
          )}
          <strong>{t.title}</strong>
          <small>{[t.category, t.count].filter(Boolean).join(' · ')}</small>
          <button className="pill" type="button" onClick={() => find(t.title)}>
            {cn('搜索同名声音', 'Search this title')}
          </button>
        </div>
      ))}
      {partial && (
        <small role="status">
          {cn(
            '仅显示官网播放器第 ' + partial.page + ' 页的 ' + songs.length + ' 期',
            'Player window only · Page ' + partial.page + ' · ' + songs.length + ' episodes'
          )}
          {partial.count ? cn('，全辑 ' + partial.count + ' 期', ' of ' + partial.count) : ''}
          {cn('。切换排序可查看另一段，内容可能重叠。', ' · Sort orders can overlap.')}
        </small>
      )}
      {partial && (partial.previous || partial.next) && (
        <div className="xm-line">
          {partial.previous && (
            <button
              type="button"
              className="pill"
              onClick={() => open('xmWindow', partial.previous!, episode.album)}
            >
              {cn('上一页', 'Previous page')}
            </button>
          )}
          {partial.next && (
            <button
              type="button"
              className="pill"
              onClick={() => open('xmWindow', partial.next!, episode.album)}
            >
              {cn('下一页', 'Next page')}
            </button>
          )}
        </div>
      )}
      {data?.feedCount != null && (
        <small>
          {cn(
            '公开播客 · 可见 ' + data.feedCount + ' 期',
            'Public podcast · ' + data.feedCount + ' published episodes'
          )}
        </small>
      )}
      {/* The library may still show older counts after the feed expires. */}
      {data?.feedCount != null && album && (
        <button
          type="button"
          className="pill"
          onClick={() =>
            open(
              'xmFeed',
              term + '_' + (kind === 'radioDescId' ? 1 : 0),
              cn('公开播客 · 单期统计', 'Podcast · Episode stats')
            )
          }
        >
          {cn('查看单期播放量和主播', 'Show plays and hosts')}
        </button>
      )}
      {data?.hostOrder && (
        <small>
          {cn(
            '按官网返回的顺序显示。主播的两种排序可能相同。',
            'The host may return the same order for both options.'
          )}
        </small>
      )}
      {data?.comments != null && (
        <small>
          {cn('专辑评论 ', 'Album comments · ') + data.comments.toLocaleString(en ? 'en-US' : 'zh-CN')}
        </small>
      )}
      {kind === 'xmHost' && (
        <small>
          {cn(
            '仅显示官网首页摘要，完整分页请返回主播页。',
            'Preview only. Return to the host page for full lists.'
          )}
        </small>
      )}
      {(host || album || search) && (
        <div className="xm-line">
          {search && (
            <button
              type="button"
              className="pill"
              onClick={() =>
                open(
                  'xmSearch',
                  (kind === 'radio' ? 'album_' : kind === 'user' ? 'user_' : 'track_') + term.slice(0, 160),
                  term
                )
              }
            >
              {cn('切到网页搜索', 'Search website index')}
            </button>
          )}
          {host && (
            <button
              type="button"
              className="pill"
              onClick={() => open('xmHost', term, cn('主播速览', 'Host preview'))}
            >
              {cn('主播速览与推荐', 'Host preview & picks')}
            </button>
          )}
          {album && (
            <button
              type="button"
              className="pill"
              onClick={() => open('xmRelated', '1_' + term, cn('相关专辑', 'Related albums'))}
            >
              {cn('相关专辑', 'Related albums')}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
