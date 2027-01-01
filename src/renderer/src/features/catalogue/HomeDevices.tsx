import { CloudOff, MonitorSpeaker, Plug } from 'lucide-react'
import { remoteKeys, type HomeView } from '../../../../shared/home'
import { Icon, type IconName } from '../../ui/Controls'
import { ListViewport } from '../../ui/ListViewport'
import { Choice } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import { MediaEmpty } from './MediaDialog'

const remoteActions = {
  PreviousTrack: ['previous', '上一首', 'Previous'],
  PlayPause: ['playPause', '播放或暂停', 'Play / pause'],
  NextTrack: ['next', '下一首', 'Next'],
  Stop: ['stopPlayback', '停止', 'Stop']
} satisfies Record<(typeof remoteKeys)[number], [IconName, string, string]>

type Props = {
  en: boolean
  h: Pick<HomeView, 'sessions' | 'host'>
  enabled: boolean
  busy: boolean
  error: string
  back: () => void
  refresh: () => void
  refreshRow: React.ReactNode
  control: (value: string, key: (typeof remoteKeys)[number]) => void
}

export function HomeDevices({ en, h, enabled, busy, error, back, refresh, refreshRow, control }: Props) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const menu = useItemMenu()
  if (!h.host || !enabled)
    return (
      <MediaEmpty
        icon={CloudOff}
        title={
          h.host
            ? cn('当前媒体库不支持遥控', 'Remote control unavailable')
            : cn('尚未连接服务器', 'Server disconnected')
        }
      >
        <p>
          {cn(
            '连接 Jellyfin 或 Emby 后，即可遥控当前账户下的设备。',
            'Connect to Jellyfin or Emby to control your devices.'
          )}
        </p>
        <button className="hub-action strong" onClick={back}>
          <Plug />
          {h.host ? cn('返回曲库', 'Back to library') : cn('前往连接', 'Go to connection')}
        </button>
      </MediaEmpty>
    )
  return (
    <ListViewport en={en} className="hub-page scroll">
      <div className="hub-bar">
        <div className="hub-copy">
          <h3>{cn('我的设备', 'My devices')}</h3>
          <p>
            {cn(
              '仅显示本人可遥控的设备。操作会直接改变对应设备的播放。',
              'Controls affect playback on the selected device on your account.'
            )}
          </p>
        </div>
        <button className="hub-action" disabled={busy} onClick={refresh}>
          <Icon name="refreshDevices" />
          {cn('刷新设备', 'Refresh devices')}
        </button>
      </div>
      {refreshRow}
      {!h.sessions.length && !busy && !error && (
        <MediaEmpty icon={MonitorSpeaker} title={cn('暂无可遥控的设备', 'No controllable devices')}>
          <p>
            {cn(
              '在其他设备上打开对应客户端，然后刷新设备。',
              'Open the matching client on another device, then refresh.'
            )}
          </p>
        </MediaEmpty>
      )}
      {h.sessions.map((device) => (
        <div
          className="hub-device"
          key={device.id}
          role="group"
          aria-label={device.device}
          {...menu.bind('device:' + device.id)}
        >
          {menu.render('device:' + device.id, device.device, () =>
            remoteKeys.map((key) => {
              const [icon, zh, english] = remoteActions[key]
              return (
                <Choice key={key} icon={icon} disabled={busy} click={() => control(device.id, key)}>
                  {cn(zh, english)}
                </Choice>
              )
            })
          )}
          <div className="hub-bar">
            <span className="hub-badge">
              <MonitorSpeaker />
            </span>
            <div className="hub-copy">
              <b>{device.device}</b>
              <p>{device.title || cn('当前没有播放内容', 'Nothing playing')}</p>
            </div>
          </div>
          <div className="hub-buttons">
            {remoteKeys.map((key) => {
              const [icon, zh, english] = remoteActions[key]
              return (
                <button
                  disabled={busy}
                  key={key}
                  className={'hub-action' + (key === 'PlayPause' ? ' strong' : '')}
                  onClick={() => control(device.id, key)}
                >
                  <Icon name={icon} size={16} />
                  {cn(zh, english)}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </ListViewport>
  )
}
