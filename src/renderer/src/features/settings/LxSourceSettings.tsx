import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { Choice, useLayerClosing } from '../../ui/Popups'
import { Segments } from '../../ui/Segments'
import { useItemMenu } from '../../ui/useItemMenu'
import { askUser } from '../../ui/DecisionDialog'
import { useLayoutEffect, useRef, useState } from 'react'
import {
  FileCode2,
  Link2,
  FileDown,
  ShieldCheck,
  ShieldAlert,
  ChevronDown,
  Check,
  RadioTower,
  Library
} from 'lucide-react'
import type { LxCommand, State } from '../../../../shared/model'
import { SourceBadge } from '../tracks/TrackBadges'
import { SettingExplanation } from './SettingExplanation'
import { ClearField } from '../../ui/Inputs'
import { PluginSearch } from './PluginSearch'
import { Disclosure, Reveal } from '../../ui/Disclosure'

const platforms: Record<string, string> = { wy: 'NC', tx: 'QQ', kg: 'KG', kw: 'KW', mg: 'MG', qs: 'QS' }
const archive = 'https://hebijunge.github.io/musicfree-plugins/'
const subscriptions = [
  ['MusicFree', archive + 'plugins.json'],
  ['LX', archive + 'plugins/lx.plugin.js'],
  ['Ceru v2', archive + 'ceru-list.json'],
  ['Ceru v3', archive + 'ceru-list-v3.json'],
  ['Baka V2', archive + 'baka-list.json'],
  ['MyGo', 'https://github.com/hebijunge/mygo-music-plugin']
]

export function lxFields(en: boolean) {
  return {
    files: en ? 'Import files' : '导入文件',
    link: en ? 'Import from URL' : '链接导入',
    activate: en ? 'Enable the last compatible source' : '导入后启用最后一个兼容音源',
    backup: en ? 'Export all' : '导出全部'
  }
}

