import { ListViewport } from '../../ui/ListViewport'
import { BusyIcon } from '../../ui/BusyIcon'
import { useEffect, useMemo, useRef, useState } from 'react'
import { listPrimary, rowDestination } from '../../ui/listKeys'
import { isRowContent } from '../../ui/rowActions'
import { selectedTextIn } from '../../ui/textSelection'
import { Layer, MenuButton } from '../../ui/Popups'
import { ClearField } from '../../ui/Inputs'
import { moveTabFocus } from '../../ui/PageTabs'
import { SlidingMark } from '../../ui/SlidingMark'
import { ListCheckbox } from '../../ui/ListCheckbox'
import { Icon, Segments } from '../../ui/Controls'
import { Btn } from '../../ui/Btn'
import { MusicDialog, type MusicProps } from './MusicTools'
import { type Track, duration, timestamp } from '../../../../shared/model'
import type { LocalMatch } from '../../../../shared/localLibrary'
import { type MusicFilter, matchesMusic, musicBytes } from '../../../../core/localMusic'
import { relatedVersions } from '../../../../core/musicCare'
import './musicCare.css'

function Chapters({ t, en, send }: { t: Track; en: boolean; send: MusicProps['send'] }) {
  const [marks, setMarks] = useState<{ time: number; label: string }[]>([])
  useEffect(() => {
    let current = true
    void window.light
      .send({ type: 'musicChapters', id: t.id })
      .then((result) => {
        if (current) setMarks(JSON.parse(result))
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [t.id, t.chapterCount])
  return (
    <details className="music-marks">
      <summary>
        {en ? 'Chapters' : '章节播放'} · {t.chapterCount}
      </summary>
      {marks.map(({ time, label }, i) => (
        <button
          key={i}
          disabled={!!t.missing || time >= t.duration}
          onClick={() => send({ type: 'play', ids: [t.id], position: time })}
        >
          <Icon name="play" />
          {timestamp(time)} · {label}
        </button>
      ))}
    </details>
  )
}
type Props = MusicProps & { ids: string[]; edit: (tracks: Track[]) => void }
function Grouping({ tracks, music, send, en }: Pick<Props, 'music' | 'send' | 'en'> & { tracks: Track[] }) {
  const tr = (a: string, b: string) => en ? b : a
  const [by, setBy] = useState<'album' | 'artist'>('album')
  const [name, setName] = useState('')
  const groups = useMemo(() => {
    const known = new Map<string, { name: string; count: number; example: string }>()
    for (const { t } of music.source.rows) {
      const group = t.libraryGroup?.[by]
      if (!group) continue
      const existing = known.get(group.id)
      if (existing) existing.count++
      else known.set(group.id, { name: group.name, count: 1, example: t.title })
    }
    return [...known].sort((a, b) => a[1].name.localeCompare(b[1].name))
  }, [music.source.rows, by])
  if (!tracks.length || tracks.length > 20000 || tracks.some(t => t.source || t.video)) return null
  const first = tracks[0].libraryGroup?.[by]
  const current = first && tracks.every(t => t.libraryGroup?.[by]?.id === first.id) ? first : undefined
  function apply(target?: string, name?: string) {
    music.show('')
    send({ type: 'musicCare', action: 'group', by, items: tracks.map(t => t.id), target, name })
  }
  const title = tr('曲库分组', 'Library grouping')
  const trimmed = name.trim()
  return <>
    <h3>{title} · {tracks.length}</h3>
    <small>{tr(
      '新建可拆分同名项，加入已有分组可合并不同署名。只调整专辑或第一位歌手的归属，保留文件标签和其他合作者。',
      'Create a group to separate namesakes, or join an existing group to merge aliases. File tags and other credited artists stay unchanged.'
    )}</small>
    <div className="music-ops">
      <Segments label={title} items={[tr('专辑', 'Album'), tr('主歌手', 'Primary artist')]}
        value={by === 'album' ? 0 : 1} change={i => { setBy(i ? 'artist' : 'album'); setName('') }} />
      <ClearField aria-label={tr('分组名称', 'Group name')} placeholder={tr('分组名称', 'Group name')}
        maxLength={100} value={name} change={setName} clearLabel={tr('清除名称', 'Clear name')} />
    </div>
    <small>{tr('当前归属', 'Current group')} · {current?.name ?? (tracks.some(t => t.libraryGroup?.[by])
      ? tr('多个分组', 'Multiple groups') : tr('按标签', 'From tags'))}</small>
    <div className="music-ops">
      <button className="pill" disabled={!trimmed} onClick={() => apply(undefined, trimmed)}>
        {tr('新建并移入', 'Move to new group')}
      </button>
      <MenuButton cls="pill" title={tr('加入已有分组', 'Join existing group')} disabled={!groups.length}
        content={groups.map(([id, group]) => (
          <button role="menuitem" key={id} disabled={current?.id === id} onClick={() => apply(id)}
            data-tip={group.name + ' · ' + group.example}>{group.name} · {group.count} · {group.example}</button>
        ))}>{tr('加入已有分组', 'Join existing group')}</MenuButton>
      <button className="pill" disabled={!current || !trimmed || current.name === trimmed}
        onClick={() => apply(current?.id, trimmed)}>{tr('整组改名', 'Rename group')}</button>
      <button className="pill" disabled={!tracks.some(t => t.libraryGroup?.[by])} onClick={() => apply()}>
        {tr('恢复按标签分组', 'Use original tags')}
      </button>
    </div>
  </>
}
type Field = keyof LocalMatch
const fields: Field[] = ['title', 'artist', 'album', 'cover']
const pool = new Set<string>()
function quality(t: Track) {
  return [
    t.format,
    t.sampleRate && t.sampleRate / 1000 + ' kHz',
    t.bitDepth && t.bitDepth + ' bit',
    t.bitrate && Math.round(t.bitrate / 1000) + ' kbps',
    duration(t.duration),
    t.bytes && musicBytes(t.bytes)
  ]
    .filter(Boolean)
    .join(' · ')
}
function Care({ s, music: m, en, send, open, reset, search, ids, edit }: Props) {
  const tr = (a: string, b: string) => (en ? b : a)
  const close = () => m.show('')
  const details = m.panel === 'details'
  const [tab, switchTo] = useState<'summary' | 'copies' | 'similar' | 'ignored'>('summary')
  const [result, setResult] = useState<{ groups: string[][]; skipped: number } | null>()
  const [excluded, setExcluded] = useState<[string, string][]>()
  const [page, go] = useState(0)
  const [keys, choose] = useState<Field[]>(fields)
  const [checked, mark] = useState<string[]>([])
  const anchor = useRef('')
  const [reload, update] = useState(0)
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
  const similar = useMemo(() => (tab === 'similar' ? relatedVersions(rows) : []), [rows, tab])
  useEffect(() => {
    if (tab !== 'copies' && tab !== 'ignored') return
    let live = true
    setResult(undefined)
    setExcluded(undefined)
    void window.light
      .send({ type: 'musicCare', action: tab === 'copies' ? 'compare' : 'ignored' })
      .then((value) => {
        if (!live) return
        if (tab === 'ignored') setExcluded(JSON.parse(value))
        else setResult(value ? JSON.parse(value) : null)
      })
      .catch(() => {
        if (live) setResult(null)
      })
    return () => {
      live = false
      if (tab === 'copies') void window.light.send({ type: 'musicCare', action: 'cancel' })
    }
  }, [tab, reload])
  const names = en ? ['Title', 'Artist', 'Album', 'Artwork'] : ['曲名', '歌手', '专辑', '封面']
  const tracks = ids.map((id) => s.tracks[id]).filter(Boolean)
  const t = tracks[Math.min(page, tracks.length - 1)]
  const groups = tab === 'similar' ? similar : (result?.groups ?? [])
  const group = groups[page] || []
  const selected = details ? ids : checked.filter((id) => group.includes(id))
  const ignore = (
    <button
      className="pill music-caution"
      disabled={!selected.length || selected.length > 20000}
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
  const issues = {
    missing: tr('路径不存在', 'Not found'),
    denied: tr('没有访问权限', 'Access denied'),
    offline: tr('设备不可用', 'Device unavailable'),
    other: tr('无法访问', 'Unavailable')
  }
  function selectFile(id: string, shift: boolean, add: boolean) {
    const start = shift && selected.length ? group.indexOf(anchor.current) : -1
    if (start >= 0) {
      const end = group.indexOf(id)
      const range = group.slice(Math.min(start, end), Math.max(start, end) + 1)
      mark(add ? [...new Set([...selected, ...range])] : range)
    } else {
      anchor.current = id
      mark(!add ? [id] : selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id])
    }
  }
  function file(t: Track, compare = false) {
    const links = refs.get(t.id) ?? []
    return (
      <div
        className="music-file"
        key={t.id}
        onClick={compare ? (e) => {
          if (!isRowContent(e) || selectedTextIn(e)) return
          e.currentTarget.querySelector('input')?.focus({ preventScroll: true })
          selectFile(t.id, e.shiftKey, e.ctrlKey || e.metaKey)
        } : undefined}
        onKeyDown={compare ? (e) => {
          if (!(e.target instanceof HTMLInputElement) || e.nativeEvent.isComposing || e.keyCode === 229) return
          const key = e.key.toLowerCase()
          if (listPrimary(e.nativeEvent) && (key === 'a' || key === 'i')) {
            const picked = new Set(selected)
            if (!e.repeat) mark(key === 'a' ? group : group.filter((id) => !picked.has(id)))
          } else if (e.key === 'Escape' && selected.length) mark([])
          else {
            if (e.ctrlKey || e.metaKey || e.altKey) return
            const to = rowDestination(e.key, group.indexOf(t.id), group.length)
            if (to === undefined) return
            if (e.shiftKey) {
              if (!selected.length) anchor.current = t.id
              const start = group.indexOf(anchor.current)
              mark(group.slice(Math.min(start, to), Math.max(start, to) + 1))
            } else anchor.current = group[to]
            e.currentTarget.parentElement?.querySelectorAll<HTMLInputElement>('.music-file input[data-multi]')[to]?.focus()
          }
          e.preventDefault()
          e.stopPropagation()
        } : undefined}
      >
        {compare && (
          <ListCheckbox
            title={t.filename || t.title}
            checked={selected.includes(t.id)}
            toggle={(_, shift) => selectFile(t.id, shift, true)}
          />
        )}
        <div>
          <strong>{t.title}</strong>
          <small>{[t.folder, t.filename].filter(Boolean).join(' / ')}</small>
          <small>{quality(t)}</small>
          {t.missing && <small>{issues[t.unavailable ?? 'other']}</small>}
          <small>
            {tr('其他歌单', 'Other playlists')} · {links.length} {links.join('、')}
          </small>
        </div>
        <Btn
          title={tr('播放此曲', 'Play this track')}
          disabled={!!t.missing}
          click={() => send({ type: 'play', ids: [t.id] })}
        >
          <Icon name="playSolid" />
        </Btn>
        <Btn title={tr('打开文件位置', 'Show in folder')} click={() => send({ type: 'reveal', id: t.id })}>
          <Icon name="locateFile" />
        </Btn>
      </div>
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
                  onClick={() => {
                    close()
                    open('settings:playback')
                  }}
                >
                  <Icon name="playbackSettings" size={15} />
                  {tr('衔接与响度', 'Transitions and gain')}
                </button>
                <button
                  className="pill"
                  onClick={() => {
                    close()
                    open('settings:engine')
                  }}
                >
                  <Icon name="signalPath" size={15} />
                  {tr('音频信号链路', 'Audio signal path')}
                </button>
                <button
                  className="pill"
                  disabled={!tracks.some((v) => !v.source && !v.video)}
                  onClick={() => {
                    close()
                    edit(tracks.filter((v) => !v.source && !v.video))
                  }}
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
                      ids.length > 20000 ||
                      (action === 'restore' &&
                        !tracks.some((row) => row.matchedFields?.some((v) => keys.includes(v))))
                    }
                    onClick={() => {
                      close()
                      send({ type: 'musicCare', action, items: ids, fields: keys })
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
                {excluded?.slice(page * 30, page * 30 + 30).map(([id, label]) => (
                  <div key={id} className="music-file">
                    <div>{label}</div>
                    <button
                      className="pill"
                      onClick={async (e) => {
                        e.currentTarget.closest<HTMLElement>('[role=dialog]')?.focus()
                        await window.light.send({ type: 'musicCare', action: 'unignore', items: [id] })
                        go(0)
                        update((v) => v + 1)
                      }}
                    >
                      <Icon name="restoreTrack" size={15} />
                      {tr('取消忽略', 'Restore')}
                    </button>
                  </div>
                ))}
                {excluded && excluded.length > 30 && pager(Math.ceil(excluded.length / 30))}
                {excluded?.length === 0 && <p>{tr('没有忽略文件', 'No exclusions')}</p>}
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
                  <button className="pill" onClick={() => update((v) => v + 1)}>
                    <Icon name="refresh" size={15} />
                    {tr('数据变化或读取失败，重试', 'Library changed or read failed. Retry')}
                  </button>
                ) : groups.length ? (
                  <>
                    {groups.length > 1 && pager(groups.length)}
                    {group.map((id) => s.tracks[id] && file(s.tracks[id], true))}
                  </>
                ) : (
                  <p>{tr('未发现可比较的分组', 'No matching groups')}</p>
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
              onClick={() => {
                close()
                open('settings:local')
              }}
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
