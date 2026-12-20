import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { Choice } from '../../ui/Popups'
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
import { Disclosure, Reveal } from '../../ui/Disclosure'

const platforms: Record<string, string> = { wy: 'NC', tx: 'QQ', kg: 'KG', kw: 'KW', mg: 'MG' }

export function lxFields(en: boolean) {
  return {
    files: en ? 'Import files' : '导入文件',
    link: en ? 'Import from URL' : '链接导入',
    activate: en ? 'Enable the last valid source after import' : '导入后启用最后一个有效音源',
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
  const [activate, selectAfter] = useState(true)
  const [details, inspect] = useState('')
  const menu = useItemMenu()

  const names: Record<string, string> = {
    wy: cn('网易云', 'NetEase'),
    tx: cn('QQ 音乐', 'QQ Music'),
    kg: cn('酷狗', 'Kugou'),
    kw: cn('酷我', 'Kuwo'),
    mg: cn('咪咕', 'Migu')
  }
  const providers = (keys: string[]) => keys.map((k) => names[k] || k).join(' · ')
  const fields = lxFields(en)
  const items = sources.filter((x) =>
    [x.name, x.author, x.version, x.id, providers(x.providers), ...x.providers]
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  )
  const link = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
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
      title: cn('移除 LX 音源？', 'Remove LX source?'),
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
        report(
          importing
            ? cn(
                '已校验并保存 ' + saved + ' 个音源，重复脚本已合并。',
                saved + ' sources saved. Duplicates merged.'
              )
            : cn('已导出 ' + saved + ' 个音源。', saved + ' sources exported.')
        )
        if (error) setError(error)
      } else if (message) {
        setError(message)
        return
      }
      if (command.type === 'lxVerify')
        report(
          cn(
            '初始化成功，已刷新支持的平台和音质。实际可用性取决于歌曲和服务状态。',
            'Initialized. Platforms and qualities refreshed. Availability depends on the track and service.'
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
      <div className="lx-current" role="status" data-active={!!source?.enabled}>
        <RadioTower size={23} aria-hidden />
        <div>
          <small>
            {source?.enabled
              ? cn('正在使用 LX', 'LX enabled')
              : source
                ? cn('LX 已停用 · 当前使用内置解析', 'LX disabled · Built-in resolver active')
                : cn('当前解析方式', 'Current resolver')}
          </small>
          <strong dir="auto">
            {source ? (
              <>
                {source.name}
                {source.version && <span className="lx-version">{source.version}</span>}
              </>
            ) : cn('内置解析', 'Built-in resolver')}
          </strong>
          {source ? (
            <div className="lx-providers">
              {source.providers.map((key) => (
                <span key={key}>
                  {platforms[key] && <SourceBadge source={platforms[key]} en={en} />}
                  {names[key] || key}
                </span>
              ))}
            </div>
          ) : (
            <p>{cn('可随时切换 LX 脚本，解析失败时自动回退到内置音源。', 'Switch LX scripts at any time. Built-in sources handle failures.')}</p>
          )}
        </div>
        {source && (
          <button className="pill" aria-pressed={source.enabled} disabled={!!busy} onClick={() => void run({ type: 'lxToggle' })}>
            <Icon name={source.enabled ? 'disableLx' : 'enableLx'} size={15} />
            {source.enabled ? cn('停用', 'Disable') : cn('启用', 'Enable')}
          </button>
        )}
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
          '支持多选 JS 或导入本应用的 JSON 备份。仅导入可信脚本，校验时会执行代码，播放时可能向公网发送歌曲信息。HTTP 请求不加密。',
          'Select JS files or a JSON backup from this app. Only import trusted scripts. They run during validation and may send track details to public servers during playback. HTTP is unencrypted.'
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
            <ClearField
              autoFocus
              className="pattern"
              aria-label={cn('音源链接', 'Source URL')}
              placeholder={cn('粘贴 HTTPS 脚本直链', 'Paste a direct HTTPS script URL')}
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
              {cn('音源库', 'Library')} · {search.trim() ? items.length + ' / ' : ''}{sources.length}
            </strong>
            <ClearField
              className="pattern"
              aria-label={cn('搜索音源', 'Find sources')}
              placeholder={cn('名称、作者或平台', 'Name, author or platform')}
              value={search}
              change={filter}
              clearLabel={cn('清空', 'Clear')}
            />
            <button className="pill" disabled={!!busy} onClick={() => void run({ type: 'lxExport' })}>
              <Icon name="lxBackup" size={16} />
              {fields.backup}
            </button>
          </div>
          <div className="lx-list" aria-label={cn('已添加的 LX 音源', 'Saved LX sources')}>
            {!items.length && <p>{cn('没有匹配的音源', 'No matching sources')}</p>}
            {items.map((x) => (
              <div className="lx-record" key={x.id} data-selected={x.selected} {...menu.bind(x.id)}>
                {menu.render(x.id, x.name, () => (
                  <>
                    <Choice icon="enableLx" disabled={!!busy || x.enabled} click={() => void run({ type: 'lxSelect', id: x.id })}>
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
                    aria-pressed={x.enabled}
                    onClick={() => !x.enabled && void run({ type: 'lxSelect', id: x.id })}
                  >
                    <span dir="auto">
                      {x.name}
                      {x.version && <span className="lx-version">{x.version}</span>}
                    </span>
                    <small>{[x.author, providers(x.providers)].filter(Boolean).join(' · ')}</small>
                    <b>
                      {x.enabled && <Check size={15} aria-hidden />}
                      {x.enabled ? cn('使用中', 'Active') : cn('切换使用', 'Use')}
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
