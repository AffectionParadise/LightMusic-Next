import './foliaExchange.css'
import { foliaSites } from '../../../../shared/foliaProviders'
import { aiFeedback } from './foliaAiFeedback'
import { useEffect, useId, useState } from 'react'
import type { FoliaAiModel, FoliaAiReply, FoliaAiStatus, FoliaAiTask } from '../../../../shared/foliaAi'
import { Icon, Segments } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { ClearField, Spinner } from '../../ui/Inputs'
import { helpTip } from '../settings/settingHelp'
import './foliaAiConnection.css'

type Props = {
  en: boolean
  task: FoliaAiTask
  track?: string
  session: number
  onGenerated: (reply: FoliaAiReply) => void
}

function decode<T>(raw: string) {
  try {
    return JSON.parse(raw) as T
  } catch {
    return undefined
  }
}

export function FoliaAiConnection({ en, task, track, session, onGenerated }: Props) {
  const fieldId = useId()
  const [endpoint, setEndpoint] = useState('')
  const [model, setModel] = useState('')
  const [provider, setProvider] = useState<'openai' | 'gemini' | 'anthropic'>('openai')
  const [apiKey, setApiKey] = useState('')
  const [enabled, setEnabled] = useState(false)
  const [autoSegmentation, setAutoSegmentation] = useState(false)
  const [autoTheme, setAutoTheme] = useState(false)
  const [dailyLimit, setDailyLimit] = useState(0)
  const [hasKey, setHasKey] = useState(false)
  const [busy, setBusy] = useState(false)
  const [jobId, setJobId] = useState('')
  const [models, setModels] = useState<FoliaAiModel[]>([])
  const [usage, setUsage] = useState<FoliaAiStatus['usage']>({
    day: '',
    requests: 0,
    promptTokens: 0,
    completionTokens: 0
  })
  const [message, setMessage] = useState('')
  const feedback = (
    <Reveal className="folia-message-reveal">
      {message && (
        <p className="folia-ai-message" role="status">
          {message}
        </p>
      )}
    </Reveal>
  )
  const [saved, setSaved] = useState<FoliaAiStatus>()
  const [help, setHelp] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const cn = (zh: string, english: string) => (en ? english : zh)

  useEffect(() => {
    let live = true
    void window.light.send({ type: 'foliaAiStatus' }).then((raw) => {
      const value = decode<FoliaAiStatus>(raw)
      if (!live || !value) return
      setSaved(value)
      setEndpoint(value.endpoint)
      setModel(value.model)
      setProvider(value.provider || 'openai')
      setEnabled(value.enabled)
      setAutoSegmentation(!!value.autoSegmentation)
      setAutoTheme(!!value.autoTheme)
      setDailyLimit(value.dailyLimit || 0)
      setUsage(value.usage)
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
      provider,
      autoSegmentation,
      autoTheme,
      dailyLimit,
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
    if (value.usage) setUsage(value.usage)
    setMessage(
      cn(
        '配置已保存。API Key 仅保留在本次运行内。',
        'Configuration saved. The API key stays in this run only.'
      )
    )
    return true
  }

  async function test() {
    const id = crypto.randomUUID()
    setJobId(id)
    setBusy(true)
    try {
      if (!(await configure())) return
      const value = decode<FoliaAiReply & { elapsedMs?: number }>(
        await window.light.send({ type: 'foliaAiTest', jobId: id })
      )
      if (!value || value.ok === false)
        setMessage(value?.message || cn('连接测试失败。', 'Connection test failed.'))
      else setMessage(cn(`连接成功 · ${value.elapsedMs ?? 0} ms`, `Connected · ${value.elapsedMs ?? 0} ms`))
    } finally {
      setJobId('')
      setBusy(false)
    }
  }

  async function generate() {
    if (!track) return
    const id = crypto.randomUUID()
    setJobId(id)
    setBusy(true)
    try {
      if (!(await configure())) return
      const value = decode<FoliaAiReply>(
        await window.light.send({ type: 'foliaAiGenerate', task, track, session, jobId: id })
      )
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
      setJobId('')
      setBusy(false)
    }
  }

  async function discoverModels() {
    setBusy(true)
    try {
      if (!(await configure())) return
      const value = decode<{ ok?: boolean; models?: FoliaAiModel[]; message?: string }>(
        await window.light.send({ type: 'foliaAiModels' })
      )
      if (!value || value.ok === false) {
        setMessage(value?.message || cn('获取模型列表失败。', 'Could not load models.'))
        return
      }
      setModels(value.models || [])
      setMessage(
        value.models?.length
          ? cn(`已发现 ${value.models.length} 个模型。`, `Found ${value.models.length} models.`)
          : cn(
              '服务未返回可选模型，请手动填写。',
              'The service returned no selectable models. Enter one manually.'
            )
      )
    } finally {
      setBusy(false)
    }
  }

  function cancel() {
    if (!jobId) return
    void window.light.send({ type: 'foliaAiCancel', jobId })
    setMessage(cn('正在取消远程请求。', 'Cancelling the remote request.'))
  }

  async function clearKey() {
    setBusy(true)
    try {
      const raw = await window.light.send({
        type: 'foliaAiConfigure',
        endpoint,
        model,
        enabled,
        provider,
        autoSegmentation,
        autoTheme,
        dailyLimit,
        apiKey: ''
      })
      const value = decode<FoliaAiStatus & { ok?: false; message?: string }>(raw)
      if (value?.ok === false) setMessage(value.message || cn('清除失败。', 'Could not clear the key.'))
      else {
        setHasKey(false)
        setSaved(old => old && ({ ...old, hasKey: false, failures: [] }))
        setMessage(cn('API Key 已从本次运行中清除。', 'The API key was cleared from this run.'))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="pref-card folia-ai-connection" aria-label={cn('远程 AI 服务', 'Remote AI service')}>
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
              <label className="folia-ai-field folia-ai-preset">
                <span>{cn('服务商预设', 'Provider preset')}</span>
                <select aria-label={cn('服务商预设', 'Provider preset')}
                  value={foliaSites.find(site => site.endpoint === endpoint && site.provider === provider)?.endpoint ?? ''}
                  onChange={event => {
                    const site = foliaSites.find(item => item.endpoint === event.target.value)
                    setProvider(site?.provider ?? 'openai')
                    setEndpoint(site?.endpoint ?? '')
                    setApiKey('')
                    setModels([])
                    setModel('')
                    setMessage('')
                  }}>
                  <option value="">{cn('自定义地址', 'Custom endpoint')}</option>
                  {foliaSites.map(site => <option key={site.endpoint} value={site.endpoint}>{site.label}</option>)}
                </select>
              </label>
              <label className="folia-ai-provider" {...helpTip('foliaAiProvider', en)}>
                <span>{cn('协议', 'Protocol')}</span>
                <Segments
                  className="folia-ai-provider-segments"
                  label={cn('远程 AI 协议', 'Remote AI protocol')}
                  items={['OpenAI', 'Gemini', 'Anthropic']}
                  keys={['openai', 'gemini', 'anthropic']}
                  value={['openai', 'gemini', 'anthropic'].indexOf(provider)}
                  change={(index) => {
                    setEndpoint('')
                    setProvider(['openai', 'gemini', 'anthropic'][index] as typeof provider)
                    setApiKey('')
                    setModel('')
                    setModels([])
                    setMessage('')
                  }}
                />
              </label>
              <div className="folia-ai-field">
                <label htmlFor={fieldId + '-endpoint'}>{cn('兼容服务地址', 'Compatible endpoint')}</label>
                <ClearField
                  id={fieldId + '-endpoint'}
                  aria-label={cn('兼容服务地址', 'Compatible endpoint')}
                  clearLabel={cn('清空服务地址', 'Clear endpoint')}
                  {...helpTip('foliaAiEndpoint', en)}
                  maxLength={512}
                  value={endpoint}
                  change={setEndpoint}
                  placeholder="https://api.example.com"
                  autoComplete="off"
                />
              </div>
              <div className="folia-ai-model-field">
                <label htmlFor={fieldId + '-model'}>{cn('模型', 'Model')}</label>
                <ClearField
                  id={fieldId + '-model'}
                  aria-label={cn('模型', 'Model')}
                  clearLabel={cn('清空模型名称', 'Clear model name')}
                  {...helpTip('foliaAiModel', en)}
                  maxLength={160}
                  value={model}
                  change={setModel}
                  placeholder="model-id"
                  autoComplete="off"
                />
                {models.length > 0 && (
                  <div
                    className="folia-ai-model-options"
                    role="listbox"
                    aria-label={cn('可用模型', 'Available models')}
                  >
                    {models.slice(0, 12).map((item) => (
                      <button
                        key={item.provider + ':' + item.id}
                        type="button"
                        role="option"
                        aria-selected={model === item.id}
                        onClick={() => setModel(item.id)}
                      >
                        <strong>{item.id}</strong>
                        {item.name && item.name !== item.id && <small>{item.name}</small>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="folia-ai-field">
                <label htmlFor={fieldId + '-key'}>{cn('API Key', 'API key')}</label>
                <ClearField
                  id={fieldId + '-key'}
                  aria-label={cn('API Key', 'API key')}
                  clearLabel={cn('清空输入的密钥', 'Clear entered API key')}
                  maxLength={512}
                  type="password"
                  value={apiKey}
                  change={setApiKey}
                  placeholder={
                    hasKey ? cn('已配置，留空以继续使用', 'Configured, leave blank to keep') : ''
                  }
                  autoComplete="off"
                />
              </div>
            </div>
            <Reveal>{!!saved?.failures?.length && <div className="folia-ai-group-heading">
              <strong>{cn('本次运行的自动任务失败记录 · 清除密钥时清空', 'Automatic failures · cleared with the key')}</strong>
              {saved.failures.map(({ at, task, code }, i) => <small key={i}>
                {new Date(at).toLocaleTimeString(en ? 'en' : 'zh-CN')} · {task === 'theme' ? cn('主题', 'Theme') : cn('分词', 'Segmentation')} · {aiFeedback(en, code)}
              </small>)}
            </div>}</Reveal>
            <div className="folia-ai-actions">
                <button className="pill folia-help-trigger" type="button" aria-expanded={help} onClick={() => setHelp(!help)}>
                  {cn('预览求助提示词', 'Preview help prompt')}
                </button>
              <label className="folia-ai-enable">
                <input
                  type="checkbox"
                  checked={enabled}
                  {...helpTip('foliaAiEnabled', en)}
                  onChange={(event) => setEnabled(event.target.checked)}
                />
                {cn('启用远程请求', 'Enable remote requests')}
              </label>
              <label className="folia-ai-enable">
                <input
                  type="checkbox"
                  checked={task === 'segmentation' ? autoSegmentation : autoTheme}
                  {...helpTip(task === 'segmentation' ? 'foliaAiAutoSegmentation' : 'foliaAiAutoTheme', en)}
                  onChange={(event) =>
                    task === 'segmentation'
                      ? setAutoSegmentation(event.target.checked)
                      : setAutoTheme(event.target.checked)
                  }
                />
                {task === 'segmentation'
                  ? cn('播放时自动分词', 'Auto-segment while playing')
                  : cn('播放时自动主题', 'Auto-theme while playing')}
              </label>
              <label className="folia-ai-limit" {...helpTip('foliaAiDailyLimit', en)}>
                <span>{cn('每日请求上限', 'Daily limit')}</span>
                <Spinner
                  label={cn('每日请求上限', 'Daily limit')}
                  min={0}
                  max={1000}
                  step={1}
                  value={dailyLimit}
                  change={setDailyLimit}
                />
              </label>
              <span className="folia-ai-usage" role="status">
                {cn('今日请求', 'Today')} {usage.requests}
                {dailyLimit > 0 ? ` / ${dailyLimit}` : ''}
              </span>
              <div className="grow" />
              <button className="pill" type="button" onClick={() => void configure()} disabled={busy}>
                {cn('保存配置', 'Save')}
              </button>
              <button className="pill" type="button" onClick={() => void test()} disabled={busy}>
                <Icon name="connectionsSettings" size={16} />
                {cn('测试连接', 'Test')}
              </button>
              <button className="pill" type="button" onClick={() => void discoverModels()} disabled={busy}>
                {cn('发现模型', 'Discover models')}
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
              {busy && jobId && (
                <button className="pill danger" type="button" onClick={cancel}>
                  {cn('取消请求', 'Cancel request')}
                </button>
              )}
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
            <div className="folia-exchange">
              <Reveal>{help && <HelpPrompt en={en} notify={setMessage} />}</Reveal>
            </div>
            {feedback}
          </div>
        )}
      </Reveal>
    </section>
  )
}

function HelpPrompt({ en, notify }: { en: boolean; notify: (message: string) => void }) {
  const body = [
    en ? 'Help me troubleshoot LightMusic’s Folia lyric segmentation or song themes. Ask for the observed behavior first. Never ask for credentials or lyrics.'
      : '请帮助我排查轻音 Folia 分词或歌曲主题问题。先询问现象和复现步骤，不要索取密钥或歌词。',
    'https://github.com/AffectionParadise/LightMusic-Next',
    'https://github.com/AffectionParadise/LightMusic-Next/blob/main/docs/planning/folia-ai.md'
  ].join('\n')
  return <div className="folia-exchange-preview">
    <textarea readOnly rows={4} aria-label={en ? 'Help prompt' : '求助提示词'} value={body} />
    <div className="folia-exchange-actions">
      <small>{en ? 'Excludes logs, lyrics and service settings.' : '不含日志、歌词和服务配置。'}</small>
      <button className="pill" type="button" onClick={() => {
        void navigator.clipboard.writeText(body).then(() => notify(en ? 'Copied.' : '已复制。'),
          () => notify(en ? 'Select and copy the preview manually.' : '请手动复制预览内容。'))
      }}>{en ? 'Copy help prompt' : '复制求助提示词'}</button>
    </div>
  </div>
}
