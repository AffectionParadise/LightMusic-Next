import { BusyIcon } from '../../ui/BusyIcon'
import { useItemMenu } from '../../ui/useItemMenu'
import { useEffect, useState, type ReactNode } from 'react'
import {
  ChevronDown,
  Folder,
  FolderMinus,
  FolderSync,
  FolderX,
  Library,
  ListFilter,
  Square
} from 'lucide-react'
import type { Command, Prefs, State } from '../../../../shared/model'
import {
  matchFields,
  ruleLimit,
  type LocalCommand,
  type LocalReport,
  type FolderView
} from '../../../../shared/localLibrary'
import { Icon, SegmentSetting } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { SettingExplanation, SettingRow } from './SettingExplanation'
import type { SettingSection } from './SettingsPanel'
import { OrderEditor } from './PlayerChoices'
import { IgnoreFiles } from './IgnoreFiles'
import './localLibrary.css'

type Action = LocalCommand | Extract<Command, { type: 'catalogRoots' }>
type Store = ReturnType<typeof useLocalSettings>
type Parts = { store: Store; en: boolean }
type Controls = {
  check: (key: keyof Prefs, title: string) => ReactNode
  range: (key: keyof Prefs, title: string, low: number, high: number) => ReactNode
  set: (patch: Partial<Prefs>) => void
}

