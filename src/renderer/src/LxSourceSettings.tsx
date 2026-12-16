import { useLayoutEffect, useRef, useState } from 'react'
import { FileCode2, Link2, Power, Trash2, FileDown } from 'lucide-react'
import type { LxCommand, State } from '../../shared/model'
import { ClearField } from './Inputs'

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
  const [error, setError] = useState('')
  const link = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (expanded || error || busy) panel.current?.scrollIntoView({ block: 'nearest' })
  }, [expanded, error, busy])
  function closeLink() {
    expand(false)
    setUrl('')
    setError('')
    requestAnimationFrame(() => link.current?.focus({ preventScroll: true }))
  }
  async function run(command: LxCommand) {
    if (busy) return
    setBusy(command.type)
    setError('')
    try {
      const message = await window.light.send(command)
      if (message) setError(message)
      else if (command.type === 'lxImportUrl') closeLink()
    } catch {
      setError(cn('音源操作失败，请重试。', 'Source operation failed. Try again.'))
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <section ref={panel} className="lx-panel" aria-busy={!!busy}>
      {source && (
        <div className="lx-current" role="status">
          <strong dir="auto">
            {source.name} {source.version}
          </strong>
          <span>
            {source.enabled ? cn('已启用', 'Enabled') : cn('已停用', 'Disabled')} ·{' '}
            {source.providers.join(' / ')}
          </span>
        </div>
      )}
      {sources.length > 0 && (
        <div className="lx-list" aria-label={cn('已添加的 LX 音源', 'Saved LX sources')}>
          {sources.map((item) => (
            <div className="lx-entry" key={item.id}>
              <button
                disabled={!!busy}
                aria-pressed={item.enabled}
                className="lx-choose"
                onClick={() => !item.enabled && void run({ type: 'lxSelect', id: item.id })}
              >
                <span dir="auto">
                  {item.name} {item.version}
                </span>
                <small>
                  {item.providers.join(' / ')} · {item.id.slice(0, 8)}
                </small>
                <b>{item.enabled ? cn('使用中', 'Active') : cn('切换使用', 'Use')}</b>
              </button>
              <button
                disabled={!!busy}
                className="pill"
                aria-label={cn('移除 ', 'Remove ') + item.name}
                onClick={() => void run({ type: 'lxDelete', id: item.id })}
              >
                <Trash2 size={16} aria-hidden />
              </button>
            </div>
          ))}
        </div>
      )}
      <p>
        {cn(
          '只导入可信的 JS 脚本。脚本会在导入时运行，播放时可以向公网域名或 IPv4 地址发送歌曲信息。HTTP 请求不加密，解析失败时自动回退到内置音源。',
          'Only import trusted scripts. They run on import and can send track details to public domains or IPv4 addresses during playback. HTTP is unencrypted. Built-in sources handle resolution failures.'
        )}
      </p>
      <div className="source-buttons">
        <button className="pill" disabled={!!busy} onClick={() => void run({ type: 'lxImport' })}>
          <FileCode2 aria-hidden />
          {source ? cn('添加脚本', 'Add scripts') : cn('导入脚本', 'Import script')}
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
          <Link2 aria-hidden />
          {cn('链接导入', 'Import from URL')}
        </button>
        {source && (
          <>
            <button className="pill" disabled={!!busy} onClick={() => void run({ type: 'lxToggle' })}>
              <Power size={16} aria-hidden />
              {source.enabled ? cn('停用', 'Disable') : cn('启用', 'Enable')}
            </button>
          </>
        )}
      </div>
      {expanded && (
        <form
          className="lx-url"
          onSubmit={(e) => {
            e.preventDefault()
            if (url.trim()) void run({ type: 'lxImportUrl', url: url.trim() })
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
            {cn('导入并启用', 'Import and enable')}
          </button>
        </form>
      )}
      {busy === 'lxImportUrl' && (
        <p role="status">{cn('正在下载并校验脚本…', 'Downloading and checking script…')}</p>
      )}
      {busy === 'lxImport' && <p role="status">{cn('正在导入脚本…', 'Importing script…')}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
