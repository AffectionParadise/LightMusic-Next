import { ListViewport } from '../../ui/ListViewport'
import { BusyIcon } from '../../ui/BusyIcon'
import { useMemo, useRef, useState } from 'react'
import { MusicCareFile } from './MusicCareFile'
import { carePage, exclusionsPerPage, selectCareFiles, visibleGroups } from './musicCareModel'
import { useMusicCareResults, type CareTab } from './useMusicCareResults'
import { Layer } from '../../ui/Popups'
import { moveTabFocus } from '../../ui/PageTabs'
import { SlidingMark } from '../../ui/SlidingMark'
import { ListCheckbox } from '../../ui/ListCheckbox'
import { Icon } from '../../ui/Controls'
import { MusicDialog, type MusicProps } from './MusicTools'
import { type Track } from '../../../../shared/model'
import { musicCareFields as fields, musicCareItemLimit, type LocalMatch } from '../../../../shared/localLibrary'
import { type MusicFilter, matchesMusic } from '../../../../core/localMusic'
import { relatedVersions } from '../../../../core/musicCare'
import './musicCare.css'
import { EmptyState } from '../../ui/EmptyState'
import { SearchX } from 'lucide-react'
import { Grouping } from './MusicGrouping'
import { Chapters } from './MusicChapters'