export function LxSourceSettings({
  source,
  sources = [],
  en
}: {
  source: State['lxSource']
  sources?: State['lxSources']
  en: boolean
}) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const [expanded, expand] = useState(false)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState<LxCommand['type']>()
  const [feedback, report] = useState('')
  const [error, setError] = useState('')
  const [search, filter] = useState('')
  const [scope, show] = useState(0)
  const closing = useLayerClosing()
  const [activate, selectAfter] = useState(true)
  const [details, inspect] = useState('')
  const menu = useItemMenu()
  const selected = sources.find(x => x.selected)
  const usable = (x: (typeof sources)[number]) => !!x.providers.length || !!(x.extension?.search && x.extension.resolver)
  const current = selected && usable(selected) ? source : undefined
  const format = selected?.extension?.format || 'LX'
  const importing = busy === 'lxImportUrl' || busy === 'lxImport'

  const names: Record<string, string> = {
    wy: cn('网易云', 'NetEase'),
    tx: cn('QQ 音乐', 'QQ Music'),
    kg: cn('酷狗', 'Kugou'),
    kw: cn('酷我', 'Kuwo'),
    mg: cn('咪咕', 'Migu'),
    qs: cn('汽水音乐', 'Soda Music')
  }
  const providers = (keys: string[]) => keys.map((k) => names[k] || k).join(' · ')
  const fields = lxFields(en)
  const compatible = sources.filter(x => x.providers.length).length
  const catalogs = sources.filter(x => !x.providers.length && usable(x)).length
  const scoped = !scope || compatible === sources.length
    ? sources
    : sources.filter(x => scope === 1 ? x.providers.length : scope === 2
      ? !x.providers.length && usable(x) : !usable(x))
  const items = scoped.filter((x) =>
    [x.name, x.author, x.version, x.id, x.extension?.format || 'LX', x.extension?.identity, providers(x.providers), ...x.providers]
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  )
  const link = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (importing && closing) void window.light.send({ type: 'lxCancel' })
  }, [closing, importing])
  useLayoutEffect(() => {
    if (error || feedback) {
      panel.current
        ?.querySelector(error ? '[role=alert]' : '.lx-message')
        ?.scrollIntoView({ block: 'nearest' })
    }
  }, [error, feedback])
  function closeLink() {
    expand(false)
    setUrl('')
    setError('')
    requestAnimationFrame(() => link.current?.focus({ preventScroll: true }))
  }
  async function remove(x: (typeof sources)[number]) {
    const answer = await askUser({
      kind: 'audio',
      title: cn('移除音源？', 'Remove source?'),
      description: x.enabled
        ? cn('正在使用此音源。移除后将回到内置解析。', 'This is the active source. Removing it switches to built-in resolution.')
        : cn('从音源库中移除此脚本，不影响其他音源。', 'Remove this script from the library. Other sources are kept.'),
      items: [{ title: x.name, badge: x.version }],
      danger: true,
      confirm: cn('确认移除', 'Remove source')
    })
    if (answer === 'confirm') void run({ type: 'lxDelete', id: x.id })
  }
  async function run(command: LxCommand) {
    if (busy) return
    setBusy(command.type)
    report('')
    setError('')
    try {
      const importing = command.type === 'lxImportUrl' || command.type === 'lxImport'
      const notify = importing || command.type === 'lxExport'
      const message = await window.light.send(notify ? { ...command, feedback: true } : command)
      if (notify && !message) return
      if (message.startsWith('{"saved":')) {
        const { saved, error } = JSON.parse(message)
        if (importing) show(0)
        report(
          importing
            ? cn(
                '已校验并保存 ' + saved + ' 个音源，重复脚本已合并。',
                saved + ' sources saved. Duplicates merged.'
              )
            : cn('已导出 ' + saved + ' 个音源。', saved + ' sources exported.')
        )
        if (error) {
          setError(error)
          filter('')
          return
        }
      } else if (message) {
        setError(message)
        return
      }
      if (command.type === 'lxSelect' || command.type === 'lxToggle') {
        requestAnimationFrame(() => {
          const field = panel.current?.querySelector<HTMLInputElement>('.lx-catalog input')
          if (field && !field.closest('[inert]')) {
            field.focus({ preventScroll: true })
            field.scrollIntoView({ block: 'nearest' })
          }
        })
      }
      if (command.type === 'lxVerify')
        report(
          cn(
            '已重新初始化并核对插件能力。实际播放取决于平台授权和服务状态。',
            'Initialized and checked plugin capabilities. Playback depends on access and service availability.'
          )
        )
      if (command.type !== 'lxVerify') {
        if (command.type === 'lxImportUrl') closeLink()
        if (command.type === 'lxImport' || command.type === 'lxImportUrl' || command.type === 'lxDelete')
          filter('')
      }
    } catch {
      setError(cn('音源操作失败，请重试。', 'Source operation failed. Try again.'))
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <section ref={panel} className="lx-panel" aria-busy={!!busy}>
      <div className="lx-current" role="status" data-active={!!current?.enabled}>
        <RadioTower size={23} aria-hidden />
        <div>
          <small>
            {current?.enabled ? cn('正在使用 · ', 'Active · ') + format : cn('当前解析方式', 'Current resolver')}
          </small>
          <strong dir="auto">
            {current?.enabled ? (
              <>
                {current.name}
                {current.version && <span className="lx-version">{current.version}</span>}
              </>
            ) : cn('内置解析', 'Built-in resolver')}
          </strong>
          {current?.enabled ? (
            <div className="lx-providers">
              {!current.providers.length && <span>{cn('独立曲库 · 仅用于下方搜索', 'Plugin catalog · search below')}</span>}
              {current.providers.map((key) => (
                <span key={key}>
                  {platforms[key] && <SourceBadge source={platforms[key]} en={en} />}
                  {names[key] || key}
                </span>
              ))}
            </div>
          ) : (
            <p>{current
              ? cn('已停用 · ', 'Disabled · ') + current.name
              : cn('选择兼容的音源用于播放。解析失败时自动回退。', 'Choose a compatible source for playback. Built-in resolution stays available.')}</p>
          )}
        </div>
        {current && (
          <button className="pill" aria-pressed={current.enabled} disabled={!!busy} onClick={() => void run({ type: 'lxToggle' })}>
            <Icon name={current.enabled ? 'disableLx' : 'enableLx'} size={15} />
            {current.enabled ? cn('停用', 'Disable') : cn('启用', 'Enable')}
          </button>
        )}
      </div>
      <Reveal>
        {selected?.enabled && selected.extension?.search && selected.extension.resolver && (
          <PluginSearch key={selected.id} id={selected.id} en={en} />
        )}
      </Reveal>
      <div className="source-config-heading">
        <strong>{cn('添加音源', 'Add sources')}</strong>
        <small>JS · JSON · ZIP</small>
      </div>
      <div className="lx-import">
        <div className="source-buttons">
          <button
            className="pill primary"
            disabled={!!busy}
            onClick={() => void run({ type: 'lxImport', activate })}
          >
            <FileCode2 size={16} aria-hidden />
            {fields.files}
          </button>
          <button
            className="pill"
            ref={link}
            aria-expanded={expanded}
            disabled={!!busy}
            onClick={() => {
              if (expanded) closeLink()
              else {
                setError('')
                expand(true)
              }
            }}
          >
            <Link2 size={16} aria-hidden />
            {fields.link}
          </button>
        </div>
        <SettingExplanation pref="lxSource" title={fields.activate} en={en}>
          <label className="lx-auto">
            <span>{fields.activate}</span>
            <input
              type="checkbox"
              checked={activate}
              disabled={!!busy}
              onChange={(e) => selectAfter(e.target.checked)}
            />
          </label>
        </SettingExplanation>
      </div>
      <p className="lx-notice">
        <ShieldAlert size={15} aria-hidden />
        {cn(
          '仅导入可信文件或订阅。校验会在隔离环境运行脚本，播放时可能向第三方发送歌曲信息。HTTP 不加密。',
          'Only import trusted files or subscriptions. Scripts run in isolation and may send track information to external services. HTTP is unencrypted.'
        )}
      </p>
      <Disclosure>
        {expanded && (
          <form
            className="lx-url"
            onSubmit={(e) => {
              e.preventDefault()
              if (url.trim()) void run({ type: 'lxImportUrl', url: url.trim(), activate })
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !busy && !e.nativeEvent.isComposing) {
                e.stopPropagation()
                e.preventDefault()
                closeLink()
              }
            }}
          >
            <div className="source-presets">
              <small>{cn('填入声库链接', 'Use an archive link')}</small>
              {subscriptions.map(([label, value]) => (
                <button type="button" className="pill" key={label} disabled={!!busy}
                  aria-pressed={url === value} onClick={() => {
                    setError('')
                    setUrl(value)
                    selectAfter(false)
                    panel.current?.querySelector<HTMLInputElement>('.lx-url input')?.focus()
                  }}>
                  {url === value && <Check size={14} aria-hidden />}{label}
                </button>
              ))}
            </div>
            <ClearField
              autoFocus
              className="pattern"
              aria-label={cn('音源链接', 'Source URL')}
              placeholder={cn('粘贴订阅、脚本或离线包链接', 'Subscription, script or ZIP URL')}
              clearLabel={cn('清空链接', 'Clear URL')}
              autoComplete="off"
              spellCheck={false}
              inputMode="url"
              maxLength={8192}
              disabled={!!busy}
              value={url}
              change={(value) => {
                if (!busy) {
                  setUrl(value)
                  setError('')
                }
              }}
            />
            <button className="pill primary" type="submit" disabled={!!busy || !url.trim()}>
              <FileDown size={16} aria-hidden />
              {activate ? cn('导入并启用', 'Import and enable') : cn('仅导入', 'Import only')}
            </button>
          </form>
        )}
      </Disclosure>
      <Reveal>
        {busy === 'lxImportUrl' && (
          <p role="status"><BusyIcon />{cn('正在下载并校验脚本…', 'Downloading and checking script…')}</p>
        )}
      </Reveal>
      <Reveal>{busy === 'lxImport' && <p role="status"><BusyIcon />{cn('正在导入脚本…', 'Importing script…')}</p>}</Reveal>
      <Reveal>{importing && <button className="pill" type="button" onClick={() => void window.light.send({ type: 'lxCancel' })}>
        {cn('取消导入', 'Cancel import')}
      </button>}</Reveal>
      <Reveal>{busy === 'lxVerify' && <p role="status"><BusyIcon />{cn('正在重新初始化脚本…', 'Reinitializing source…')}</p>}</Reveal>
      <Reveal>
        {feedback && (
          <p role="status" className="lx-message">
            {feedback}
          </p>
        )}
      </Reveal>
      <Reveal>{error && <p role="alert">{error}</p>}</Reveal>
      {sources.length > 0 && (
        <>
          <div className="lx-tools">
            <strong>
              <Library size={16} aria-hidden />
              {cn('音源库', 'Library')} · {search.trim() || items.length !== sources.length ? items.length + ' / ' : ''}{sources.length}
            </strong>
            <ClearField
              className="pattern"
              aria-label={cn('搜索音源', 'Find sources')}
              placeholder={cn('名称、格式、作者或平台', 'Name, format, author or platform')}
              value={search}
              change={filter}
              clearLabel={cn('清空', 'Clear')}
            />
            <button className="pill" disabled={!!busy} onClick={() => void run({ type: 'lxExport' })}>
              <Icon name="lxBackup" size={16} />
              {fields.backup}
            </button>
          </div>
          <Reveal>
            {compatible < sources.length && (
              <Segments
                label={cn('按兼容性筛选', 'Filter by compatibility')}
                items={[
                  cn('全部', 'All'),
                  cn('平台解析', 'Resolvers') + ' ' + compatible,
                  cn('独立曲库', 'Catalogs') + ' ' + catalogs,
                  cn('仅管理', 'Manage only') + ' ' + (sources.length - compatible - catalogs)
                ]}
                value={scope}
                change={value => { show(value); inspect('') }}
              />
            )}
          </Reveal>
          <div className="lx-list" aria-label={cn('已添加的音源', 'Saved sources')}>
            {!items.length && <p>{cn('没有匹配的音源', 'No matching sources')}</p>}
            {items.map((x) => (
              <div className="lx-record" key={x.id} data-selected={x.selected} {...menu.bind(x.id)}>
                {menu.render(x.id, x.name, () => (
                  <>
                    <Choice icon="enableLx" disabled={!!busy || x.enabled || !usable(x)} click={() => void run({ type: 'lxSelect', id: x.id })}>
                      {x.enabled ? cn('使用中', 'Active') : cn('切换使用', 'Use')}
                    </Choice>
                    <Choice icon={details === x.id ? 'hideDetails' : 'open'} click={() => inspect(details === x.id ? '' : x.id)}>
                      {details === x.id ? cn('收起详情', 'Hide details') : cn('查看详情', 'View details')}
                    </Choice>
                    <hr />
                    <button role="menuitem" disabled={!!busy} onClick={() => void run({ type: 'lxVerify', id: x.id })}>
                      <ShieldCheck size={15} />{cn('重新校验', 'Revalidate')}
                    </button>
                    <Choice icon="lxExport" disabled={!!busy} click={() => void run({ type: 'lxExport', id: x.id })}>
                      {cn('导出脚本', 'Export JS')}
                    </Choice>
                    <Choice icon="lxRemove" danger disabled={!!busy} click={() => void remove(x)}>
                      {cn('移除', 'Remove')}
                    </Choice>
                  </>
                ))}
                <div className="lx-entry">
                  <button
                    className="lx-choose"
                    disabled={!!busy}
                    aria-pressed={usable(x) ? x.enabled : undefined}
                    aria-expanded={!usable(x) ? details === x.id : undefined}
                    onClick={() => usable(x)
                      ? !x.enabled && void run({ type: 'lxSelect', id: x.id })
                      : inspect(details === x.id ? '' : x.id)}
                  >
                    <span dir="auto">
                      {x.name}
                      {x.version && <span className="lx-version">{x.version}</span>}
                    </span>
                    <small>{[x.extension?.format || 'LX', providers(x.providers) || (usable(x) ? cn('独立曲库', 'Plugin catalog') : x.author || x.extension?.identity)].filter(Boolean).join(' · ')}</small>
                    <b>
                      {x.enabled && <Check size={15} aria-hidden />}
                      {!usable(x) ? cn('仅管理', 'Manage only') : x.enabled ? cn('使用中', 'Active') :
                        x.providers.length ? cn('切换使用', 'Use') : cn('启用并搜索', 'Use catalog')}
                    </b>
                  </button>
                  <button
                    className="pill"
                    aria-label={cn('管理 ', 'Manage ') + x.name}
                    aria-expanded={details === x.id}
                    onClick={() => {
                      inspect(details === x.id ? '' : x.id)
                    }}
                  >
                    <ChevronDown size={15} />
                  </button>
                </div>
                <Disclosure>
                  {details === x.id && (
                    <div className="lx-detail">
                      <p dir="auto">
                        {x.author || cn('作者未知', 'Unknown author')} · SHA-256 {x.id.slice(0, 12)}
                      </p>
                      {x.description && <p dir="auto">{x.description}</p>}
                      {x.extension && <p>{x.extension.format} · {x.extension.identity} · {[
                        x.extension.search && cn('搜索', 'Search'),
                        x.extension.resolver && cn('解析', 'Resolver'),
                        ...x.extension.qualities
                      ].filter(Boolean).join(' / ')}</p>}
                      {!x.providers.length && usable(x) && <p>{cn('启用后从此插件搜索并播放。部分服务需要原播放器中的账号或密钥。',
                        'Enable to search and play from this plugin. Some services require an account or a key in the original player.')}</p>}
                      {!usable(x) && <p>{cn('已校验入库。此插件没有可匹配的轻音播放接口，可导出到原播放器使用。',
                        'Verified and saved. No matching playback interface in LightMusic. Export to the original player to use it.')}</p>}
                      {Object.entries(x.qualities).map(([k, levels]) => (
                        <div className="lx-tiers" key={k}>
                          <b>{names[k] || k}</b>
                          {levels.map((q) => (
                            <small key={q}>{q === 'flac24bit' ? 'FLAC 24-bit' : q.toUpperCase()}</small>
                          ))}
                        </div>
                      ))}
                      <div className="source-buttons">
                        <button
                          className="pill"
                          disabled={!!busy}
                          onClick={() => void run({ type: 'lxVerify', id: x.id })}
                        >
                          <ShieldCheck size={15} />
                          {cn('重新校验', 'Revalidate')}
                        </button>
                        <button
                          className="pill"
                          disabled={!!busy}
                          onClick={() => void run({ type: 'lxExport', id: x.id })}
                        >
                          <Icon name="lxExport" size={15} />
                          {cn('导出脚本', 'Export JS')}
                        </button>
                        <button className="pill" disabled={!!busy} onClick={() => void remove(x)}>
                          <Icon name="lxRemove" size={15} />
                          {cn('移除', 'Remove')}
                        </button>
                      </div>
                    </div>
                  )}
                </Disclosure>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
