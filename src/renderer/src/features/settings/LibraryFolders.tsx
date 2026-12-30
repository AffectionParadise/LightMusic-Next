import {
  type LocalCommand,
  type LocalReport,
  matchFields,
  type FolderView,
  ruleLimit
} from '../../../../shared/localLibrary'
import type { Command, Prefs, State } from '../../../../shared/model'
import { type ReactNode, useState, useEffect } from 'react'
import { Reveal } from '../../ui/Disclosure'
import { ClearTextArea } from '../../ui/Inputs'
import { useItemMenu } from '../../ui/useItemMenu'
import { ListFilter, FolderSync, FolderMinus, Folder, ChevronDown, FolderX, Library } from 'lucide-react'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { SettingExplanation, SettingRow } from './SettingExplanation'
import { IgnoreFiles } from './IgnoreFiles'

type Action = LocalCommand | Extract<Command, { type: 'catalogRoots' }>
type Store = ReturnType<typeof useLocalSettings>
export type Parts = { store: Store; en: boolean }
export type Controls = {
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
              <ClearTextArea
                aria-label={rules + ' · ' + name}
                clearLabel={tr('清空忽略规则', 'Clear ignore rules') + ' · ' + name}
                spellCheck={false}
                placeholder={'Recordings/\n*.wav'}
                maxLength={ruleLimit}
                value={text}
                change={setText}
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

export function Folders({ store, en, check, range }: Parts & Pick<Controls, 'check' | 'range'>) {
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
      <Reveal>{failure && (
        <div className="library-buttons" role="alert">
          {tr('无法读取目录状态', 'Could not read folder status')}
          <button type="button" className="pill" onClick={refresh}>
            <Icon name="refresh" size={15} />
            {tr('重试', 'Retry')}
          </button>
        </div>
      )}</Reveal>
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