type Props = MusicProps & { ids: string[]; edit: (tracks: Track[]) => void }
type Field = keyof LocalMatch
const pool = new Set<string>()
function Care({ s, music: m, en, send, open, reset, search, ids, edit }: Props) {
  const tr = (a: string, b: string) => (en ? b : a)
  const close = () => m.show('')
  const details = m.panel === 'details'
  const [tab, switchTo] = useState<CareTab>('summary')
  const { result, excluded, restoring, restore, retry } = useMusicCareResults(tab)
  const [requested, go] = useState(0)
  const [keys, choose] = useState<Field[]>(() => [...fields])
  const [checked, mark] = useState<string[]>([])
  const anchor = useRef('')
  const rows = m.source.rows
  const stats = useMemo(() => {
    const checks: [string, MusicFilter][] = [
      [tr('失效文件', 'Unavailable'), { state: 'missing' }],
      [tr('标签不全', 'Incomplete tags'), { tags: 'incomplete' }],
      [tr('无封面', 'No artwork'), { media: 'audio', cover: 'no' }],
      [tr('未找到歌词', 'No lyrics'), { lyrics: 'none' }],
      [tr('歌词未检查', 'Lyrics unchecked'), { tags: 'unchecked' }],
      [tr('在线补全', 'Online additions'), { tags: 'matched' }]
    ]
    return checks.map(([name, f]) => ({
      name,
      f,
      count: rows.reduce((n, { t }) => n + Number(matchesMusic(t, f, pool, pool)), 0)
    }))
  }, [rows, en])
  const refs = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const l of s.lists)
      if (l.id !== 'local')
        for (const id of new Set(l.ids)) {
          const titles = map.get(id) ?? []
          titles.push(l.title)
          map.set(id, titles)
        }
    return map
  }, [s.lists])
  const local = useMemo(() => new Set(rows.map(({ t }) => t.id)), [rows])
  const groups = useMemo(() => {
    if (tab === 'similar') return relatedVersions(rows)
    return tab === 'copies' && result ? visibleGroups(result.groups, local) : []
  }, [rows, local, tab, result])
  const names = en ? ['Title', 'Artist', 'Album', 'Artwork'] : ['曲名', '歌手', '专辑', '封面']
  const tracks = details ? ids.filter(id => local.has(id)).map(id => s.tracks[id]).filter(Boolean) : []
  const ignoredPages = Math.ceil((excluded?.length ?? 0) / exclusionsPerPage)
  const page = carePage(requested, details ? tracks.length : tab === 'ignored' ? ignoredPages : groups.length)
  const t = tracks[page]
  const group = groups[page] ?? []
  const members = new Set(group)
  const selected = details ? tracks.map(track => track.id) : checked.filter(id => members.has(id))
  const picked = new Set(selected)
  const editable = tracks.filter(track => !track.source && !track.video)
  const retryButton = (
    <button className="pill" onClick={retry}>
      <Icon name="refresh" size={15} />
      {tr('数据变化或读取失败，重试', 'Library changed or read failed. Retry')}
    </button>
  )
  const ignore = (
    <button
      className="pill music-caution"
      disabled={!selected.length || selected.length > musicCareItemLimit}
      onClick={() => {
        close()
        send({ type: 'musicCare', action: 'ignore', items: selected })
      }}
    >
      <Icon name="ignoreTrack" size={15} />
      {tr('移除并忽略', 'Remove and ignore')} · {selected.length}
    </button>
  )
  const pager = (total: number) => (
    <div className="music-pager">
      <button
        disabled={!page}
        onClick={() => {
          go(page - 1)
          mark([])
        }}
      >
        <Icon name="pagePrevious" size={15} />
        {tr('上一页', 'Previous')}
      </button>
      <span>
        {page + 1} / {total}
      </span>
      <button
        disabled={page + 1 >= total}
        onClick={() => {
          go(page + 1)
          mark([])
        }}
      >
        <Icon name="pageNext" size={15} />
        {tr('下一页', 'Next')}
      </button>
    </div>
  )
  const labels = {
    sidecar: tr('同名文件', 'Sidecar'),
    embedded: tr('内嵌', 'Embedded'),
    both: tr('内嵌和同名文件', 'Embedded and sidecar'),
    none: tr('未找到', 'None')
  }
  const art = {
    folder: tr('目录封面', 'Folder'),
    file: tr('同名图片', 'Same name'),
    embedded: tr('内嵌', 'Embedded'),
    online: tr('在线', 'Online'),
    manual: tr('手动指定','Manual')
  }
  function selectFile(id: string, shift: boolean, add: boolean, origin?: string) {
    const next = selectCareFiles(group, selected, anchor.current, id, shift, add, origin)
    if (!next) return
    anchor.current = next.anchor
    mark(next.selected)
  }
  function file(t: Track, compare = false) {
    return (
      <MusicCareFile
        key={t.id} t={t} en={en} links={refs.get(t.id) ?? []} send={send}
        selection={compare ? { group, picked, mark, anchor, selectFile } : undefined}
      />
    )
  }
  return (
    <MusicDialog
      title={details ? tr('音乐资料与维护', 'Details and library care') : tr('曲库维护', 'Library care')}
      close={close}
      en={en}
      cls="music-care"
    >
      <ListViewport en={en} className="music-body">
        {details ? (
          t ? (
            <>
              {file(t)}
              {tracks.length > 1 && pager(tracks.length)}
              <dl>
                {[
                  [tr('歌手 / 专辑', 'Artist / Album'), [t.artist, t.album].filter(Boolean).join(' / ')],
                  [tr('年份 / 流派', 'Year / Genre'), [t.year, t.genre].filter(Boolean).join(' / ')],
                  [tr('碟号 / 音轨', 'Disc / Track'), [t.discNo || '—', t.trackNo || '—'].join(' / ')],
                  [
                    tr('本地歌词', 'Local lyrics'),
                    t.lyricKind ? labels[t.lyricKind] : tr('未检查', 'Unchecked')
                  ],
                  [tr('封面来源', 'Artwork'), t.coverSource ? art[t.coverSource] : undefined],
                  [tr('入库时间', 'Added'), t.addedAt ? new Date(t.addedAt).toLocaleString() : undefined],
                  [
                    'ReplayGain',
                    [t.replayGain, t.albumGain].map((v) => (v == null ? '—' : v + ' dB')).join(' / ')
                  ],
                  [
                    tr('在线补全', 'Online additions'),
                    t.matchedFields?.map((k) => names[fields.indexOf(k)]).join(' · ')
                  ]
                ].map(([key, value]) => (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd>{value || '—'}</dd>
                  </div>
                ))}
              </dl>
              {!!t.chapterCount && <Chapters key={t.id} t={t} en={en} send={send} />}
              <div className="music-ops">
                <button
                  className="pill"
                  onClick={() => open('settings:playback')}
                >
                  <Icon name="playbackSettings" size={15} />
                  {tr('衔接与响度', 'Transitions and gain')}
                </button>
                <button
                  className="pill"
                  onClick={() => open('settings:engine')}
                >
                  <Icon name="signalPath" size={15} />
                  {tr('音频信号链路', 'Audio signal path')}
                </button>
                <button
                  className="pill"
                  disabled={!editable.length}
                  onClick={() => edit(editable)}
                >
                  <Icon name="editTags" size={15} />
                  {tr('编辑文件标签', 'Edit file tags')}
                </button>
              </div>
              <Grouping tracks={tracks} music={m} send={send} en={en} />
              <h3>
                {tr('补全或还原选中曲目的资料', 'Look up or restore selected fields')} · {tracks.length}
              </h3>
              <small>
                {tr(
                  '仅更新曲库。联网前会再次确认，文件标签不受影响。',
                  'Library only. Confirm before going online. File tags stay unchanged.'
                )}
              </small>
              <div className="music-ops music-checks">
                {fields.map((k, i) => (
                  <label key={k}>
                    <ListCheckbox
                      checked={keys.includes(k)}
                      toggle={(next) => choose(next ? [...keys, k] : keys.filter((v) => v !== k))}
                    />
                    {names[i]}
                  </label>
                ))}
              </div>
              <div className="music-ops">
                {(['restore', 'fill'] as const).map((action) => (
                  <button
                    className="pill"
                    key={action}
                    disabled={
                      !keys.length ||
                      selected.length > musicCareItemLimit ||
                      (action === 'restore' &&
                        !tracks.some((row) => row.matchedFields?.some((v) => keys.includes(v))))
                    }
                    onClick={() => {
                      close()
                      send({ type: 'musicCare', action, items: selected, fields: keys })
                    }}
                  >
                    <Icon name={action === 'fill' ? 'fieldLookup' : 'fieldRestore'} size={15} />
                    {action === 'fill' ? tr('联网补全', 'Look up') : tr('还原所选字段', 'Restore fields')}
                  </button>
                ))}
              </div>
            </>
          ) : (
            tr('所选曲目已变化', 'Selection changed')
          )
        ) : (
          <>
            <div
              className="page-tabs music-care-tabs"
              role="group"
              aria-label={tr('维护项目', 'Maintenance tasks')}
              onKeyDown={moveTabFocus}
            >
              <SlidingMark />
              {(['summary', 'copies', 'similar', 'ignored'] as const).map((id, i) => (
                <button
                  key={id}
                  aria-pressed={tab === id}
                  onClick={() => {
                    switchTo(id)
                    mark([])
                    go(0)
                  }}
                >
                  <Icon name={({ summary: 'libraryCare', copies: 'listCopies', similar: 'compareTracks', ignored: 'ignoreTrack' } as const)[id]} size={15} />
                  {
                    (en
                      ? ['Overview', 'Identical files', 'Versions', 'Ignored']
                      : ['概览', '相同文件', '同歌版本', '已忽略'])[i]
                  }
                </button>
              ))}
            </div>
            {tab === 'summary' ? (
              <>
                <div className="music-health">
                  {stats.map(({ name, count, f }) => (
                    <button
                      key={name}
                      disabled={!count}
                      onClick={() => {
                        close()
                        m.activate(undefined)
                        search('')
                        m.switchView('songs')
                        m.pick(undefined)
                        m.setConditions(f)
                        reset()
                      }}
                    >
                      <span>{name}</span>
                      <strong>{count}</strong>
                    </button>
                  ))}
                </div>
                <small>
                  {tr(
                    '按最近一次读取的资料统计。点击数字查看曲目，选中后可编辑标签或补全资料。文件失效时先检查磁盘连接，再尝试重新关联。',
                    'Counts use the last scan. Open a group to edit tags or fill gaps. Check your drives before relinking files.'
                  )}
                </small>
              </>
            ) : tab === 'ignored' ? (
              <>
                <small>
                  {tr(
                    '取消忽略后，重新扫描原目录即可收录。',
                    'Rescan the original folder after restoring a file.'
                  )}
                </small>
                {excluded === undefined && <p role="status"><BusyIcon />{tr('正在读取', 'Loading')}</p>}
                {excluded === null && retryButton}
                {excluded?.slice(page * exclusionsPerPage, (page + 1) * exclusionsPerPage).map(([id, label]) => (
                  <div key={id} className="music-file">
                    <div>{label}</div>
                    <button
                      className="pill"
                      disabled={restoring}
                      onClick={(e) => {
                        e.currentTarget.closest<HTMLElement>('[role=dialog]')?.focus()
                        void restore(id)
                      }}
                    >
                      <Icon name="restoreTrack" size={15} />
                      {tr('取消忽略', 'Restore')}
                    </button>
                  </div>
                ))}
                {ignoredPages > 1 && pager(ignoredPages)}
                {excluded?.length === 0 && (
                  <EmptyState
                    compact
                    title={tr('没有忽略文件', 'No exclusions')}
                    description={tr('被忽略的文件会显示在这里。', 'Ignored files will appear here.')}
                  />
                )}
              </>
            ) : (
              <>
                <small>
                  {tab === 'copies'
                    ? tr(
                        '先按大小与抽样指纹筛选，再比对完整文件。未读取或已变化的文件不参与判断。',
                        'Full-file comparison of size and fingerprint matches. Changed or unreadable files are skipped.'
                      )
                    : tr(
                        '按歌手和曲名归组。现场版、重制版和不同音质可能属于不同收藏，建议试听后再决定。',
                        'Grouped by artist and title. Listen before removing live, remastered or alternate versions.'
                      )}
                </small>
                {tab === 'copies' && result && result.skipped > 0 && (
                  <p>
                    {tr('跳过', 'Skipped')} · {result.skipped}
                  </p>
                )}
                {tab === 'copies' && result === undefined ? (
                  <p role="status"><BusyIcon />{tr('正在比对，关闭窗口可取消', 'Comparing files. Close to cancel.')}</p>
                ) : result === null && tab === 'copies' ? (
                  retryButton
                ) : groups.length ? (
                  <>
                    {groups.length > 1 && pager(groups.length)}
                    {group.map((id) => s.tracks[id] && file(s.tracks[id], true))}
                  </>
                ) : (
                  <EmptyState
                    compact
                    icon={SearchX}
                    title={tr('未发现可比较的分组', 'No matching groups')}
                    description={tr('当前资料库没有可比较的重复分组。', 'There are no duplicate groups to compare in this library.')}
                  />
                )}
              </>
            )}
          </>
        )}
      </ListViewport>
      <div className="music-end">
        {!details && tab === 'summary' ? (
          <>
            <button
              className="pill"
              onClick={() => open('settings:local')}
            >
              <Icon name="librarySettings" size={16} />
              {tr('目录与扫描', 'Folders and scans')}
            </button>
            <button
              className="pill primary"
              onClick={() => {
                close()
                send({ type: 'checkFiles', list: 'local' })
              }}
            >
              <Icon name="checkFiles" size={16} />
              {tr('检查并关联文件', 'Check and relink')}
            </button>
          </>
        ) : details || tab !== 'ignored' ? (
          ignore
        ) : null}
        <button className="pill" onClick={close}>
          <Icon name="close" size={15} />
          {tr('关闭', 'Close')}
        </button>
      </div>
    </MusicDialog>
  )
}
export function MusicCarePanel(props: Props) {
  return (
    <Layer portal>
      {['care', 'details'].includes(props.music.panel) && <Care key={props.music.panel} {...props} />}
    </Layer>
  )
}
