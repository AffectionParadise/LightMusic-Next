import './foliaExchange.css'
import { foliaSites } from '../../../../shared/foliaProviders'
import { segmentBatches } from '../../../../core/foliaAiInput'
import type { Line } from '../../../../core/lyrics'
import { lyricSegmentEntries } from '../../../../core/lyricSegmentation'
import { validFoliaAiEndpoint, validFoliaAiModel } from '../../../../shared/foliaAi'
import { foliaAiRequests, readFoliaAiStatus } from './foliaAiRequests'
import { aiFeedback, decode } from './foliaAiFeedback'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { FoliaAiModel, FoliaAiReply, FoliaAiStatus, FoliaAiTask } from '../../../../shared/foliaAi'
import { Icon, Segments } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { ClearField, Spinner } from '../../ui/Inputs'
import { helpTip } from '../settings/settingHelp'
import './foliaAiConnection.css'
import { foliaAiConnectionSnapshot, foliaAiGenerateSummary } from './foliaAiConnectionModel'

type Props = {
  en: boolean
  mode?: 'settings' | 'generate'
  foreground?: boolean
  task?: FoliaAiTask
  track?: string
  session?: number
  lines?: Line[]
  draft?: object
  onGenerated?: (reply: FoliaAiReply) => void
  openSettings?: () => void
}

const protocols = ['openai', 'gemini', 'anthropic'] as const

