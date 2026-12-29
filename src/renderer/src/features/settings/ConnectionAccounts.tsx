import type { Model } from './useConnections'
import type { Account, ConnectionAction } from '../../../../shared/connections'
import { useId, useState } from 'react'
import { ClearField } from '../../ui/Inputs'
import { Card, Button, Entry } from './ConnectionCards'
import { Cloud, LibraryBig, Check, Unplug, Plug, XCircle } from 'lucide-react'
import { ServerLibrary } from './ServerLibrary'
import { ValidatedForm } from '../../ui/ValidatedForm'
import { Reveal } from '../../ui/Disclosure'
import { askUser } from '../../ui/DecisionDialog'

export function AccountCard({ m, id }: { m: Model; id: Account }) {
  const { view, send, tr } = m,
    a = view?.accounts[id],
    sync = id === 'sync'
  const fields = useId()
  const [expanded, expand] = useState(false),
    [pending, busy] = useState(false)
  const [address, host] = useState(''),
    [username, user] = useState(''),
    [secret, password] = useState(''),
    [remember, save] = useState(false)
  const working = pending || a?.busy
  async function run(action: ConnectionAction) {
    busy(true)
    try {
      if (await send(id, action)) {
        if (action.type === 'connect' || action.type === 'reconnect') {
          password('')
          expand(true)
        }
        if (action.type === 'disconnect' || action.type === 'forget') {
          password('')
          host('')
          user('')
          save(false)
          expand(false)
        }
      }
    } finally {
      busy(false)
    }
  }
  const connect = () => run({ type: 'connect', target: id, address, secret, username, remember })
  const title = sync ? tr('Folia 同步服务器', 'Folia sync server') : 'Navidrome'
  return (
    <Card
      m={m}
      id={id}
      title={title}
      icon={sync ? Cloud : LibraryBig}
      enabled={!!a?.host || expanded || !!a?.startupThemes}
      toggle={(on) => {
        if (on) expand(true)
        else if (a?.host) void run({ type: 'disconnect', target: id })
        else if (a?.startupThemes) void run({ type: 'startupThemes', target: 'sync', enabled: false })
        else {
          password('')
          expand(false)
        }
      }}
      detail={
        sync
          ? tr(
              '应用或上传视觉设置前需确认。记住连接后可选择在启动时预取主题。',
              'Confirm before applying or uploading visual settings. Saved connections can preload themes at startup.'
            )
          : tr(
              '浏览服务器歌曲、专辑、歌手与歌单，导入允许下载的歌曲及可用歌词。',
              'Browse server songs, albums, artists and playlists. Import permitted downloads with available lyrics.'
            )
      }
    >
      {a?.host ? (
        <>
          <div className="cx-url">
            <Check size={15} />
            <code>{a.host}</code>
            <Button icon={Unplug} disabled={working} click={() => run({ type: 'disconnect', target: id })}>
              {tr('断开', 'Disconnect')}
            </Button>
          </div>
          {sync ? (
            <>
              <div className="cx-actions">
                <Button icon="pullTheme" disabled={working} click={() => run({ type: 'pull' })}>
                  {tr('从服务器应用', 'Apply from server')}
                </Button>
                <Button icon="pushTheme" disabled={working || m.normal} click={() => run({ type: 'push' })}>
                  {tr('上传当前效果', 'Upload current style')}
                </Button>
              </div>
              <small>
                {a.updated
                  ? tr('本次同步时间 ', 'Last synced ') + new Date(a.updated).toLocaleString()
                  : m.normal
                    ? tr('使用 Folia 样式后可以上传。', 'Choose a Folia style to upload.')
                    : tr(
                        '只同步视觉选项，不传输歌曲、歌词或账号。',
                        'Only visual settings are transferred.'
                      )}
              </small>
            </>
          ) : (
            <ServerLibrary account={a} en={m.en} tr={tr} working={!!working} run={run} />
          )}
        </>
      ) : (
        <>
          <ValidatedForm
            en={m.en}
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault()
              if (!working) void connect()
            }}
          >
            <div className="cx-field">
              <label htmlFor={fields + '-server'}>{tr('服务地址', 'Server URL')}</label>
              <ClearField
                id={fields + '-server'}
                required
                type="url"
                clearLabel={tr('清空服务地址', 'Clear server address')}
                placeholder="https://…"
                value={address}
                maxLength={1024}
                change={host}
              />
            </div>
            {!sync && (
              <div className="cx-field">
                <label htmlFor={fields + '-user'}>{tr('用户名', 'Username')}</label>
                <ClearField
                  id={fields + '-user'}
                  required
                  maxLength={140}
                  value={username}
                  change={user}
                  clearLabel={tr('清空用户名', 'Clear username')}
                />
              </div>
            )}
            <div className="cx-field">
              <label htmlFor={fields + '-secret'}>
                {sync ? tr('访问令牌', 'Access token') : tr('密码', 'Password')}
              </label>
              <ClearField
                id={fields + '-secret'}
                required
                type="password"
                autoComplete="new-password"
                maxLength={2048}
                value={secret}
                change={password}
                clearLabel={sync ? tr('清空访问令牌', 'Clear access token') : tr('清空密码', 'Clear password')}
              />
            </div>
            <label>
              <span>{tr('用系统密钥库记住此连接', 'Remember in system key store')}</span>
              <input type="checkbox" checked={remember} onChange={(e) => save(e.target.checked)} />
            </label>
            <small>
              {tr(
                '使用可信的 HTTPS 服务或本机 HTTP。默认仅本次使用，记住后仍需手动重连。',
                'Use trusted HTTPS or local HTTP. Session only by default. Saved accounts reconnect manually.'
              )}
            </small>
            <div className="cx-actions">
              <button
                disabled={working || !address || !secret || (!sync && !username)}
                className="pill primary"
              >
                <Plug size={15} />
                {tr('验证并连接', 'Verify & connect')}
              </button>
              {a?.saved && (
                <Button
                  icon="reconnectSaved"
                  disabled={working}
                  click={() => run({ type: 'reconnect', target: id })}
                >
                  {tr('使用已保存连接', 'Reconnect saved')}
                </Button>
              )}
            </div>
          </ValidatedForm>
        </>
      )}
      {sync && (
        <Reveal>
          {(a?.host || a?.startupThemes) && (
            <>
              <Entry
                label={tr('启动后预取主题', 'Preload themes at startup')}
                help={
                  a.savedSession || a.startupThemes
                    ? tr(
                        '启动后重连一次，仅读取服务器主题到内存。不会上传或自动应用。断开后清空并关闭预取。',
                        'Reconnect once at startup and read server themes into memory. No upload or automatic changes. Disconnect to clear and disable.'
                      )
                    : tr('需要先记住此连接。', 'Remember this connection first.')
                }
              >
                <input
                  type="checkbox"
                  aria-label={tr('启动后预取主题', 'Preload themes at startup')}
                  checked={!!a.startupThemes}
                  disabled={working || (!a.savedSession && !a.startupThemes)}
                  onChange={(e) =>
                    void run({ type: 'startupThemes', target: 'sync', enabled: e.target.checked })
                  }
                />
              </Entry>
              <Reveal>
                {a.startupFailed ? (
                  <small role="status">
                    {tr(
                      '预取未完成，请手动重连或获取主题更新。',
                      'Preload incomplete. Reconnect or get theme updates manually.'
                    )}
                  </small>
                ) : (
                  a.cachedThemes !== undefined && (
                    <small role="status">
                      {tr('当前连接已缓存主题 ', 'Themes cached for this connection · ') + a.cachedThemes}
                    </small>
                  )
                )}
              </Reveal>
            </>
          )}
        </Reveal>
      )}
      {a?.saved && (
        <Button
          icon="forgetCredentials"
          disabled={working}
          click={async () => {
            if (
              (await askUser({
                kind: 'remove',
                title: tr('忘记保存的连接？', 'Forget saved connection?'),
                description: tr(
                  '将断开服务并从本机移除保存的登录信息。',
                  'Disconnect and remove the saved login from this device.'
                ),
                confirm: tr('忘记', 'Forget'),
                danger: true
              })) === 'confirm'
            )
              void run({ type: 'forget', target: id })
          }}
        >
          {tr('忘记已保存的连接', 'Forget saved login')}
        </Button>
      )}
      {working && (
        <Button icon={XCircle} click={() => send(id, { type: 'cancel', target: id })}>
          {tr('取消请求', 'Cancel request')}
        </Button>
      )}
    </Card>
  )
}
export function FoliaLibrary({ m }: { m: Model }) {
  const { tr } = m
  const online = !!m.view?.accounts.sync.host && !m.view.accounts.sync.busy
  const [busy, wait] = useState(false)
  const [notice, tell] = useState('')
  async function transfer(
    action: 'read' | 'write' | 'download' | 'upload' | 'downloadAll' | 'writeMerged' | 'restoreServer'
  ) {
    if (busy) return
    wait(true)
    tell('')
    try {
      tell((await window.light.send({ type: 'foliaSync', action })) || '')
    } catch {
      tell(tr('传输失败，请重试。', 'Transfer failed. Please retry.'))
    } finally {
      wait(false)
    }
  }
  return (
    <section className="cx" aria-busy={busy}>
      <strong>{tr('Folia 主题同步库', 'Folia theme library')}</strong>
      <p>
        {tr(
          '按音源编号或歌曲信息匹配主题。导入 ZIP 或 JSON 时可跳过已有绑定。合并导出会将服务器和本地配色保存为 ZIP，同一标识保留较新记录。',
          'Match themes by source ID or song metadata. Skip existing bindings on ZIP or JSON import. Combined ZIP export keeps the newer palette per identifier from the server and this device.'
        )}
      </p>
      <div className="cx-actions">
        <button className="pill" disabled={busy} onClick={() => void transfer('read')}>
          {tr('导入同步库', 'Import library')}
        </button>
        <button className="pill" disabled={busy} onClick={() => void transfer('write')}>
          {tr('导出同步库', 'Export library')}
        </button>
        <button className="pill" disabled={busy || !online} onClick={() => void transfer('download')}>
          {tr('获取单曲配色', 'Get song colors')}
        </button>
        <button className="pill" disabled={busy || !online} onClick={() => void transfer('upload')}>
          {tr('上传单曲配色', 'Upload song colors')}
        </button>
        <button className="pill" disabled={busy || !online} onClick={() => void transfer('downloadAll')}>
          {tr('获取主题更新', 'Get theme updates')}
        </button>
        <button className="pill" disabled={busy || !online} onClick={() => void transfer('writeMerged')}>
          {tr('合并导出', 'Export combined library')}
        </button>
        <button className="pill" disabled={busy || !online} onClick={() => void transfer('restoreServer')}>
          {tr('从文件恢复服务器配色', 'Restore server colors from file')}
        </button>
      </div>
      <small>
        {online
          ? tr(
              '发送歌曲标识前会先确认。恢复服务器配色仅写入新增或更新的记录。',
              'Sharing song IDs requires confirmation. Server restore sends only new or updated palettes.'
            )
          : tr(
              '连接上方同步服务器后可收发当前歌曲的配色。',
              'Connect above to transfer the current song colors.'
            )}
      </small>
      <Reveal>{notice && <p role="status">{notice}</p>}</Reveal>
    </section>
  )
}
