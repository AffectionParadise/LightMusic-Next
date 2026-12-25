import { useEffect, useState } from 'react'
import type { FoliaAiReply, FoliaAiStatus, FoliaAiTask } from '../../../../shared/foliaAi'
import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import './foliaAiConnection.css'

type Props = {
  en: boolean
  task: FoliaAiTask
  track?: string
  onGenerated: (reply: FoliaAiReply) => void
}

function decode<T>(raw: string) {
  try {
    return JSON.parse(raw) as T
  } catch {
    return undefined
  }
}

export function FoliaAiConnection({ en, task, track, onGenerated }: Props) {
  const [endpoint, setEndpoint] = useState('')
  const [model, setModel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [enabled, setEnabled] = useState(false)
  const [hasKey, setHasKey] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [expanded, setExpanded] = useState(false)
  const cn = (zh: string, english: string) => (en ? english : zh)

  useEffect(() => {
    let live = true
    void window.light.send({ type: 'foliaAiStatus' }).then((raw) => {
      const value = decode<FoliaAiStatus>(raw)
      if (!live || !value) return
      setEndpoint(value.endpoint)
      setModel(value.model)
      setEnabled(value.enabled)
      setHasKey(value.hasKey)
      if (value.enabled || value.hasKey) setExpanded(true)
    })
    return () => {
      live = false
    }
  }, [])

  async function configure() {
    const raw = await window.light.send({
      type: 'foliaAiConfigure',
      endpoint: endpoint.trim(),
      model: model.trim(),
      enabled,
      apiKey: apiKey || undefined
    })
    const value = decode<FoliaAiStatus & { ok?: false; message?: string }>(raw)
    if (!value || value.ok === false) {
      setMessage(
        value?.message ||
          cn(
            '配置无效。仅支持 HTTPS 或本机回环 HTTP 地址。',
            'Invalid configuration. Use HTTPS or a loopback HTTP address.'
          )
      )
      return false
    }
    setApiKey('')
    setHasKey(value.hasKey)
    setMessage(
      cn(
        '配置已保存。API Key 仅保留在本次运行内。',
        'Configuration saved. The API key stays in this run only.'
      )
    )
    return true
  }

  async function test() {
    setBusy(true)
    try {
      if (!(await configure())) return
      const value = decode<FoliaAiReply & { elapsedMs?: number }>(
        await window.light.send({ type: 'foliaAiTest' })
      )
      if (!value || value.ok === false)
        setMessage(value?.message || cn('连接测试失败。', 'Connection test failed.'))
      else setMessage(cn(`连接成功 · ${value.elapsedMs ?? 0} ms`, `Connected · ${value.elapsedMs ?? 0} ms`))
    } finally {
      setBusy(false)
    }
  }

  async function generate() {
    if (!track) return
    setBusy(true)
    try {
      if (!(await configure())) return
      const value = decode<FoliaAiReply>(await window.light.send({ type: 'foliaAiGenerate', task, track }))
      if (!value || value.ok === false) {
        setMessage(value?.message || cn('生成失败。', 'Generation failed.'))
        return
      }
      setMessage(
        cn(
          `已返回草稿 · ${value.elapsedMs} ms，请先检查后保存。`,
          `Draft returned · ${value.elapsedMs} ms. Review before saving.`
        )
      )
      onGenerated(value)
    } finally {
      setBusy(false)
    }
  }

  async function clearKey() {
    setBusy(true)
    try {
      const raw = await window.light.send({
        type: 'foliaAiConfigure',
        endpoint,
        model,
        enabled,
        apiKey: ''
      })
      const value = decode<FoliaAiStatus & { ok?: false; message?: string }>(raw)
      if (value?.ok === false) setMessage(value.message || cn('清除失败。', 'Could not clear the key.'))
      else {
        setHasKey(false)
        setMessage(cn('API Key 已从本次运行中清除。', 'The API key was cleared from this run.'))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="folia-ai-connection" aria-label={cn('远程 AI 服务', 'Remote AI service')}>
      <button
        className="folia-ai-heading"
        type="button"
        aria-expanded={expanded}
        aria-controls={expanded ? 'folia-ai-body-' + task : undefined}
        onClick={() => setExpanded((value) => !value)}
      >
        <div>
          <h3>{cn('远程 AI 服务', 'Remote AI service')}</h3>
          <p>
            {cn(
              '按需发送当前歌曲的歌词原文或曲名。API Key 不写入偏好。',
              'Send the current lyrics or title only when requested. The API key is not stored in preferences.'
            )}
          </p>
        </div>
        <span
          className={enabled && hasKey ? 'folia-ai-dot ready' : 'folia-ai-dot'}
          aria-label={enabled && hasKey ? cn('已就绪', 'Ready') : cn('未就绪', 'Not ready')}
        />
        <span className="folia-ai-chevron" aria-hidden="true">
          {expanded ? '−' : '+'}
        </span>
      </button>
      <Reveal className="folia-ai-reveal">
        {expanded && (
          <div id={'folia-ai-body-' + task} className="folia-ai-body">
            <div className="folia-ai-fields">
              <label>
                <span>{cn('兼容服务地址', 'Compatible endpoint')}</span>
                <input
                  aria-label={cn('兼容服务地址', 'Compatible endpoint')}
                  value={endpoint}
                  onChange={(event) => setEndpoint(event.target.value)}
                  placeholder="https://api.example.com"
                  autoComplete="off"
                />
              </label>
              <label>
                <span>{cn('模型', 'Model')}</span>
                <input
                  aria-label={cn('模型', 'Model')}
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                  placeholder="model-id"
                  autoComplete="off"
                />
              </label>
              <label>
                <span>{cn('API Key', 'API key')}</span>
                <input
                  aria-label={cn('API Key', 'API key')}
                  type="password"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder={
                    hasKey ? cn('已配置，留空以继续使用', 'Configured, leave blank to keep') : ''
                  }
                  autoComplete="off"
                />
              </label>
            </div>
            <div className="folia-ai-actions">
              <label className="folia-ai-enable">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(event) => setEnabled(event.target.checked)}
                />
                {cn('启用远程请求', 'Enable remote requests')}
              </label>
              <div className="grow" />
              <button className="pill" type="button" onClick={() => void configure()} disabled={busy}>
                {cn('保存配置', 'Save')}
              </button>
              <button className="pill" type="button" onClick={() => void test()} disabled={busy}>
                <Icon name="connectionsSettings" size={16} />
                {cn('测试连接', 'Test')}
              </button>
              <button
                className="pill primary"
                type="button"
                onClick={() => void generate()}
                disabled={busy || !track}
              >
                <Icon name="applyTheme" size={16} />
                {task === 'segmentation'
                  ? cn('请求远程分词', 'Request segmentation')
                  : cn('请求远程主题', 'Request theme')}
              </button>
              {hasKey && (
                <button
                  className="pill danger"
                  type="button"
                  onClick={() => void clearKey()}
                  disabled={busy}
                >
                  {cn('清除 Key', 'Clear key')}
                </button>
              )}
            </div>
            <Reveal className="folia-message-reveal">
              {message && (
                <p className="folia-ai-message" role="status">
                  {message}
                </p>
              )}
            </Reveal>
          </div>
        )}
      </Reveal>
    </section>
  )
}
