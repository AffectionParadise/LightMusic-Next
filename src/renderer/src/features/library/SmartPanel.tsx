import { ListViewport } from '../../ui/ListViewport'
import { DownloadAll } from '../tracks/DownloadAll'
import { Icon } from '../../ui/Controls'
import { ClearField } from '../../ui/Inputs'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Reveal } from '../../ui/Disclosure'
import {
  CalendarDays,
  History,
  Heart,
  AudioLines,
  ListChecks,
  Pencil,
  ListPlus,
  ListFilter,
  ChevronDown
} from 'lucide-react'
import { MusicNumber, FieldMessage, useMusicValidation } from './MusicFields'
import './smartPanel.css'
import { Choice, Layer } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import { defaultRule, readRules, ruleKey, orders, type MusicRule } from '../../../../core/musicRules'
import type { MusicRow } from '../../../../core/localMusic'
import { FilterFields, MusicDialog, type MusicProps } from './MusicTools'
type Props = MusicProps & { rows: MusicRow[] }
function load() {
  try {
    return readRules(localStorage.getItem(ruleKey) || '[]')
  } catch {
    return []
  }
}
function SmartEditor({ music: m, en, reset, search, query, send, rows: currentRows }: Props) {
  const [rows] = useState(currentRows)
  const tr = (a: string, b: string) => (en ? b : a)
  const menu = useItemMenu()
  const presetsMenu = useItemMenu()
  const [saved, setSaved] = useState(load)
  const [draft, change] = useState<MusicRule>({
    ...defaultRule,
    ...m.rule,
    conditions: m.conditions,
    query
  })
  const [editing, edit] = useState(saved.findIndex((v) => v.name === m.rule?.name))
  const [error, fail] = useState('')
  const [remove, confirm] = useState(-1)
  const pendingName = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    // 快速反向时复用尚未卸载的确认栏，仍将焦点交给取消按钮。
    pendingName.current?.parentElement?.querySelector<HTMLButtonElement>('.smart-remove button')?.focus()
  }, [remove])
  function cancelRemoval() {
    confirm(-1)
    pendingName.current?.focus()
  }
  const close = () => m.show('')
  function downloads(rule: MusicRule) {
    const matched = m.ruleRows(rule)
    return <DownloadAll en={en} send={send} name={rule.name} enabled={matched.some(({ t }) => !!t.source)}
      getIds={() => matched.map(({ t }) => t.id)} />
  }
  function apply(rule: MusicRule) {
    search(rule.query)
    m.setConditions(rule.conditions)
    m.activate(rule)
    m.switchView('songs')
    m.pick(undefined)
    reset()
    close()
  }
  function persist(list: MusicRule[]) {
    try {
      const raw = JSON.stringify(list)
      if (readRules(raw).length !== list.length) throw Error()
      localStorage.setItem(ruleKey, raw)
      setSaved(list)
      fail('')
      return true
    } catch {
      fail(
        tr(
          '保存失败，请检查条件长度、存储空间和歌单数量（最多 64 个）。',
          'Check rule length, available storage and the 64-playlist limit.'
        )
      )
      return false
    }
  }
  const presets: MusicRule[] = [
    { ...defaultRule, name: tr('最近入库', 'New arrivals'), days: 30, order: 'added' },
    {
      ...defaultRule,
      name: tr('历史之外', 'Outside history'),
      conditions: { played: 'no', state: 'ok', media: 'audio' },
      order: 'added'
    },
    {
      ...defaultRule,
      name: tr('无损收藏', 'Lossless favorites'),
      conditions: { quality: 'lossless', played: 'liked' },
      order: 'quality'
    },
    { ...defaultRule, name: 'Hi-Res', conditions: { quality: 'hires', state: 'ok' }, order: 'quality' },
    {
      ...defaultRule,
      name: tr('待补资料', 'Needs attention'),
      conditions: { tags: 'incomplete', cover: 'no', lyrics: 'none' },
      mode: 'any'
    }
  ]
  function snapshot(action: 'playlist' | 'export') {
    close()
    send({
      type: 'musicSnapshot',
      name: m.rule?.name || tr('本地音乐选集', 'Local selection'),
      items: rows.map(({ t }) => t.id),
      action
    })
  }
  function save(copy: boolean) {
    const rule = { ...draft, name: draft.name.trim(), query: draft.query.trim() }
    const index = copy ? -1 : editing
    const issue = !rule.name
      ? tr('请输入歌单名称', 'Enter a playlist name.')
      : saved.some((v, i) => v.name === rule.name && i !== index)
        ? tr('已有同名歌单，请换个名称', 'This name is in use. Choose another.')
        : undefined
    if (!form.current || !validation.check(form.current, issue ? { name: issue } : {})) return
    if (persist(index < 0 ? [...saved, rule] : saved.map((v, i) => (i === index ? rule : v)))) apply(rule)
  }
  const patch = (p: Partial<MusicRule>) => {
    change({ ...draft, ...p })
    if (p.name !== undefined) validation.clear('name')
    fail('')
    confirm(-1)
  }
  const form = useRef<HTMLFormElement>(null)
  const name = useRef<HTMLInputElement>(null)
  const validation = useMusicValidation(en)
  const nameError = validation.issues.name
  const nameId = useId()
  const picks = [CalendarDays, History, Heart, AudioLines, ListChecks]
  function startEditing(i: number) {
    const next = saved[i] ?? { ...defaultRule, conditions: m.conditions, query }
    change(next)
    edit(i)
    setDays(next.days ? String(next.days) : '')
    setLimit(next.limit ? String(next.limit) : '')
    fail('')
    confirm(-1)
    validation.clear()
    requestAnimationFrame(() => {
      name.current?.focus()
      name.current?.select()
    })
  }
  const [days, setDays] = useState(draft.days ? String(draft.days) : '')
  const [limit, setLimit] = useState(draft.limit ? String(draft.limit) : '')
  const count = Object.values(draft.conditions).filter(Boolean).length
  return (
    <MusicDialog en={en} title={tr('智能歌单', 'Smart playlists')} close={close} cls="music-smart-dialog">
      <form
        ref={form}
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          save(false)
        }}
      >
        <ListViewport en={en} returnDock="toolbar" className="music-smart">
          <ListViewport en={en} className="smart-library music-body">
            <h3>{tr('快速打开', 'Quick picks')}</h3>
            <div className="smart-presets">
              {presets.map((r, i) => {
                const Symbol = picks[i]
                return (
                  <button key={r.name} type="button" onClick={() => apply(r)} {...presetsMenu.bind(r.name)}>
                    {presetsMenu.render(r.name, r.name, () => (
                      <>
                        <Choice icon="open" click={() => apply(r)}>{tr('打开', 'Open')}</Choice>
                        {downloads(r)}
                      </>
                    ))}
                    <Symbol aria-hidden="true" size={16} />
                    {r.name}
                  </button>
                )
              })}
            </div>
            <div className="smart-saved">
              <h3>
                {tr('已保存的歌单', 'Saved playlists')}
                <span>{saved.length}</span>
              </h3>
              {!saved.length && (
                <small>{tr('保存的歌单将在这里显示。', 'Saved playlists appear here.')}</small>
              )}
              {saved.map((r, i) => (
                <div className="smart-saved-row" key={r.name} data-editing={editing === i || undefined}
                  {...menu.bind(r.name)}>
                  {menu.render(r.name, r.name, () => (
                    <>
                      <Choice icon="open" click={() => apply(r)}>{tr('打开', 'Open')}</Choice>
                      {downloads(r)}
                      <Choice icon="editRules" click={() => startEditing(i)}>{tr('编辑规则', 'Edit rules')}</Choice>
                      <Choice icon="deleteRule" danger click={() => confirm(i)}>{tr('删除', 'Delete')}</Choice>
                    </>
                  ))}
                  <button
                    type="button"
                    className="smart-name"
                    ref={remove === i ? pendingName : undefined}
                    data-tip={r.name}
                    onClick={() => apply(r)}
                  >
                    {r.name}
                  </button>
                  <Reveal className="smart-confirm">{remove === i && (
                    <div
                      className="smart-remove"
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault()
                          cancelRemoval()
                        }
                      }}
                    >
                      <button type="button" onClick={cancelRemoval}>
                        <Icon name="cancelEdit" size={15} />
                        {tr('取消', 'Cancel')}
                      </button>
                      <button
                        type="button"
                        className="music-caution"
                        onClick={() => {
                          if (!persist(saved.filter((_, j) => i !== j))) return
                          if (r.name === m.rule?.name) m.activate(undefined)
                          if (editing === i) startEditing(-1)
                          else {
                            edit(editing > i ? editing - 1 : editing)
                            name.current?.focus()
                          }
                          confirm(-1)
                        }}
                      >
                        <Icon name="deletePlaylist" size={15} />
                        {tr('确认删除', 'Confirm delete')}
                      </button>
                    </div>
                  )}</Reveal>
                  {remove !== i && (
                    <>
                      <button
                        type="button"
                        aria-label={tr('编辑', 'Edit') + ' ' + r.name}
                        data-tip={tr('编辑', 'Edit')}
                        onClick={() => startEditing(i)}
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={tr('删除', 'Delete') + ' ' + r.name}
                        className="music-caution"
                        data-tip={tr('删除', 'Delete')}
                        onClick={() => confirm(i)}
                      >
                        <Icon name="deleteRule" size={15} />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
            <div className="smart-snapshot">
              <h3>
                {tr('当前列表快照', 'Current list snapshot')}
                <span>{rows.length}</span>
              </h3>
              <button
                type="button"
                disabled={!rows.length || m.browsing}
                onClick={() => snapshot('playlist')}
              >
                <ListPlus size={16} aria-hidden="true" />
                {tr('转为普通歌单', 'Create standard playlist')}
              </button>
              <button
                type="button"
                disabled={!rows.length || m.browsing}
                onClick={() => snapshot('export')}
              >
                <Icon name="exportRule" size={16} />
                {tr('导出 M3U8', 'Export M3U8')}
              </button>
              <small>
                {m.browsing
                  ? tr('请先打开一个分组。', 'Open a group first.')
                  : tr('M3U8 仅含列表和本机路径。', 'M3U8 contains only the list and local paths.')}
              </small>
            </div>
          </ListViewport>
          <ListViewport en={en} returnDock="toolbar" className="music-body smart-edit">
            <div className="smart-heading">
              <h3>
                {editing >= 0
                  ? tr('编辑规则', 'Edit rules')
                  : tr('从当前筛选创建', 'Create from current filters')}
              </h3>
              {editing >= 0 && (
                <button type="button" onClick={() => startEditing(-1)}>
                  <Icon name="newRule" size={14} />
                  {tr('新建', 'New')}
                </button>
              )}
            </div>
            <div className="music-fields">
              <div className="music-field smart-title">
                <label htmlFor={nameId}>
                  <span>
                    {tr('歌单名称', 'Playlist name')}
                    <span aria-hidden="true" className="required-mark">
                      *
                    </span>
                  </span>
                </label>
                <ClearField
                  ref={name}
                  id={nameId}
                  type="text"
                  name="name"
                  required
                  maxLength={100}
                  aria-label={tr('歌单名称', 'Playlist name')}
                  aria-invalid={nameError ? true : undefined}
                  aria-describedby={nameError ? nameId + '-error' : undefined}
                  placeholder={tr('例如，周末的无损收藏', 'Weekend favorites')}
                  value={draft.name}
                  change={(value) => patch({ name: value })}
                  clearLabel={tr('清空歌单名称', 'Clear playlist name')}
                />
                <FieldMessage id={nameId + '-error'} text={nameError} />
              </div>
              <div className="music-field">
                <label htmlFor={nameId + '-query'}>{tr('包含全部关键词', 'Include all terms')}</label>
                <ClearField
                  id={nameId + '-query'}
                  type="text"
                  placeholder={tr('用空格分隔', 'Separate with spaces')}
                  maxLength={256}
                  value={draft.query}
                  change={(query) => patch({ query })}
                  clearLabel={tr('清空包含关键词', 'Clear included terms')}
                />
              </div>
              <div className="music-field">
                <label htmlFor={nameId + '-exclude'}>{tr('排除任一关键词', 'Exclude any term')}</label>
                <ClearField
                  id={nameId + '-exclude'}
                  type="text"
                  placeholder={tr('例如，现场 伴奏', 'Live Instrumental')}
                  maxLength={256}
                  value={draft.exclude}
                  change={(exclude) => patch({ exclude })}
                  clearLabel={tr('清空排除关键词', 'Clear excluded terms')}
                />
              </div>
              <MusicNumber
                en={en}
                name="days"
                label={tr('最近入库天数', 'Days since import')}
                value={days}
                change={(v) => {
                  setDays(v)
                  patch({ days: Number(v) })
                }}
                limit={36500}
                validation={validation}
              />
              <MusicNumber
                en={en}
                name="limit"
                label={tr('最多收录曲数', 'Track limit')}
                value={limit}
                change={(v) => {
                  setLimit(v)
                  patch({ limit: Number(v) })
                }}
                limit={200000}
                validation={validation}
              />
              <label>
                {tr('排序方式', 'Order')}
                <select
                  value={draft.order}
                  onChange={(e) => patch({ order: e.target.value as MusicRule['order'] })}
                >
                  {orders.map((v, i) => (
                    <option key={v} value={v}>
                      {
                        (en
                          ? ['Library', 'Newest first', 'Title', 'Longest first', 'Quality']
                          : ['曲库顺序', '最新入库', '曲名', '时长优先', '音质优先'])[i]
                      }
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {tr('筛选逻辑', 'Match filters')}
                <select
                  value={draft.mode}
                  onChange={(e) => patch({ mode: e.target.value as MusicRule['mode'] })}
                >
                  <option value="all">{tr('满足全部', 'All filters')}</option>
                  <option value="any">{tr('满足任一', 'Any filter')}</option>
                </select>
              </label>
            </div>
            <small className="smart-note">
              {tr(
                '关键词始终生效。天数和曲数留空或填 0 表示不限。',
                'Keywords always apply. Leave limits blank or set them to zero for no limit.'
              )}
            </small>
            <details>
              <summary>
                <ListFilter size={16} aria-hidden="true" />
                {tr('筛选条件', 'Filters')}
                <span>{count || tr('不限', 'Any')}</span>
                <ChevronDown size={16} aria-hidden="true" />
              </summary>
              <FilterFields
                music={m}
                en={en}
                draft={draft.conditions}
                update={(conditions) => patch({ conditions })}
                validation={validation}
              />
            </details>
          </ListViewport>
        </ListViewport>
        <div className="music-end">
          {error && <FieldMessage id={nameId + '-save-error'} text={error} />}
          {editing >= 0 && (
            <button className="pill" type="button" onClick={() => save(true)}>
              <Icon name="savePlaylist" size={15} />
              {tr('另存为', 'Save as')}
            </button>
          )}
          <button type="button" className="pill" onClick={close}>
            <Icon name="cancelEdit" size={15} />
            {tr('取消', 'Cancel')}
          </button>
          <button className="pill primary" type="submit" value="save">
            <Icon name="saveAndOpen" size={15} />
            {tr('保存并打开', 'Save and open')}
          </button>
        </div>
      </form>
    </MusicDialog>
  )
}
export function SmartPanel(props: Props) {
  return <Layer portal>{props.music.panel === 'smart' && <SmartEditor {...props} />}</Layer>
}