export function useLocalSettings(enabled: boolean, s: State, en: boolean) {
  const [report, show] = useState<LocalReport>()
  const [failure, failed] = useState(false)
  const [revision, update] = useState(0)
  const [busy, mark] = useState<string>()
  const [notice, notify] = useState<{ key: string; message: string }>()
  const [drafts, edit] = useState<Record<string, string>>({})
  const prefs = s.prefs
  const roots = s.catalogRoots
  const ids = roots.map((r) => r.id).join(',')
  useEffect(() => {
    const keep = new Set(ids.split(','))
    edit((prev) =>
      Object.keys(prev).some((id) => !keep.has(id))
        ? Object.fromEntries(Object.entries(prev).filter(([id]) => keep.has(id)))
        : prev
    )
  }, [ids])
  const fields = matchFields.map((k) => Number(prefs[k])).join('')
  const refresh = () => update((n) => n + 1)
  useEffect(() => {
    if (!enabled) {
      show(undefined)
      notify(undefined)
      return
    }
    let current = true
    let timer: number | undefined
    let last = ''
    const poll = async () => {
      try {
        const raw = await window.light.send({ type: 'librarySettings', action: 'status' })
        if (!current) return
        const data: LocalReport = JSON.parse(raw)
        if (!data?.folders || !data.matching) throw Error('Unavailable')
        if (raw !== last) {
          show(data)
          last = raw
        }
        failed(false)
        const matching = data.matching.state === 'running'
        if (matching || Object.values(data.folders).some((x) => x.watch))
          timer = window.setTimeout(poll, matching ? 700 : 2400)
      } catch {
        if (current) failed(true)
      }
    }
    void poll()
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [enabled, revision, fields, ids])
  async function run(key: string, cmd: Action) {
    if (busy) return
    mark(key)
    notify(undefined)
    try {
      const message = await window.light.send(cmd)
      notify(message ? { key, message } : undefined)
    } catch {
      notify({
        key,
        message: en ? 'Operation failed. Check permissions and retry.' : '操作失败，请检查权限后重试。'
      })
    } finally {
      mark(undefined)
      refresh()
    }
  }
  function feedback(key: string) {
    return (
      <Reveal>
        {notice?.key === key && (
          <p className="library-feedback" role="status">
            {notice.message}
          </p>
        )}
      </Reveal>
    )
  }
  return {
    report,
    roots,
    prefs,
    busy,
    run,
    refresh,
    failure,
    feedback,
    drafts,
    edit
  }
}

function FolderCard({ id, name, view, store, en }: Parts & { id: string; name: string; view: FolderView }) {
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const { run, busy, feedback, edit, drafts } = store
  const menu = useItemMenu()
  const [open, expand] = useState(false)
  const text = drafts[id] ?? view.rules
  const dirty = text !== view.rules
  const { last, state } = view
  const states = {
    off: tr('仅手动', 'Manual'),
    starting: tr('连接中', 'Connecting'),
    watching: tr('监听中', 'Watching'),
    scanning: tr('扫描中', 'Scanning'),
    error: tr('监听失败', 'Watch failed'),
    offline: tr('目录离线', 'Offline')
  }
  const scan = () => void run(id, { type: 'catalogRoots', action: 'scan', id })
  const setText = (value: string) => edit((current) => ({ ...current, [id]: value }))
  const forget = () => void run(id, { type: 'catalogRoots', action: 'remove', id })
  const rules = tr('忽略规则', 'Ignore rules')
  return (
    <article className="library-folder" aria-label={name} {...menu.bind(id)}>
      {menu.render(id, name, () => (
        <>
          <button role="menuitem" onClick={() => expand(!open)}>
            <ListFilter /><span>{open ? tr('收起忽略规则', 'Hide ignore rules') : rules}</span>
          </button>
          <button role="menuitem" disabled={!!busy} onClick={scan}>
            <FolderSync /><span>{tr('复扫', 'Rescan')}</span>
          </button>
          <hr />
          <button role="menuitem" className="recycle" disabled={!!busy} onClick={forget}>
            <FolderMinus /><span>{tr('移除目录', 'Forget')}</span>
          </button>
        </>
      ))}
      <div className="library-folder-head">
        <Folder size={19} aria-hidden />
        <strong>{name}</strong>
        <span className="library-state" data-state={state}>
          {(state === 'starting' || state === 'scanning') && <BusyIcon size={13} />}{states[state]}
        </span>
        <label className="library-watch">
          <input
            type="checkbox"
            aria-label={tr('监听目录 ', 'Watch ') + name}
            checked={view.watch}
            disabled={!!busy}
            onChange={(e) => void run(id, { type: 'catalogWatch', id, enabled: e.target.checked })}
          />
        </label>
      </div>
      {view.scan && <p className="library-last">
        {view.scan.recursive?tr('包含子目录','Recursive'):tr('仅本层','Top folder only')} · {view.scan.minimum}s
        {view.scan.audioOnly&&tr(' · 仅音频',' · Audio only')} <button className="link" disabled={!!busy} onClick={()=>void run(id,{type:'catalogDefaults',id})}><Icon name="globalScan" size={15} />{tr('改用全局扫描条件','Use global scan settings')}</button>
      </p>}
      <p className="library-last">
        {last
          ? new Date(last.checked).toLocaleString(en ? 'en-US' : 'zh-CN', {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit'
            }) +
            tr(
              ' · 发现 ' + last.scanned + ' 个媒体文件 · 忽略 ' + last.ignored + ' 项',
              ' · ' + last.scanned + ' media files · ' + last.ignored + ' ignored'
            ) +
            (last.unreadable
              ? tr(' · ' + last.unreadable + ' 项读取失败', ' · ' + last.unreadable + ' unreadable')
              : '')
          : tr('本次运行尚未扫描', 'No scan this session')}
      </p>
      <div className="library-buttons">
        <button
          type="button"
          className="pill library-rules-button"
          aria-expanded={open}
          aria-controls={'rules-' + id}
          onClick={() => expand(!open)}
        >
          <ListFilter size={15} aria-hidden />
          {rules}
          {dirty ? ' *' : ''}
          <ChevronDown size={13} aria-hidden />
        </button>
        <button type="button" className="pill" disabled={!!busy} onClick={scan}>
          <FolderSync size={15} aria-hidden />
          {tr('复扫', 'Rescan')}
        </button>
        <button
          type="button"
          className="pill"
          disabled={!!busy}
          onClick={forget}
        >
          <FolderMinus size={15} aria-hidden />
          {tr('移除目录', 'Forget')}
        </button>
      </div>
      <div id={'rules-' + id}>
        <Reveal>
          {open && (
            <div className="library-editor">
              <SettingExplanation pref="catalogRules" title={rules} en={en} />
              <p>
                {tr(
                  '每行一条，保存在轻音中。示例可忽略录音目录和所有 WAV 文件。',
                  'One pattern per line, saved in LightMusic. The example skips recordings and all WAV files.'
                )}
              </p>
              <textarea
                aria-label={rules + ' · ' + name}
                spellCheck={false}
                placeholder={'Recordings/\n*.wav'}
                maxLength={ruleLimit}
                value={text}
                onChange={(e) => setText(e.currentTarget.value)}
              />
              <div className="library-buttons">
                <small>
                  {text.length} / {ruleLimit}
                </small>
                <button
                  type="button"
                  className="pill"
                  disabled={!dirty || !!busy}
                  onClick={() => setText(view.rules)}
                >
                  <Icon name="rulesUndo" size={15} />
                  {tr('撤销编辑', 'Discard edits')}
                </button>
                <button
                  type="button"
                  className="pill primary"
                  disabled={!dirty || !!busy}
                  onClick={() => void run(id, { type: 'catalogRules', id, rules: text })}
                >
                  <Icon name="rulesSave" size={14} />
                  {tr('保存规则', 'Save rules')}
                </button>
              </div>
              <p>
                {tr(
                  '扫描时还会读取各级目录的 .foliaignore，保留已入库歌曲和原文件。',
                  'Scans also read .foliaignore files at each level. Existing tracks and files are kept.'
                )}
              </p>
              <IgnoreFiles id={id} files={last?.files??[]} en={en} refresh={store.refresh} />
              <SettingExplanation
                pref="catalogIgnore"
                en={en}
                title={tr('已忽略子目录', 'Ignored subfolders')}
                action={
                  <button
                    type="button"
                    className="pill"
                    disabled={!!busy}
                    onClick={() => void run(id, { type: 'catalogIgnore', id })}
                  >
                    <FolderX size={14} aria-hidden />
                    {tr('忽略子目录', 'Exclude folder')}
                  </button>
                }
              />
              {view.ignored.map((folder) => (
                <div key={folder} className="library-excluded">
                  <span>{folder}</span>
                  <button
                    type="button"
                    className="pill"
                    disabled={!!busy}
                    onClick={() => void run(id, { type: 'catalogIgnore', id, restore: folder })}
                  >
                    <Icon name="restoreFolder" size={14} />
                    {tr('恢复', 'Restore')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </Reveal>
      </div>
      {feedback(id)}
    </article>
  )
}

function Folders({ store, en, check, range }: Parts & Pick<Controls, 'check' | 'range'>) {
  const { report, roots, run, busy, feedback, failure, refresh } = store
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const watched = roots.filter(({ id }) => report?.folders[id]?.watch).length
  const watching = watched > 0 && watched === roots.length
  return (
    <>
      <div className="library-overview">
        <Library size={22} aria-hidden />
        <div>
          <strong>
            {report ? report.tracks.toLocaleString(en ? 'en-US' : 'zh-CN') : '—'}{' '}
            {tr('首本地音频', report?.tracks === 1 ? 'local track' : 'local tracks')}
          </strong>
          <p>
            {tr(
              roots.length + ' 个目录 · ' + watched + ' 个已启用监听',
              roots.length + ' folders · ' + watched + ' enabled for monitoring'
            )}
          </p>
        </div>
        <button
          type="button"
          className="pill primary"
          disabled={!!busy}
          onClick={() => void run('roots', { type: 'catalogRoots', action: 'add' })}
        >
          <Icon name="watchFolder" size={15} />
          {tr('登记目录', 'Add folder')}
        </button>
      </div>
      {failure && (
        <div className="library-buttons" role="alert">
          {tr('无法读取目录状态', 'Could not read folder status')}
          <button type="button" className="pill" onClick={refresh}>
            <Icon name="refresh" size={15} />
            {tr('重试', 'Retry')}
          </button>
        </div>
      )}
      {feedback('roots')}
      {check('recursive', tr('扫描子文件夹', 'Scan subfolders'))}
      {range('minimum', tr('最短时长（秒）', 'Minimum seconds'), 0, 600)}
      <SettingRow pref="catalogWatch" title={tr('监听全部目录', 'Watch all folders')} en={en}>
        <input
          type="checkbox"
          checked={watching}
          disabled={!report || !roots.length || !!busy}
          onChange={(e) => void run('roots', { type: 'catalogWatch', enabled: e.target.checked })}
        />
      </SettingRow>
      <p>
        {roots.length
          ? tr(
              '复扫会预览新增曲目。开启监听后自动更新，移除目录或设备离线时仍保留已收录歌曲。',
              'Review new songs before a manual rescan is applied. Watched folders update automatically. Offline or forgotten folders keep their songs.'
            )
          : tr(
              '先登记音乐目录，再选择复扫或开启监听。可为每个目录单独设置忽略规则。',
              'Add a music folder, then rescan or enable monitoring. Set ignore rules separately for each folder.'
            )}
      </p>
      {!!roots.length && (
        <>
          <div className="library-buttons library-toolbar">
            {!!watched && (
              <button
                type="button"
                className="pill"
                disabled={!!busy}
                onClick={() => void run('roots', { type: 'librarySettings', action: 'retry' })}
              >
                <Icon name="reconnectFolder" size={15} />
                {tr('重新连接', 'Reconnect')}
              </button>
            )}
            <button
              type="button"
              className="pill"
              disabled={!!busy}
              onClick={() => void run('roots', { type: 'catalogRoots', action: 'scan' })}
            >
              <FolderSync size={15} aria-hidden />
              {tr('复扫全部', 'Rescan all')}
            </button>
          </div>
          {roots.map(
            ({ id, name }) =>
              report?.folders[id] && (
                <FolderCard key={id} {...{ store, en, id, name }} view={report.folders[id]} />
              )
          )}
        </>
      )}
    </>
  )
}

function Matching({ store, en, set }: Parts & Pick<Controls, 'set'>) {
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const { report, prefs, run, busy, feedback } = store
  const job = report?.matching
  const running = job?.state === 'running'
  const labels = {
    fillTitle: tr('歌名', 'Title'),
    fillArtist: tr('歌手', 'Artist'),
    fillAlbum: tr('专辑', 'Album'),
    fillCover: tr('封面', 'Cover')
  }
  const fill = tr('补全缺失项', 'Fill missing fields')
  const restore = tr('还原本地信息', 'Restore local info')
  return (
    <>
      <p>
        {tr(
          '选择允许补全的字段后手动开始。只查询歌名和歌手，按版本与时长核对，保留本地标签。',
          'Choose fields and start manually. Only titles and artists are sent. Matches are checked by version and duration. Original tags are kept.'
        )}
      </p>
      <OrderEditor s={{prefs}} en={en} set={set} metadata />
      <div className="library-fields">
        {matchFields.map((field) => (
          <SettingRow key={field} pref={field} title={labels[field]} en={en}>
            <input
              type="checkbox"
              checked={prefs[field]}
              disabled={running}
              onChange={(e) => set({ [field]: e.target.checked })}
            />
          </SettingRow>
        ))}
      </div>
      <div className="library-match">
        <SettingExplanation
          pref="fillLocal"
          title={fill}
          en={en}
          action={
            <button
              type="button"
              className="pill primary"
              disabled={!!busy || (!running && !report?.eligible)}
              onClick={() =>
                void run('fill', { type: 'librarySettings', action: running ? 'stop' : 'fill' })
              }
            >
              {running ? <Square size={13} aria-hidden /> : <Icon name="fieldLookup" size={15} />}
              {running ? tr('停止', 'Stop') : tr('开始补全', 'Start')}
            </button>
          }
        />
        {report && !running && (
          <p>
            {!matchFields.some((k) => prefs[k])
              ? tr('请选择至少一个字段。', 'Select at least one field.')
              : tr(
                  '有 ' + report.eligible + ' 首歌曲缺少所选信息且具备匹配线索。',
                  report.eligible + ' tracks have missing fields and enough information to match.'
                )}
          </p>
        )}
        <Reveal>
          {job && job.state !== 'idle' && (
            <div className="library-progress" role="status">
              <progress max={job.total} value={job.done} aria-label={fill} />
              <span>
                {running && !job.resumeAt && <BusyIcon size={13} />}
                {job.resumeAt
                  ? tr('已暂停', 'Paused')
                  : running
                    ? tr('补全中', 'Matching')
                    : job.state === 'done'
                      ? tr('已完成', 'Finished')
                      : tr('已停止', 'Stopped')}{' '}
                · {job.done} / {job.total}
                {job.rate != null &&
                  !job.resumeAt &&
                  tr(' · ' + job.rate + ' 首/分钟', ' · ' + job.rate + ' tracks/min')}
              </span>
              {job.resumeAt && (
                <span>
                  {tr('连续请求失败，下次尝试', 'Requests failed. Retry at')}{' '}
                  {new Date(job.resumeAt).toLocaleTimeString(en ? 'en-US' : 'zh-CN')}
                </span>
              )}
              <span>
                {tr(
                  '更新 ' + job.updated + ' 首 · 请求失败 ' + job.failed + ' 首',
                  job.updated + ' updated · ' + job.failed + ' failed'
                )}
              </span>
            </div>
          )}
        </Reveal>
        <Reveal>
          {!running && !!job?.pendingReview && (
            <div className="library-match">
              <p>{tr(
                '歌名、专辑和时长相符，但歌手不同。请逐首确认。未确认的结果会在下一次补全或退出时清除。',
                'Title, album and duration match, but the artist differs. Review each match. Pending matches expire on the next lookup or exit.'
              )}</p>
              <button type="button" className="pill" disabled={!!busy}
                onClick={() => void run('fill', { type: 'librarySettings', action: 'review' })}>
                {tr('复核候选', 'Review matches')} · {job.pendingReview}
              </button>
            </div>
          )}
        </Reveal>
        <SettingExplanation
          pref="restoreLocal"
          title={restore}
          en={en}
          action={
            <button
              type="button"
              className="pill"
              disabled={!!busy || running || !report?.filled}
              onClick={() => void run('fill', { type: 'librarySettings', action: 'restore' })}
            >
              <Icon name="fieldRestore" size={14} />
              {tr('还原', 'Restore')} · {report?.filled ?? 0}
            </button>
          }
        />
        {feedback('fill')}
      </div>
    </>
  )
}
export function localSections({ store, en, set, check, range }: Parts & Controls): SettingSection[] {
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const { prefs } = store
  const priority = tr('歌词优先级', 'Lyrics priority')
  return [
    {
      title: tr('目录与扫描', 'Folders'),
      keywords:
        '本地音乐 本地曲库 递归 时长 扫描 监听 路径 排除 过滤 复扫 自动 子目录 .foliaignore local music library scan folders watch ignore exclude',
      entries: [
        tr('登记目录', 'Add folder'),
        tr('复扫全部', 'Rescan all'),
        tr('扫描子文件夹', 'Scan subfolders'),
        tr('最短时长（秒）', 'Minimum seconds'),
        tr('监听全部目录', 'Watch all folders'),
        tr('忽略规则', 'Ignore rules'),
        tr('忽略子目录', 'Exclude folder'),
        ...store.roots.map((r) => r.name)
      ],
      body: <Folders {...{ store, en, check, range }} />
    },
    {
      title: tr('在线补全', 'Online fill'),
      keywords:
        '在线补全 歌名 歌手 艺术家 专辑 封面 匹配 标签 还原 元数据 online match artist title album artwork cover tags restore metadata',
      entries: [tr('补全缺失项', 'Fill missing fields'), tr('还原本地信息', 'Restore local info')],
      body: <Matching {...{ store, en, set }} />
    },
    {
      title: tr('歌词来源', 'Lyrics priority'),
      keywords:
        '本地歌词 联网匹配 优先级 同名 内嵌 缺失 在线 local lyrics priority online embedded sidecar',
      body: (
        <>
          {check('onlineLyrics', tr('允许联网匹配本地歌词', 'Find local lyrics online'))}
          <Reveal>
            {prefs.onlineLyrics && (
              <SettingExplanation pref="localLyricsPriority" title={priority} en={en}>
                <SegmentSetting
                  title={priority}
                  value={prefs.localLyricsPriority}
                  options={[
                    ['local', tr('本地优先', 'Local first')],
                    ['online', tr('在线优先', 'Online first')]
                  ]}
                  change={(localLyricsPriority) => set({ localLyricsPriority })}
                />
              </SettingExplanation>
            )}
          </Reveal>
          <p>
            {!prefs.onlineLyrics
              ? tr('仅使用同名歌词文件与内嵌歌词。', 'Use only sidecar files and embedded lyrics.')
              : prefs.localLyricsPriority === 'local'
                ? tr(
                    '找不到可用的同名文件或内嵌歌词时，再联网匹配。',
                    'Look online only when local and embedded lyrics are unavailable.'
                  )
                : tr(
                    '先查找在线歌词，匹配失败时使用本地歌词。',
                    'Look online first and fall back to local lyrics if no match is found.'
                  )}
          </p>
        </>
      )
    }
  ]
}
