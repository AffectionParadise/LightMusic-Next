import { useLayoutEffect, useRef, useState } from 'react'
import { Check, SearchX, ShieldAlert, ShieldCheck } from 'lucide-react'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { EmptyState } from '../../ui/EmptyState'
import { ClearField } from '../../ui/Inputs'
import { ListCheckbox } from '../../ui/ListCheckbox'
import { ListViewport } from '../../ui/ListViewport'
import { Segments } from '../../ui/Segments'
import { lxLibrary, selectLx, usable, type LxFilter, type LxItem } from './lxLibrary'
import { useLxBatch } from './useLxBatch'

type Props = { sources: LxItem[]; en: boolean; initial: LxFilter }

export function LxBatchManager({ sources, en, initial }: Props) {
  const tr = (zh: string, english: string) => (en ? english : zh)
  const [filter, change] = useState(initial)
  const [review, preview] = useState(false)
  const [selection, select] = useState(new Set<string>())
  const viewport = useRef<HTMLDivElement>(null)
  const anchor = useRef('')
  const { busy, progress, message, error, checks, failed, run, cancel } = useLxBatch(sources, en)
  const { items, providers, scopes } = lxLibrary(sources, filter, en)
  const selected = sources.filter((x) => selection.has(x.id))
  const visible = review ? selected : items
  const count = visible.filter((x) => selection.has(x.id)).length
  const all = !!visible.length && visible.length === count
  const hidden = selected.length - count
  const locked = !!busy || !selected.length

  useLayoutEffect(() => {
    // 操作中按钮可能暂时消失或禁用，焦点不能落到播放器，尤其是最后一批移除后。
    const list = viewport.current
    if (!list || list.closest('[inert]') || document.querySelector('dialog:modal')) return
    const focus = document.activeElement
    if (focus !== document.body && !focus?.matches(':disabled')) return
    const panel = list.closest('.source-config-dialog')
    const target = !sources.length
      ? panel?.querySelector<HTMLElement>('.lx-batch-back')
      : busy === 'verify'
        ? panel?.querySelector<HTMLElement>('.lx-batch-cancel')
        : list
    target?.focus({ preventScroll: true })
  }, [busy, sources.length, selection.size, review])

  function toggleAt(index: number) {
    const id = visible[index].id
    return (checked: boolean, shift: boolean) => {
      const start = shift ? visible.findIndex((x) => x.id === anchor.current) : -1
      const range =
        start < 0 ? [visible[index]] : visible.slice(Math.min(start, index), Math.max(start, index) + 1)
      if (start < 0) anchor.current = id
      select(selectLx(selection, range, checked ? 'all' : 'none'))
    }
  }
  function resetView(showSelected: boolean) {
    anchor.current = ''
    preview(showSelected)
    viewport.current?.scrollTo(0, 0)
    viewport.current?.parentElement?.scrollTo(0, 0)
  }
  function clear() {
    select(new Set())
    resetView(false)
  }
  function mark(mode: 'all' | 'none' | 'invert') {
    anchor.current = ''
    select(selectLx(selection, visible, mode))
  }

  return (
    <div
      className="lx-batch"
      onKeyDown={(event) => {
        if (
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          event.altKey ||
          event.shiftKey ||
          !(event.ctrlKey || event.metaKey) ||
          event.key.toLowerCase() !== 'a' ||
          (event.target as Element).closest('input:not([type="checkbox"]),textarea,[contenteditable]')
        )
          return
        event.preventDefault()
        event.stopPropagation()
        if (!busy && !review) mark('all')
      }}
    >
      <div className="lx-batch-scroll">
        <div className="lx-batch-head">
          <div className="lx-batch-filter">
            {review ? (
              <strong>
                {tr('已选音源', 'Selected sources')} · {selected.length}
              </strong>
            ) : (
              <>
                <ClearField
                  className="pattern"
                  searchIcon="search"
                  aria-label={tr('搜索音源', 'Find sources')}
                  placeholder={tr('搜索名称、格式、作者或平台', 'Find sources')}
                  value={filter.search}
                  clearLabel={tr('清空', 'Clear')}
                  change={(search) => {
                    resetView(false)
                    change({ ...filter, search })
                  }}
                />
                {!!scopes.length && (
                  <Segments
                    label={tr('按兼容性筛选', 'Filter by compatibility')}
                    items={scopes}
                    value={filter.scope}
                    change={(scope) => {
                      resetView(false)
                      change({ ...filter, scope })
                    }}
                  />
                )}
              </>
            )}
          </div>
          <div className="lx-batch-tools">
            {!review && (
              <>
                <label>
                  <ListCheckbox
                    checked={all}
                    mixed={count > 0 && !all}
                    disabled={!!busy || !visible.length}
                    toggle={(next) => mark(next ? 'all' : 'none')}
                  />
                  {tr('全选当前结果', 'Select results')} · {visible.length}
                </label>
                <button
                  type="button"
                  className="pill"
                  disabled={!!busy || !visible.length}
                  onClick={() => mark('invert')}
                >
                  <Icon name="invertSelection" size={16} />
                  {tr('反选', 'Invert')}
                </button>
              </>
            )}
            <button
              type="button"
              className="pill lx-batch-clear"
              disabled={locked}
              onClick={clear}
              aria-label={tr('清空选择', 'Clear selection')}
              data-tip={tr('清空选择', 'Clear selection')}
            >
              <Icon name="clearSelection" size={16} />
              <span>{tr('清空选择', 'Clear selection')}</span>
            </button>
          </div>
        </div>
        <ListViewport ref={viewport} className="body lx-batch-body" en={en}>
          <div
            className="lx-list"
            role="group"
            aria-label={tr('选择音源', 'Choose sources')}
            aria-busy={!!busy}
          >
            {!visible.length && (
              <EmptyState
                compact
                icon={SearchX}
                title={
                  sources.length
                    ? tr('没有匹配的音源', 'No matching sources')
                    : tr('音源库已清空', 'Library is empty')
                }
                description={
                  review
                    ? tr('返回列表继续选择。', 'Go back to select sources.')
                    : sources.length
                      ? tr('换一个关键词，或清除筛选。', 'Try another keyword or clear the filter.')
                      : tr('返回音源配置可重新导入。', 'Go back to import sources.')
                }
              />
            )}
            {visible.map((x, index) => {
              const checked = selection.has(x.id)
              const issue = checks.get(x.id)
              const kind =
                providers(x.providers) ||
                (usable(x) ? tr('独立曲库', 'Catalog') : tr('仅管理', 'Manage only'))
              return (
                <label key={x.id} className="lx-record lx-batch-row" data-checked={checked}>
                  <ListCheckbox checked={checked} disabled={!!busy} toggle={toggleAt(index)} />
                  <span className="lx-batch-copy">
                    <strong>
                      <bdi>{x.name}</bdi>
                      {x.version && <span className="lx-version">{x.version}</span>}
                    </strong>
                    <small>
                      {[x.extension?.format || 'LX', kind, x.author].filter(Boolean).join(' · ')}
                    </small>
                    {issue && (
                      <small className="lx-batch-issue">
                        <ShieldAlert size={14} aria-hidden />
                        {issue}
                      </small>
                    )}
                  </span>
                  {(x.enabled || issue === '') && (
                    <span className="lx-batch-tags">
                      {x.enabled && <b>{tr('使用中', 'Active')}</b>}
                      {issue === '' && (
                        <span>
                          <Check size={14} aria-hidden />
                          {tr('通过', 'Passed')}
                        </span>
                      )}
                    </span>
                  )}
                </label>
              )
            })}
          </div>
        </ListViewport>
      </div>
      <div className="lx-batch-bottom">
        <Reveal>
          {!progress && (message || error || failed.length > 0) && (
            <div className="lx-batch-report">
              <span role={error ? 'alert' : 'status'}>{error || message}</span>
              {!!failed.length && (
                <button
                  type="button"
                  className="pill"
                  disabled={!!busy}
                  onClick={() => void run('verify', failed)}
                >
                  <Icon name="retrySelection" size={16} />
                  {tr('重试失败项', 'Retry failed')} · {failed.length}
                </button>
              )}
            </div>
          )}
        </Reveal>
        <div className="lx-batch-actions">
          {progress ? (
            <>
              <div className="lx-batch-progress" role="status">
                <BusyIcon />
                <strong>
                  {tr('正在校验', 'Checking')} {progress.index + 1} / {progress.total}
                </strong>
                <bdi tabIndex={0} data-tip={progress.name}>
                  {progress.name}
                </bdi>
              </div>
              <button type="button" className="pill lx-batch-cancel" onClick={cancel}>
                {tr('取消校验', 'Cancel check')}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="pill lx-batch-review"
                aria-pressed={review}
                data-tip={review ? undefined : tr('查看全部已选音源', 'Review all selected sources')}
                disabled={!review && !selected.length}
                onClick={() => resetView(!review)}
              >
                <Icon name={review ? 'back' : 'selectGroup'} size={17} />
                <span>
                  {review
                    ? tr('返回列表', 'Back to list')
                    : tr('已选 ' + selected.length + ' 项', selected.length + ' selected')}
                  {!!hidden && (
                    <small>{tr('含筛选外 ' + hidden + ' 项', hidden + ' outside filter')}</small>
                  )}
                </span>
              </button>
              <button
                type="button"
                className="pill primary"
                disabled={locked}
                onClick={() => void run('verify', selected)}
                aria-label={tr('校验', 'Check')}
                data-tip={tr('校验所选脚本的初始化和插件能力', 'Check initialization and capabilities')}
              >
                <ShieldCheck size={16} aria-hidden />
                <span>{tr('校验', 'Check')}</span>
              </button>
              <button
                type="button"
                className="pill"
                disabled={locked}
                onClick={() => void run('export', selected)}
                aria-label={tr('导出', 'Export')}
                data-tip={tr(
                  '导出为 JSON 备份，脚本可能含密钥，请妥善保管。',
                  'Export as JSON. Keep it private as scripts may contain keys.'
                )}
              >
                <Icon name="lxBackup" size={16} />
                <span>{tr('导出', 'Export')}</span>
              </button>
              <button
                type="button"
                className="pill lx-batch-delete"
                disabled={locked}
                aria-label={tr('移除', 'Remove')}
                data-tip={tr('移除所选音源', 'Remove selected sources')}
                onClick={async () => {
                  if (await run('remove', selected, hidden)) clear()
                }}
              >
                <Icon name="removeSelection" size={16} />
                <span>{tr('移除', 'Remove')}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