export function FoliaAiConnection({
  en,
  mode = 'settings',
  foreground = true,
  task,
  track,
  session,
  lines,
  draft,
  onGenerated,
  openSettings
}: Props) {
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
  const [saved, setSaved] = useState<FoliaAiStatus>()
  const latestDraft = useRef(draft)
  latestDraft.current = draft
  const entries = useMemo(() => lyricSegmentEntries(lines ?? []), [lines])
  const batches = useMemo(() => task === 'segmentation' ? segmentBatches(entries).length : 1, [entries, task])
  const [models, setModels] = useState<FoliaAiModel[]>([])
  const [usage, setUsage] = useState<FoliaAiStatus['usage']>({
    day: '',
    requests: 0,
    promptTokens: 0,
    completionTokens: 0
  })
  const [requests] = useState(() => foliaAiRequests(c => window.light.send(c), setUsage))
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
  const [help, setHelp] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const cn = (zh: string, english: string) => (en ? english : zh)
  const connection = foliaAiConnectionSnapshot(saved, {
    endpoint, model, provider, apiKey, enabled, autoTheme, autoSegmentation, dailyLimit, hasKey
  })
  const { same, state: connectionState } = connection
  const aiBodyId = 'folia-ai-body-' + (mode === 'settings' ? 'settings' : task)

  useEffect(() => {
    // 设置覆盖分词或主题面板时保留草稿。返回后从主进程重新读取服务配置和本次运行的密钥状态。
    if (!foreground) {
      setHasKey(false)
      setBusy(false)
      setJobId('')
      setMessage('')
      return
    }
    return requests.open(value => {
      setSaved(value)
      setUsage(value.usage)
      setHasKey(value.hasKey)
    }, value => {
      setEndpoint(value.endpoint)
      setModel(value.model)
      setProvider(value.provider || 'openai')
      setEnabled(value.enabled)
      setAutoSegmentation(!!value.autoSegmentation)
      setAutoTheme(!!value.autoTheme)
      setDailyLimit(value.dailyLimit || 0)
      if (value.enabled || value.hasKey) setExpanded(true)
    })
  }, [requests, foreground])

  async function run(action: 'save' | 'clear' | 'models' | 'test' | 'generate') {
    if (busy) return
    const probe = { endpoint: endpoint.trim(), model: model.trim(), provider, apiKey: apiKey.trim() || undefined }
    if (action !== 'clear' && action !== 'generate') {
      if (!validFoliaAiEndpoint(probe.endpoint) || (action !== 'models' && !validFoliaAiModel(probe.model))) {
        setMessage(aiFeedback(en, 'invalidConfig'))
        return
      }
      if (action === 'save' && enabled && (autoSegmentation || autoTheme) && !dailyLimit) {
        setMessage(cn('启用自动任务前，请设置大于 0 的每日上限。', 'Set a positive daily limit before enabling automatic tasks.'))
        return
      }
    }
    const id = crypto.randomUUID()
    const network = action !== 'save' && action !== 'clear'
    if (!requests.begin(id, network)) return
    setBusy(true)
    if (network) setJobId(id)
    setMessage(network ? cn('正在请求服务…', 'Contacting service…') : '')
    try {
      if (action === 'generate' && (!track || !task || session === undefined)) return
      const raw = await window.light.send(
        action === 'save' ? { type: 'foliaAiConfigure', ...probe, enabled, autoSegmentation, autoTheme, dailyLimit }
        : action === 'clear' ? { type: 'foliaAiClearKey' }
        : action === 'generate' ? { type: 'foliaAiGenerate', task: task!, track: track!, session: session!, jobId: id }
        : { type: action === 'models' ? 'foliaAiModels' : 'foliaAiTest', jobId: id, probe }
      )
      if (!requests.current(id)) return
      const value = decode<{ ok?: boolean; code?: string; models?: FoliaAiModel[]; elapsedMs?: number }>(raw)
      if (!value || value.ok === false) {
        setMessage(aiFeedback(en, value?.code))
        return
      }
      if (action === 'clear') {
        setApiKey('')
        setHasKey(false)
        setSaved(old => old && ({ ...old, hasKey: false, failures: [] }))
        setModels([])
        setMessage(cn('本次运行的密钥已清除。', 'Session key cleared.'))
      } else if (action === 'save') {
        const status = readFoliaAiStatus(raw)
        if (!status) return setMessage(aiFeedback(en, 'invalidShape'))
        setSaved(status)
        setEndpoint(status.endpoint)
        setModel(status.model)
        setHasKey(status.hasKey)
        setApiKey('')
        setMessage(status.enabled && !status.hasKey ? cn('配置已保存，请重新输入密钥。', 'Settings saved. Enter the key again.')
          : cn('配置已保存。密钥只保留至应用退出。', 'Settings saved. The key expires when the app exits.'))
      } else if (action === 'models') {
        setModels(value.models ?? [])
        setMessage(value.models?.length
          ? cn(`可选模型 ${value.models.length} 个，选择后请保存。`, `${value.models.length} models. Save after choosing one.`)
          : cn('未发现可用模型，请手动填写。', 'No available models. Enter a model ID manually.'))
      } else if (action === 'test') {
        setMessage(cn(`连接成功 · ${value.elapsedMs} ms`, `Connected · ${value.elapsedMs} ms`))
      } else if (draft !== latestDraft.current) {
        setMessage(cn('请求期间草稿已修改，已保留你的编辑。', 'Draft edited during generation. Your edits were kept.'))
      } else {
        const reply = decode<FoliaAiReply>(raw)
        if (!reply?.ok || reply.task !== task) return setMessage(aiFeedback(en, 'invalidShape'))
        onGenerated?.(reply)
        if (reply.partial) return setMessage(cn('部分行可导入，未改动草稿。', 'Some lines can be imported. Draft unchanged.'))
        setMessage(cn(`已返回草稿 · ${reply.elapsedMs} ms，请检查后保存。`, `Draft returned · ${reply.elapsedMs} ms. Review before saving.`))
      }
    } catch {
      if (requests.current(id)) setMessage(aiFeedback(en))
    } finally {
      await requests.finish(id, () => {
        setJobId('')
        setBusy(false)
      })
    }
  }

  function cancel() {
    if (!requests.cancel(jobId)) return
    setJobId('')
    setBusy(false)
    setMessage(aiFeedback(en, 'cancelled'))
  }

  const cancelButton = (
    <Reveal mode="inline">
      {jobId && <button className="pill danger" type="button" onClick={cancel}>{cn('取消请求', 'Cancel request')}</button>}
    </Reveal>
  )

  if (mode === 'generate') {
    const { ready, enough, scope } = foliaAiGenerateSummary({
      en, task, track, enabled, hasKey, dailyLimit, requests: usage.requests, batches, entries
    })
    return (
      <section className="folia-ai-generate" aria-label={cn('远程 AI 草稿', 'Remote AI draft')}>
        <div className="folia-ai-generate-status">
          <span className={ready ? 'folia-ai-dot ready' : 'folia-ai-dot'} aria-hidden="true" />
          <div>
            <strong>{cn('远程 AI 草稿', 'Remote AI draft')}</strong>
            <small>
              {!ready ? cn('请先在设置中完成服务配置。', 'Configure the service in Settings first.')
                : !batches ? aiFeedback(en, 'tooLarge') : !enough ? aiFeedback(en, 'quota')
                : `${new URL(endpoint).host} · ${model} · ${scope} · ${cn('可能计费', 'May incur charges')}`}
            </small>
          </div>
        </div>
        <div className="folia-ai-generate-actions">
          <button
            className="pill primary"
            type="button"
            onClick={() => void run('generate')}
            disabled={busy || !ready || !batches || !enough}
          >
            <Icon name="applyTheme" size={16} />
            {task === 'segmentation'
              ? cn('请求远程分词', 'Request segmentation')
              : cn('请求远程主题', 'Request theme')}
          </button>
          <button className="pill" type="button" onClick={openSettings}>
            <Icon name="settings" size={16} />
            {cn('打开设置', 'Open settings')}
          </button>
          {cancelButton}
        </div>
        {feedback}
      </section>
    )
  }

  const presetHelp = cn(
    '预设会填入服务地址与协议。切换服务商后，请重新选择模型并输入对应的密钥。',
    'A preset fills in the endpoint and protocol. After switching providers, choose a model and enter its key.'
  )
  const keyHelp = cn(
    '密钥只在本次运行有效。更换地址或协议会清空输入框。要移除当前会话的密钥，请点“清除 Key”。',
    'The key lasts for this session. Changing the address or protocol clears this field. Use Clear key to remove the session key.'
  )
  return (
    <section
      className="pref-card folia-ai-connection"
      data-pref="foliaAi"
      aria-label={cn('远程 AI 服务', 'Remote AI service')}
    >
      <div className="folia-ai-summary">
        <button
          className="folia-ai-heading"
          aria-describedby={fieldId + '-status ' + fieldId + '-notice'}
          type="button"
          aria-expanded={expanded}
          aria-controls={expanded ? aiBodyId : undefined}
          onClick={() => setExpanded((value) => !value)}
        >
          <span className="folia-ai-heading-copy">{cn('远程 AI 服务', 'Remote AI service')}</span>
          <span className="folia-ai-chevron" aria-hidden="true">
            {expanded ? '−' : '+'}
          </span>
        </button>
        <span id={fieldId + '-status'} className={'folia-ai-status ' + connectionState}>
          <span className="folia-ai-dot" aria-hidden="true" />
          {connectionState === 'changed' ? cn('未保存', 'Unsaved') : connectionState === 'ready'
            ? cn('已配置', 'Configured')
            : connectionState === 'pending'
              ? cn('待配置', 'Needs setup')
              : cn('未配置', 'Not configured')}
        </span>
        <p id={fieldId + '-notice'}>
          {cn(
            '远程服务可能计费。发现模型、测试连接均不保存配置。密钥只保留至应用退出。',
            'Requests may incur charges. Discover and Test do not save settings. The key expires on exit.'
          )}
        </p>
      </div>
      <Reveal className="folia-ai-reveal">
        {expanded && (
          <div id={aiBodyId} className="folia-ai-body" aria-busy={busy} onChangeCapture={() => {
            requests.edit()
            setMessage('')
          }}>
            <div className="folia-ai-fields" inert={busy}>
              <label className="folia-ai-field folia-ai-preset">
                <span>{cn('服务商预设', 'Provider preset')}</span>
                <select aria-label={cn('服务商预设', 'Provider preset')}
                  data-tip={presetHelp} aria-description={presetHelp}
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
              <div className="folia-ai-field folia-ai-provider" {...helpTip('foliaAiProvider', en)}>
                <span>{cn('协议', 'Protocol')}</span>
                <Segments
                  className="folia-ai-provider-segments"
                  label={cn('远程 AI 协议', 'Remote AI protocol')}
                  items={['OpenAI', 'Gemini', 'Anthropic']}
                  keys={[...protocols]}
                  value={protocols.indexOf(provider)}
                  change={(index) => {
                    // 重选当前协议时保留正在编辑的地址、模型和密钥。
                    if (provider === protocols[index]) return
                    requests.edit()
                    setEndpoint('')
                    setProvider(protocols[index])
                    setApiKey('')
                    setModel('')
                    setModels([])
                    setMessage('')
                  }}
                />
              </div>
              <div className="folia-ai-field folia-ai-endpoint">
                <label htmlFor={fieldId + '-endpoint'}>{cn('兼容服务地址', 'Compatible endpoint')}</label>
                <ClearField
                  id={fieldId + '-endpoint'}
                  aria-label={cn('兼容服务地址', 'Compatible endpoint')}
                  clearLabel={cn('清空服务地址', 'Clear endpoint')}
                  {...helpTip('foliaAiEndpoint', en)}
                  maxLength={512}
                  value={endpoint}
                  change={(value) => { setEndpoint(value); setModels([]); setApiKey('') }}
                  placeholder="https://api.example.com"
                  autoComplete="off"
                />
              </div>
              <div className="folia-ai-field folia-ai-model-field">
                <label htmlFor={fieldId + '-model'}>{cn('模型', 'Model')}</label>
                <ClearField
                  id={fieldId + '-model'}
                  aria-label={cn('模型', 'Model')}
                  clearLabel={cn('清空模型名称', 'Clear model name')}
                  {...helpTip('foliaAiModel', en)}
                  maxLength={160}
                  value={model}
                  change={setModel}
                  placeholder={cn('手动填写或发现模型', 'Enter or discover a model')}
                  autoComplete="off"
                />
              </div>
              <Reveal className="folia-ai-model-picker">
                {models.length > 0 && (
                  <select className="folia-ai-model-options" aria-label={cn('可用模型', 'Available models')}
                    value={models.some(item => item.id === model) ? model : ''}
                    onChange={(event) => setModel(event.target.value)}>
                    <option value="" disabled>{cn('选择已发现的模型', 'Choose a discovered model')}</option>
                    {models.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}
                  </select>
                )}
              </Reveal>
              <div className="folia-ai-field folia-ai-key">
                <label htmlFor={fieldId + '-key'}>{cn('API Key', 'API key')}</label>
                <ClearField
                  id={fieldId + '-key'}
                  aria-label={cn('API Key', 'API key')}
                  data-tip={keyHelp}
                  aria-description={keyHelp}
                  clearLabel={cn('清空输入的密钥', 'Clear entered API key')}
                  maxLength={512}
                  type="password"
                  value={apiKey}
                  change={(value) => { setApiKey(value); setModels([]) }}
                  placeholder={
                    hasKey && same ? cn('已配置，留空以继续使用', 'Configured, leave blank to keep') : ''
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
              <div className="folia-ai-preferences" inert={busy}>
                <div className="folia-ai-automation">
                  <div className="folia-ai-group-heading">
                    <strong>{cn('请求控制', 'Request controls')}</strong>
                    <small>{cn('自动任务会发送曲名或同步歌词并保存结果。分词仅用于按词排版的中日文歌词。', 'Automatic tasks send title or timed lyrics and save results. Auto-segmentation requires Chinese or Japanese in a word-based style.')}</small>
                  </div>
                  <div className="folia-ai-toggle-list">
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
                            checked={autoSegmentation}
                            {...helpTip('foliaAiAutoSegmentation', en)}
                            onChange={(event) => setAutoSegmentation(event.target.checked)}
                          />
                          {cn('播放时自动分词', 'Auto-segment while playing')}
                        </label>
                        <label className="folia-ai-enable">
                          <input
                            type="checkbox"
                            checked={autoTheme}
                            {...helpTip('foliaAiAutoTheme', en)}
                            onChange={(event) => setAutoTheme(event.target.checked)}
                          />
                          {cn('播放时自动主题', 'Auto-theme while playing')}
                        </label>

                  </div>
                </div>
                <div className="folia-ai-limit-block">
                  <label className="folia-ai-limit" {...helpTip('foliaAiDailyLimit', en)}>
                    <span className="folia-ai-limit-copy">
                      <strong>{cn('每日请求上限', 'Daily limit')}</strong>
                      <small>{cn('按 UTC 日计，含试连。0 仅允许手动且不限次。', 'UTC day, including tests. Zero allows unlimited manual use only.')}</small>
                    </span>
                    <Spinner
                      label={cn('每日请求上限', 'Daily limit')}
                      min={0}
                      max={1000}
                      step={1}
                      value={dailyLimit}
                      change={value => { requests.edit(); setDailyLimit(value) }}
                    />
                  </label>
                  <div className="folia-ai-usage" role="status">
                    <span>{cn('今日请求', 'Requests today')}</span>
                    <strong>{usage.requests}{dailyLimit > 0 ? ` / ${dailyLimit}` : ''}</strong>
                    <span>{cn('输入 / 输出', 'In / out')} tokens</span>
                    <strong>{usage.promptTokens.toLocaleString()} / {usage.completionTokens.toLocaleString()}</strong>
                  </div>
                </div>
              </div>
              <div className="folia-ai-action-buttons">
                <button className="pill folia-help-trigger" type="button" aria-expanded={help} onClick={() => setHelp(!help)}>
                  {cn('预览求助提示词', 'Preview help prompt')}
                </button>
                <button className="pill" type="button" onClick={() => void run('save')} disabled={busy}>
                  {cn('保存配置', 'Save')}
                </button>
                <button className="pill" type="button" onClick={() => void run('test')} disabled={busy}>
                  <Icon name="connectionsSettings" size={16} />
                  {cn('测试连接', 'Test')}
                </button>
                <button
                  className="pill"
                  type="button"
                  onClick={() => void run('models')}
                  disabled={busy}
                >
                  {cn('发现模型', 'Discover models')}
                </button>
                {cancelButton}
                <Reveal mode="inline">{hasKey && (
                  <button
                    className="pill danger"
                    type="button"
                    onClick={() => void run('clear')}
                    disabled={busy}
                  >
                    {cn('清除 Key', 'Clear key')}
                  </button>
                )}</Reveal>
              </div>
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
