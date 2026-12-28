import { BusyIcon } from '../../ui/BusyIcon'
import { Icon as ControlIcon, Segments, type IconName } from '../../ui/Controls'
import { SpinnerField } from '../../ui/Inputs'
import { useEffect, useState, type ReactNode } from 'react'
import { RefreshCw, type LucideIcon } from 'lucide-react'
import type { ServiceState } from '../../../../shared/connections'
import { Reveal } from '../../ui/Disclosure'
import type { Group, Model } from './useConnections'
const messages: Record<string, [string, string]> = {
  uncertain: [
    '服务器变更未能核对，请刷新后再操作。',
    'Could not confirm the change. Refresh before trying again.'
  ],
  serverUpdated: ['已核对服务器上的变更', 'Change verified on the server'],
  auth: ['账号或授权无效，请检查用户名、密码或令牌。', 'Verify your account, password or token.'],
  vault: [
    '系统密钥库不可用，请取消记住连接后重试。',
    'Secure storage unavailable. Turn off Remember and retry.'
  ],
  address: ['请输入 HTTPS 地址。本机服务也支持 HTTP。', 'Enter an HTTPS URL. Localhost also accepts HTTP.'],
  network: ['连接失败，请检查服务地址、证书和网络。', 'Check the address, certificate and network.'],
  invalid: ['请检查端口、数字范围或应用 ID。', 'Check the port, range or application ID.'],
  save: ['无法保存设置，请检查资料目录的写入权限。', 'Could not write to the profile folder.'],
  busy: ['操作尚未完成，请稍后重试。', 'An operation is still in progress.'],
  inactive: ['服务尚未就绪，请稍后重试。', 'The service is not ready yet.'],
  server: ['服务未响应预期请求，请确认接口类型和权限。', 'Check the API and account permissions.'],
  badData: ['服务返回的数据无法读取或格式不兼容。', 'The response was invalid or incompatible.'],
  style: [
    '请先在上传端选择双方都支持的 Folia 动效。',
    'Choose a supported Folia style on the sending device first.'
  ],
  cancelled: ['已取消', 'Cancelled'],
  connected: ['已验证并连接', 'Connection verified'],
  disconnected: ['已断开连接', 'Disconnected'],
  synced: ['视觉设置已同步', 'Visual settings synced'],
  imported: ['已添加到本地音乐', 'Added to Local music'],
  copied: ['已复制到剪贴板', 'Copied to clipboard'],
  renewed: ['已更新，请重新复制并替换旧值。', 'Updated. Copy the new value to your client.']
}
const states: Record<ServiceState, [string, string]> = {
  off: ['未启用', 'Off'],
  starting: ['连接中', 'Connecting'],
  active: ['已就绪', 'Ready'],
  busy: ['处理中', 'Working'],
  failed: ['连接失败', 'Unavailable'],
  denied: ['授权失败', 'Rejected'],
  occupied: ['端口占用', 'Port busy']
}
export function Button({
  icon: Icon,
  children,
  click,
  disabled,
  primary
}: {
  icon: LucideIcon | IconName
  children: ReactNode
  click: () => void
  disabled?: boolean
  primary?: boolean
}) {
  return (
    <button
      type="button"
      className={'pill' + (primary ? ' primary' : '')}
      disabled={disabled}
      onClick={click}
    >
      {typeof Icon === 'string' ? <ControlIcon name={Icon} size={15} /> : <Icon aria-hidden size={15} />}
      {children}
    </button>
  )
}
export function Entry({ label, children, help }: { label: string; children: ReactNode; help?: string }) {
  return (
    <div className="cx-entry">
      <div>
        <b>{label}</b>
        {help && <small>{help}</small>}
      </div>
      {children}
    </div>
  )
}
export function Field({
  label,
  value,
  commit,
  min = 1024,
  max = 65535
}: {
  label: string
  value: number
  commit: (n: number) => void
  min?: number
  max?: number
}) {
  const [draft, set] = useState(String(value))
  useEffect(() => set(String(value)), [value])
  const num = Number(draft)
  const invalid = !draft || !Number.isInteger(num) || num < min || num > max
  return (
    <div className="cx-number">
      <SpinnerField
        label={label}
        aria-invalid={invalid}
        min={min}
        max={max}
        value={draft}
        change={set}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            e.currentTarget.blur()
          }
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            set(String(value))
          }
        }}
        onBlur={() => {
          if (invalid) set(String(value))
          else if (num !== value) commit(num)
        }}
      />
      {invalid && (
        <small>
          {min} – {max}
        </small>
      )}
    </div>
  )
}
export function Choices({
  label,
  items,
  value,
  select
}: {
  label: string
  items: [string, string][]
  value: string
  select: (k: string) => void
}) {
  return (
    <Segments
      className="cx-choices"
      label={label}
      items={items.map(([, text]) => text)}
      keys={items.map(([key]) => key)}
      value={items.findIndex(([key]) => key === value)}
      change={(i) => select(items[i][0])}
    />
  )
}
export function Card({
  m,
  id,
  title,
  detail,
  icon: Icon,
  children,
  enabled,
  toggle,
  extra
}: {
  m: Model
  id: Group
  title: string
  detail: string
  icon: LucideIcon
  children: ReactNode
  enabled: boolean
  toggle: (v: boolean) => void
  extra?: ReactNode
}) {
  const { tr, view, feedback, send } = m
  const account = id === 'navidrome' || id === 'sync'
  const status = account
    ? view?.accounts[id].busy
      ? 'busy'
      : view?.accounts[id].host
        ? 'active'
        : 'off'
    : (view?.services[id] ?? 'off')
  const bad = ['failed', 'denied', 'occupied'].includes(status)
  const note = feedback?.group === id ? feedback : undefined
  const state =
    status === 'active' && account
      ? tr('已连接', 'Connected')
      : enabled && account && status === 'off'
        ? tr('待连接', 'Not connected') + (view?.accounts[id].saved ? tr(' · 已保存', ' · Saved') : '')
        : tr(...states[status])
  return (
    <section className="cx" data-connection={id} aria-label={title}>
      <div className="cx-head">
        <i>
          <Icon aria-hidden size={21} />
        </i>
        <div>
          <div className="cx-title">
            <strong>{title}</strong>
            <span data-state={status}>
              {(status === 'starting' || status === 'busy') && <BusyIcon size={13} />}
              {state}
            </span>
            {extra}
          </div>
          <small>{detail}</small>
        </div>
        <input
          type="checkbox"
          aria-label={title}
          checked={enabled}
          disabled={!view || status === 'busy'}
          onChange={(e) => toggle(e.target.checked)}
        />
      </div>
      <Reveal>
        {enabled && (
          <div className="cx-body">
            {children}
            {bad && !account && (
              <div className="cx-alert" role="alert">
                {status === 'occupied'
                  ? tr(
                      '当前端口已被占用，请换一个端口或释放端口后重试。',
                      'Try a free port, or release the current one and retry.'
                    )
                  : id === 'discord'
                    ? tr(
                        '请打开 Discord 桌面客户端，确认应用 ID 并允许显示活动。',
                        'Open Discord, check your application ID and enable activity sharing.'
                      )
                    : id === 'stage' && view?.config.source !== 'api'
                      ? tr(
                          '请启动本机服务并核对端口，将每 4 秒自动重连。',
                          'Check the local service and port. Retrying every 4 seconds.'
                        )
                      : tr('监听失败，请检查本机端口。', 'Unable to listen. Check the local port.')}
                <Button
                  icon={RefreshCw}
                  click={() =>
                    send(id, id === 'discord' ? { type: 'retryDiscord' } : { type: 'retry', target: id })
                  }
                >
                  {tr('重试', 'Retry')}
                </Button>
              </div>
            )}
          </div>
        )}
      </Reveal>
      <Reveal>
        {note && (
          <div role="status" className={note.error ? 'cx-error' : 'cx-note'}>
            {tr(...(messages[note.code] ?? messages.network))}
          </div>
        )}
      </Reveal>
    </section>
  )
}
