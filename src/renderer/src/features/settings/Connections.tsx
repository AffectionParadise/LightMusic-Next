import { ListViewport } from '../../ui/ListViewport'
import { BusyIcon } from '../../ui/BusyIcon'
import { MenuButton, Choice } from '../../ui/Popups'
import { Icon as ControlIcon, Segments, type IconName } from '../../ui/Controls'
import { ColorButton } from '../../ui/ColorPicker'
import { ClearField, SpinnerField } from '../../ui/Inputs'
import { useEffect, useState, useRef, type ReactNode } from 'react'
import {
  AudioLines,
  Star,
  StarOff,
  ListMinus,
  ListPlus,
  Cable,
  Cast,
  Check,
  Cloud,
  Eraser,
  XCircle,
  HardDrive,
  LibraryBig,
  MessagesSquare,
  Plug,
  Radio,
  RefreshCw,
  Search,
  SlidersHorizontal,
  MonitorPlay,
  Unplug,
  type LucideIcon
} from 'lucide-react'
import {
  connectionDefaults,
  type ConnectionAction,
  type Account,
  type AccountState,
  type LibraryView,
  type ConnectionOptions,
  type ConnectionView,
  type ServiceState,
  type Endpoint
} from '../../../../shared/connections'
import type { Shared } from '../../App'
import type { SettingSection } from './SettingsPanel'
import { Reveal } from '../../ui/Disclosure'
import { askUser } from '../../ui/DecisionDialog'
import { ValidatedForm } from '../../ui/ValidatedForm'
import './connections.css'
import { ObsArtwork } from './ObsArtwork'

type Group = 'obs' | 'lyrics' | 'stage' | 'discord' | Account
type Tr = (zh: string, en: string) => string
const messages: Record<string, [string, string]> = {
  uncertain: ['服务器变更未能核对，请刷新后再操作。', 'Could not confirm the change. Refresh before trying again.'],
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
export function useConnections(visible: boolean) {
  const [view, show] = useState<ConnectionView>()
  const [feedback, tell] = useState<{ group: Group; code: string; error: boolean }>()
  const current = useRef(0)
  const original = useRef<ConnectionOptions | undefined>(undefined)
  useEffect(() => {
    if (!visible) return
    let live = true,
      fetching = false
    const poll = async () => {
      if (fetching) return
      fetching = true
      const stamp = current.current
      try {
        const v = await window.light.integration({ type: 'status' })
        if (live && stamp === current.current) {
          original.current ??= v.config
          show(v)
        }
      } catch {
        if (live) tell({ group: 'obs', code: 'network', error: true })
      } finally {
        fetching = false
      }
    }
    void poll()
    const timer = setInterval(poll, 1400)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [visible])
  useEffect(() => {
    if (!feedback || feedback.error) return
    const id = setTimeout(() => tell(undefined), 3800)
    return () => clearTimeout(id)
  }, [feedback])
  const send = async (group: Group, action: ConnectionAction) => {
    current.current++
    tell(undefined)
    try {
      const result = await window.light.integration(action)
      current.current++
      show(result)
      const code = result.error || result.notice
      if (code) tell({ group, code, error: !!result.error && result.error !== 'cancelled' })
      return !result.error
    } catch {
      tell({ group, code: 'network', error: true })
      return false
    }
  }
  const revert = () => {
    if (original.current && JSON.stringify(original.current) !== JSON.stringify(view?.config))
      return send('obs', { type: 'configure', patch: original.current })
    return true
  }
  return { view, send, feedback, revert }
}
type Model = ReturnType<typeof useConnections> & { tr: Tr; normal: boolean; en: boolean }
function Button({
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
function Entry({ label, children, help }: { label: string; children: ReactNode; help?: string }) {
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
function Field({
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
function Choices({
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
function Card({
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
            <span data-state={status}>{(status === 'starting' || status === 'busy') && <BusyIcon size={13} />}{state}</span>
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

function ServerLibrary({ account, en, tr, working, run }: {
  account: AccountState
  en: boolean
  tr: Tr
  working: boolean
  run: (action: ConnectionAction) => Promise<void>
}) {
  const { library, server, items } = account
  const [query, search] = useState(library?.value ?? '')
  const [kind, choose] = useState<LibraryView>('songs')
  const [playlistName, rename] = useState('')
  useEffect(() => rename(''), [library?.value, library?.view, account.host])
  const searchKinds: [LibraryView, string][] = [
    ['songs', tr('歌曲', 'Songs')], ['albums', tr('专辑', 'Albums')],
    ['artists', tr('歌手', 'Artists')], ['playlists', tr('歌单', 'Playlists')]
  ]
  const groups: [LibraryView, string][] = [
    ['newest', tr('最近添加', 'Recently added')], ['recent', tr('最近播放', 'Recently played')],
    ['alphabeticalByName', tr('所有专辑', 'All albums')], ['starred', tr('星标歌曲', 'Starred songs')],
    ['random', tr('随机歌曲', 'Random songs')]
  ]
  const browse = (view: LibraryView, value = '', page = 0) => run({ type: 'library', view, value, page })
  const name = library?.title || [...groups, ...searchKinds].find(([id]) => id === library?.view)?.[1]
  return <>
    <Reveal>{server && <small>
      {[server.server, server.version && 'Subsonic ' + server.version,
        server.stream === false && tr('无播放权限', 'Streaming denied'),
        server.download === false && tr('无下载权限', 'Downloads denied'),
        server.download === true && tr('允许下载', 'Downloads allowed'),
        server.folders.join(', '), server.extensions.join(', ')].filter(Boolean).join(' · ')}
    </small>}</Reveal>
    <div className="cx-actions">
      {groups.map(([id, label]) =>
        <button key={id} className="pill" disabled={working} aria-pressed={library?.view === id}
          onClick={() => void browse(id)}>{label}</button>)}
    </div>
    <div className="cx-actions">
      <label>
        <input type="checkbox" checked={!!account.reporting} disabled={working}
          onChange={e => void run({ type: 'serverReports', enabled: e.target.checked })} />
        {tr('本次连接上报正在播放和收听记录', 'Report playback and listens for this connection')}
      </label>
      <button className="pill" disabled={working} onClick={() => void run({ type: 'serverTargets' })}>
        {tr('载入我创建的歌单', 'Load my playlists')}
      </button>
      <Reveal>{account.owned && <small>
        {account.owned.length ? tr('从歌曲的更多菜单添加到歌单。', 'Add tracks from their More menu.') :
          tr('未找到本人创建的歌单。', 'No playlists owned by you.')}
      </small>}</Reveal>
      <Reveal>{account.reportFailed && <small role="status">
        {tr('上报失败，播放不受影响。', 'Reporting failed. Playback continues.')}
      </small>}</Reveal>
    </div>
    <Choices label={tr('搜索类别', 'Search category')} items={searchKinds} value={kind}
      select={next => choose(next as LibraryView)} />
    <form className="cx-find" onSubmit={e => { e.preventDefault(); if (!working) void browse(kind, query) }}>
      <ClearField aria-label={tr('搜索服务器曲库', 'Search server library')}
        placeholder={tr('输入关键词', 'Enter keywords')} value={query}
        maxLength={180} change={search} clearLabel={tr('清空关键词', 'Clear keywords')} />
      <button className="pill" disabled={working}><Search size={14} />{tr('搜索', 'Search')}</button>
    </form>
    <div className="cx-actions">
      <Reveal>{account.canGoBack &&
        <button className="pill" disabled={working} onClick={() => void run({ type: 'libraryBack' })}>
          {tr('返回', 'Back')}
        </button>}</Reveal>
      <Reveal>{library?.cover && <img alt="" width={48} height={48} src={library.cover} />}</Reveal>
      <b>{name}</b>
    </div>
    <Reveal>{library && (library.view === 'playlists' || library.revision) &&
      <form className="cx-find" onSubmit={e => {
        e.preventDefault()
        if (working || !playlistName.trim()) return
        void run(library.revision
          ? { type: 'serverRename', playlist: library.value, name: playlistName.trim() }
          : { type: 'serverCreate', name: playlistName.trim() })
      }}>
        <ClearField value={playlistName} maxLength={180} change={rename}
          aria-label={tr('服务器歌单名', 'Server playlist name')} placeholder={tr('新歌单名', 'New playlist name')}
          clearLabel={tr('清空歌单名', 'Clear playlist name')} />
        <button className="pill" disabled={working || !playlistName.trim()}>
          {library.revision ? tr('重命名', 'Rename') : tr('新建歌单', 'Create playlist')}
        </button>
        <Reveal>{library.revision && <button type="button" className="pill" disabled={working}
          onClick={() => void run({ type: 'serverDelete', playlist: library.value })}>
          {tr('删除歌单', 'Delete playlist')}
        </button>}</Reveal>
      </form>}</Reveal>
    <ListViewport en={en} className="cx-songs scroll" key={JSON.stringify([library?.view, library?.value, library?.page])}>
      {library?.entries.map(row => <div key={row.id}>
        <div><b data-tip={row.title}>{row.title}</b><small data-tip={row.artist}>{row.artist}</small></div>
        <button className="pill" disabled={working} onClick={() => void browse(row.view, row.id)}>
          {tr('查看', 'Open')}
        </button>
      </div>)}
      {items?.map(song => <div key={JSON.stringify([song.id, song.index])}>
        <div>
          <b data-tip={song.title}>{song.title}</b>
          <small data-tip={[song.artist, song.album].filter(Boolean).join(' · ')}>
            {[song.artist, song.album].filter(Boolean).join(' · ')}
          </small>
        </div>
        <Button icon="play" disabled={working || server?.stream === false}
          click={() => run({ type: 'listen', value: song.id })}>{tr('播放', 'Play')}</Button>
        <Button icon="remoteImport" disabled={working || server?.download === false}
          click={() => run({ type: 'import', value: song.id })}>{tr('导入', 'Import')}</Button>
        <MenuButton title={tr('更多', 'More') + ' · ' + song.title} disabled={working} content={<>
          <Choice icon={song.starred ? StarOff : Star}
            click={() => void run({ type: 'serverStar', song: song.id, index: song.index, value: !song.starred })}>
            {song.starred ? tr('取消服务器星标', 'Unstar on server') : tr('在服务器上星标', 'Star on server')}
          </Choice>
          {account.owned?.map(target => <Choice key={target.id} icon={ListPlus}
            click={() => void run({ type: 'serverAdd', playlist: target.id, song: song.id, index: song.index })}>
            {tr('添加到 ', 'Add to ') + target.name}
          </Choice>)}
          {library?.revision && song.index !== undefined && <Choice icon={ListMinus} danger
            click={() => void run({ type: 'serverRemove', playlist: library.value, song: song.id, index: song.index! })}>
            {tr('移出服务器歌单', 'Remove from server playlist')}
          </Choice>}
        </>}><ControlIcon name="more" size={16} /></MenuButton>
      </div>)}
      <Reveal>{!items?.length && !library?.entries.length &&
        <small>{tr('当前没有结果，试试其他关键词。', 'No results. Try a different query.')}</small>}</Reveal>
    </ListViewport>
    <Reveal>{library && (library.more || library.page > 0) && <div className="cx-actions">
      <button className="pill" disabled={working || !library.page}
        onClick={() => void browse(library.view, library.value, library.page - 1)}>{tr('上一页', 'Previous')}</button>
      <span>{library.page + 1}</span>
      <button className="pill" disabled={working || !library.more}
        onClick={() => void browse(library.view, library.value, library.page + 1)}>{tr('下一页', 'Next')}</button>
    </div>}</Reveal>
  </>
}

function AccountCard({ m, id }: { m: Model; id: Account }) {
  const { view, send, tr } = m,
    a = view?.accounts[id],
    sync = id === 'sync'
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
            <label>
              <span>{tr('服务地址', 'Server URL')}</span>
              <input
                required
                type="url"
                placeholder="https://…"
                value={address}
                maxLength={1024}
                onChange={(e) => host(e.target.value)}
              />
            </label>
            {!sync && (
              <label>
                <span>{tr('用户名', 'Username')}</span>
                <input required maxLength={140} value={username} onChange={(e) => user(e.target.value)} />
              </label>
            )}
            <label>
              <span>{sync ? tr('访问令牌', 'Access token') : tr('密码', 'Password')}</span>
              <input
                required
                type="password"
                autoComplete="new-password"
                maxLength={2048}
                value={secret}
                onChange={(e) => password(e.target.value)}
              />
            </label>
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
      {sync && <Reveal>{(a?.host || a?.startupThemes) && <>
        <Entry label={tr('启动后预取主题', 'Preload themes at startup')}
          help={a.savedSession || a.startupThemes
            ? tr('启动后重连一次，仅读取服务器主题到内存。不会上传或自动应用。断开后清空并关闭预取。',
              'Reconnect once at startup and read server themes into memory. No upload or automatic changes. Disconnect to clear and disable.')
            : tr('需要先记住此连接。', 'Remember this connection first.')}>
          <input type="checkbox" aria-label={tr('启动后预取主题', 'Preload themes at startup')}
            checked={!!a.startupThemes} disabled={working || (!a.savedSession && !a.startupThemes)}
            onChange={e => void run({ type: 'startupThemes', target: 'sync', enabled: e.target.checked })} />
        </Entry>
        <Reveal>{a.startupFailed
          ? <small role="status">{tr('预取未完成，请手动重连或获取主题更新。', 'Preload incomplete. Reconnect or get theme updates manually.')}</small>
          : a.cachedThemes !== undefined && <small role="status">{tr('当前连接已缓存主题 ', 'Themes cached for this connection · ') + a.cachedThemes}</small>}</Reveal>
      </>}</Reveal>}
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
function tool(m: Model, id: Group) {
  const { view, tr, send } = m,
    c = view?.config ?? connectionDefaults
  const change = (patch: Partial<ConnectionOptions>) => send(id, { type: 'configure', patch })
  function toggle(key: keyof ConnectionOptions, label: string, help: string) {
    return (
      <Entry label={label} help={help}>
        <input
          type="checkbox"
          aria-label={label}
          checked={!!c[key]}
          onChange={(e) => change({ [key]: e.target.checked })}
        />
      </Entry>
    )
  }
  function number(key: keyof ConnectionOptions, label: string, help: string, min?: number, max?: number) {
    return (
      <Entry label={label} help={help}>
        <Field
          label={label}
          value={Number(c[key])}
          min={min}
          max={max}
          commit={(n) => change({ [key]: n })}
        />
      </Entry>
    )
  }
  function options(key: keyof ConnectionOptions, label: string, items: [string, string][], help: string) {
    return (
      <Entry label={label} help={help}>
        <Choices label={label} items={items} value={String(c[key])} select={(k) => change({ [key]: k })} />
      </Entry>
    )
  }
  return { c, tr, change, toggle, number, options }
}
function Address({ id, m }: { id: Endpoint; m: Model }) {
  const { c, number, tr } = tool(m, id)
  const key = (id + 'Port') as 'obsPort' | 'stagePort' | 'lyricsPort'
  const active = m.view?.services[id] === 'active'
  const url =
    'http://127.0.0.1:' + c[key] + (id === 'lyrics' ? '/v1/lyric' : id === 'obs' ? '/obs#••••••' : '')
  return (
    <>
      {number(
        key,
        tr('本机端口', 'Local port'),
        tr(
          '仅监听 127.0.0.1。修改后立即重连。',
          'Listens on 127.0.0.1 only. Changing the port restarts the service.'
        )
      )}
      <div className="cx-url">
        <code>{url}</code>
        {id === 'stage' && (
          <Button icon="copyUrl" disabled={!active} click={() => m.send(id, { type: 'copyStageAddress' })}>
            {tr('复制地址', 'Copy URL')}
          </Button>
        )}
        <Button icon={id === 'stage' ? 'copyToken' : 'copyUrl'} disabled={!active} click={() => m.send(id, { type: 'copy', target: id })}>
          {id === 'stage' ? tr('复制令牌', 'Copy token') : tr('复制地址', 'Copy URL')}
        </Button>
        {id !== 'lyrics' && (
          <Button
            icon="rotateToken"
            disabled={!active}
            click={async () => {
              if (
                (await askUser({
                  kind: 'settings',
                  title: tr('更新访问令牌？', 'Rotate access token?'),
                  description: tr(
                    '现有连接将失效。请在使用此服务的应用中更新地址或令牌。',
                    'Existing clients will need the new address or token.'
                  ),
                  confirm: tr('更新', 'Rotate'),
                  danger: true
                })) === 'confirm'
              )
                void m.send(id, { type: 'rotate', target: id })
            }}
          >
            {tr('重置令牌', 'Rotate')}
          </Button>
        )}
      </div>
    </>
  )
}
function Output({ m }: { m: Model }) {
  const { c, tr, change, number, toggle, options } = tool(m, 'obs')
  const folia = c.layout === 'folia' && !m.normal
  const view = m.view
  return (
    <Card
      m={m}
      id="obs"
      title={tr('OBS 浏览器源', 'OBS browser source')}
      icon={Cast}
      enabled={c.obs}
      toggle={(v) => change({ obs: v })}
      extra={
        c.obs ? (
          <small>
            {view?.clients || 0} {tr('个客户端', 'clients')}
          </small>
        ) : null
      }
      detail={tr(
        '输出独立歌词画面。主窗口最小化或切换页面时，直播继续。',
        'A separate lyric feed keeps running when you switch pages or minimize the player.'
      )}
    >
      <Address m={m} id="obs" />
      <div
        className="cx-monitor"
        data-clear={c.transparent}
        style={{ color: c.color, textAlign: c.alignment }}
      >
        <div>
          <span>{view?.external ? tr('外部舞台', 'External stage') : tr('本机播放', 'Local player')}</span>
          <Button
            icon={MonitorPlay}
            disabled={view?.services.obs !== 'active'}
            click={() => m.send('obs', { type: 'preview' })}
          >
            {tr('打开实时预览', 'Live preview')}
          </Button>
        </div>
        <b style={{ fontSize: Math.min(36, Math.max(15, c.size * 0.42)) }}>
          {view?.line || view?.title || tr('等待播放', 'Waiting for playback')}
        </b>
      </div>
      {options(
        'layout',
        tr('画面布局', 'Layout'),
        [
          ['line', tr('单行', 'Single')],
          ['pair', tr('当前与下一行', 'Current & next')],
          ['folia', 'Folia']
        ],
        c.layout === 'folia'
          ? tr(
              '跟随播放页的 Folia 样式与参数。普通样式或无时间轴时使用单行。',
              'Uses the player’s Folia style and tuning. Falls back to one line for normal or untimed lyrics.'
            )
          : tr('单行只显示当前歌词。双行在下方预告下一句。', 'Single shows the current line. Current & next adds the upcoming line below it.')
      )}
      <Reveal>
        {!folia && (
          <div>
            {options('alignment', tr('文字对齐', 'Text alignment'), [
              ['left', tr('左', 'Left')],
              ['center', tr('居中', 'Center')],
              ['right', tr('右', 'Right')]
            ], tr('调整直播画面中的文字位置，播放页和桌面歌词保持原样。', 'Align text in the overlay. Player and desktop lyrics keep their own alignment.'))}
            {number(
              'size',
              tr('字号（像素）', 'Font size (px)'),
              tr('按 OBS 画布像素设置主歌词大小。', 'Main lyric size in browser source pixels.'),
              18,
              144
            )}
            {toggle(
              'showSong',
              tr('显示曲名与歌手', 'Song and artist'),
              tr('在歌词上方显示当前曲目信息。', 'Show playback metadata above lyrics.')
            )}
          </div>
        )}
      </Reveal>
      {options('secondary', tr('副歌词', 'Secondary line'), [
        ['translation', tr('翻译', 'Translation')],
        ['roman', tr('罗马音', 'Romaji')],
        ['both', tr('两者', 'Both')],
        ['stage', tr('跟随舞台', 'Follow stage')],
        ['off', tr('关闭', 'Off')]
      ], tr('可同时显示罗马音和译文，缺少的副轨自动略过。字体与字重沿用歌词设置，外部浏览器使用可用的本机字体。', 'Show romaji and translation together. Missing tracks are skipped. OBS follows lyric font and weight settings using available local fonts.'))}
      <Reveal>{folia && <div>
        {options('obsPalette',tr('舞台配色','Stage palette'),[
          ['follow',tr('跟随播放页','Follow player')],['custom',tr('独立','Custom')],['cover',tr('封面取色','Cover')]
        ],tr('封面取色只传递颜色。没有可用封面时使用下方强调色。','Cover mode shares only a color. Missing covers use the accent below.'))}
        <Reveal>{c.obsPalette!=='follow' && <div>
          {(['obsAccent','obsBackground'] as const).map(field=>{
            const name=field==='obsAccent'?tr('舞台强调色','Stage accent'):tr('舞台背景色','Stage background')
            return <Entry key={field} label={name} help={tr('仅影响 OBS 的 Folia 配色。','Only affects the Folia palette in OBS.')}>
              <ColorButton field={field} title={name} en={m.en} value={c[field]} change={value=>change({[field]:value})}/>
            </Entry>
          })}
        </div>}</Reveal>
      </div>}</Reveal>
      <Entry
        label={tr('文字颜色', 'Text color')}
        help={tr(
          '普通布局使用此颜色，Folia 效果可自定配色。',
          'Plain layouts use this color. Effects may override it.'
        )}
      >
        <ColorButton
          title={tr('文字颜色', 'Text color')}
          en={m.en}
          field="obsColor"
          value={c.color}
          change={(color) => change({ color })}
        />
      </Entry>
      {number(
        'delay',
        tr('补偿延迟（毫秒）', 'Output delay (ms)'),
        tr(
          '正值延后画面，负值提前。只影响直播输出。',
          'Positive values delay the image. Only affects broadcast output.'
        ),
        -5000,
        5000
      )}
      {toggle(
        'transparent',
        tr('透明背景', 'Transparent background'),
        tr('关闭后使用深色底，适合单独投屏。', 'Turn off for a dark backdrop on a separate display.')
      )}
      {toggle(
        'hidePaused',
        tr('暂停时隐藏', 'Hide on pause'),
        tr('暂停时淡出直播画面，继续播放后恢复。', 'Fade out while paused and restore on resume.')
      )}
      {toggle(
        'keepMotion',
        tr('直播时保持主窗口动画', 'Keep player animation active'),
        tr(
          '有客户端连接时暂停后台节流，断开后恢复原设置。会增加功耗。',
          'Suspend background throttling while connected. This uses more power.'
        )
      )}
      <ObsArtwork tr={tr}/>
      <details>
        <summary>
          <SlidersHorizontal size={15} />
          {tr('在 OBS 中添加浏览器源', 'Add a browser source in OBS')}
        </summary>
        <ol>
          <li>
            {tr(
              '复制上方完整地址。地址含令牌，仅供本机使用。',
              'Copy the full URL. It contains a token for local use only.'
            )}
          </li>
          <li>
            {tr(
              '在 OBS 来源中添加“浏览器”，取消“本地文件”，粘贴地址。',
              'Add a Browser source, turn off Local file, then paste the URL.'
            )}
          </li>
          <li>
            {tr(
              '单行建议 1920 × 320，Folia 建议 1920 × 1080。保持轻音运行。',
              'Try 1920 × 320 for one line or 1920 × 1080 for Folia. Keep LightMusic open.'
            )}
          </li>
        </ol>
      </details>
    </Card>
  )
}
function Input({ m }: { m: Model }) {
  const { c, tr, change, number, toggle, options } = tool(m, 'stage')
  return (
    <Card
      m={m}
      id="stage"
      title={tr('外部舞台模式', 'External stage')}
      enabled={c.stage}
      toggle={(v) => change({ stage: v })}
      icon={Radio}
      detail={tr(
        '让 OBS 与歌词接口跟随外部播放器。等待输入时使用本机歌词，不改变播放队列。',
        'Route external lyrics to OBS and the lyric API. Local lyrics remain available until input arrives. Your queue stays intact.'
      )}
    >
      {options('source', tr('输入来源', 'Input source'), [
        ['api', 'Stage API'],
        ['now', 'Now Playing'],
        ['cap', 'PlayerCap']
      ], tr('Stage API 接收其他程序推送的歌词。另两项连接本机播放器服务，端口需与服务设置一致。', 'Stage API accepts lyrics sent by other apps. The other options connect to a local player service using its configured port.'))}
      <Reveal>
        {c.source === 'api' && (
          <>
            <Address m={m} id="stage" />
            {toggle(
              'stagePlayerRead',
              tr('允许读取播放器与队列', 'Share player status and queue'),
              tr('持有舞台令牌的本机工具可读取曲名、播放位置和队列，并订阅变化。隐私模式暂停共享。',
                'Local tools with the stage token can read titles, playback time and the queue and subscribe to updates. Private mode stops sharing.')
            )}
            <small>
              {tr(
                '使用 Bearer 令牌提交歌词到 POST /stage/lyrics，进度更新发送到 /stage/lyrics/clock。',
                'Use a Bearer token with POST /stage/lyrics and /stage/lyrics/clock.'
              )}
            </small>
          </>
        )}
      </Reveal>
      <Reveal>
        {c.source === 'now' &&
          number(
            'nowPort',
            'Now Playing',
            tr(
              '连接本机 /api/ws/lyric，自动跟随切歌和播放进度。',
              'Follow tracks and playback over the local /api/ws/lyric socket.'
            )
          )}
      </Reveal>
      <Reveal>
        {c.source === 'cap' && (
          <>
            {number(
              'capPort',
              'PlayerCap',
              tr('连接本机服务。默认端口为 8765。', 'Connect to the local service on port 8765 by default.')
            )}
            <Entry
              label={tr('跟随播放器', 'Follow player')}
              help={tr('选项由 PlayerCap 的服务状态提供。', 'Players are listed by the connected service.')}
            >
              <select
                value={c.player}
                aria-label={tr('跟随播放器', 'Follow player')}
                onChange={(e) => change({ player: e.target.value })}
              >
                <option value="">{tr('自动', 'Automatic')}</option>
                {[...new Set([c.player, ...(m.view?.players ?? [])])].filter(Boolean).map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </Entry>
            {options(
              'basis',
              tr('时间轴', 'Timeline'),
              [
                ['play_time', 'play_time'],
                ['timestamp', 'timestamp']
              ],
              tr(
                'play_time 包含播放器补偿，timestamp 使用原始时间。',
                'play_time includes the player offset. timestamp uses original timings.'
              )
            )}
            {toggle(
              'sticky',
              tr('保留最后的歌词', 'Keep last lyrics'),
              tr(
                '播放器清空或断开时，停留在最后一行。',
                'Keep the last line if the player clears or disconnects.'
              )
            )}
          </>
        )}
      </Reveal>
      <div className="cx-url">
        <AudioLines size={16} />
        <code>
          {m.view?.external
            ? m.view.title || tr('已接收歌词', 'Lyrics received')
            : tr('等待外部输入', 'Waiting for input')}
        </code>
        <Button icon={Eraser} disabled={!m.view?.external} click={() => m.send('stage', { type: 'clear' })}>
          {tr('清空输入', 'Clear input')}
        </Button>
      </div>
    </Card>
  )
}
function FoliaLibrary({ m }: { m: Model }) {
  const { tr } = m
  const online = !!m.view?.accounts.sync.host && !m.view.accounts.sync.busy
  const [busy, wait] = useState(false)
  const [notice, tell] = useState('')
  async function transfer(action: 'read' | 'write' | 'download' | 'upload' | 'downloadAll' | 'writeMerged' | 'restoreServer') {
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
        <button className="pill" disabled={busy} onClick={() => void transfer('read')}>{tr('导入同步库', 'Import library')}</button>
        <button className="pill" disabled={busy} onClick={() => void transfer('write')}>{tr('导出同步库', 'Export library')}</button>
        <button className="pill" disabled={busy || !online} onClick={() => void transfer('download')}>{tr('获取单曲配色', 'Get song colors')}</button>
        <button className="pill" disabled={busy || !online} onClick={() => void transfer('upload')}>{tr('上传单曲配色', 'Upload song colors')}</button>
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
          ? tr('发送歌曲标识前会先确认。恢复服务器配色仅写入新增或更新的记录。', 'Sharing song IDs requires confirmation. Server restore sends only new or updated palettes.')
          : tr('连接上方同步服务器后可收发当前歌曲的配色。', 'Connect above to transfer the current song colors.')}
      </small>
      <Reveal>{notice && <p role="status">{notice}</p>}</Reveal>
    </section>
  )
}

function Discord({ m }: { m: Model }) {
  const { tr, c, toggle, change } = tool(m, 'discord')
  const [editing, edit] = useState(false),
    [id, update] = useState('')
  const valid = /^\d{16,24}$/.test(id.trim())
  return (
    <Card
      m={m}
      id="discord"
      title="Discord Rich Presence"
      enabled={editing || c.discord}
      toggle={(v) => {
        edit(v)
        update(c.appId)
        if (!v) void change({ discord: false })
      }}
      icon={MessagesSquare}
      detail={tr(
        '在 Discord 桌面端分享歌曲，默认暂停时清除动态。隐私模式下停止分享。',
        'Share your song with the Discord desktop app. Clears by default on pause and always in private mode.'
      )}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (valid && (await change({ appId: id.trim(), discord: true }))) edit(false)
        }}
      >
        <label>
          <span>{tr('应用 ID（16 至 24 位数字）', 'Application ID (16–24 digits)')}</span>
          <input
            inputMode="numeric"
            aria-label={tr('Discord 应用 ID', 'Discord Application ID')}
            maxLength={24}
            value={editing ? id : c.appId}
            onChange={(e) => {
              edit(true)
              update(e.target.value)
            }}
          />
        </label>
        <small>
          {tr(
            '使用你在 Discord 开发者门户创建的应用 ID。无需提供密钥或用户令牌。',
            'Enter your application ID from the Discord developer portal. No client secret or user token is needed.'
          )}
        </small>
        {editing && (
          <button disabled={!valid} className="pill primary">
            <Plug size={14} />
            {tr('应用并连接', 'Apply & connect')}
          </button>
        )}
      </form>
      {toggle(
        'shareArtist',
        tr('分享歌手', 'Share artist'),
        tr('将歌手姓名添加到活动状态。', 'Include the artist in the activity.')
      )}
      {toggle(
        'shareAlbum',
        tr('分享专辑', 'Share album'),
        tr('在歌手旁显示专辑名称。', 'Include the album title.')
      )}
      {toggle(
        'sharePaused',
        tr('暂停时保留动态', 'Keep activity on pause'),
        tr('暂停后显示暂停标记并隐藏计时。', 'Show a paused label without a timer.')
      )}
      {toggle(
        'shareCover',
        tr('分享公开封面', 'Share public artwork'),
        tr('仅向 Discord 发送可识别的 QQ 音乐和网易云音乐公开专辑图地址。', 'Send only recognized public QQ Music and NetEase album image URLs to Discord.')
      )}
      {toggle(
        'showTime',
        tr('显示已播放时间', 'Show elapsed time'),
        tr('根据当前位置和播放速度计算。', 'Calculated from the playback position and speed.')
      )}
    </Card>
  )
}
function LyricsApi({ m }: { m: Model }) {
  const { c, tr, change, toggle } = tool(m, 'lyrics')
  return (
    <Card
      m={m}
      id="lyrics"
      icon={Cable}
      title={tr('本机歌词接口', 'Local lyric API')}
      enabled={c.lyrics}
      toggle={(v) => change({ lyrics: v })}
      detail={tr(
        '允许本机应用免令牌读取当前歌词 JSON。接口只读，默认端口为 32109。',
        'Local apps can read lyric JSON without a token. Read only, on port 32109 by default.'
      )}
    >
      <Address m={m} id="lyrics" />
      {toggle(
        'translations',
        tr('输出翻译和罗马音', 'Translation and romaji'),
        tr(
          '未提供的字段会省略。此开关不影响播放页。',
          'Omit missing fields. The player display stays unchanged.'
        )
      )}
      {toggle(
        'words',
        tr('保留逐字时间', 'Word timing'),
        tr(
          '提供音源已有的逐字时间。关闭后仅返回行时间。',
          'Include available word timings, or use line timings only.'
        )
      )}
    </Card>
  )
}
export function connectionSections(
  en: boolean,
  s: Shared['s'],
  open: Shared['open'],
  model: ReturnType<typeof useConnections>
): SettingSection[] {
  const tr: Tr = (a, b) => (en ? b : a)
  const m = { ...model, tr, en, normal: s.prefs.style === 'normal' }
  return [
    {
      title: tr('直播输出', 'Broadcast'),
      keywords:
        'OBS 浏览器源 直播 透明背景 推流 投屏 浏览器源 字号 颜色 延迟 browser source transparent streaming overlay delay',
      entries: [tr('OBS 浏览器源', 'OBS browser source')],
      body: <Output m={m} />
    },
    {
      title: tr('歌词接口', 'Lyric API'),
      keywords: '接口 API 32109 只读 JSON 翻译 逐字 罗马音 lyric',
      body: <LyricsApi m={m} />
    },
    {
      title: tr('舞台输入', 'Stage input'),
      keywords: '舞台模式 外部 输入 PlayerCap Stage API Now Playing timestamp WebSocket 8765 9863',
      body: <Input m={m} />
    },
    {
      title: tr('音乐服务', 'Music services'),
      keywords: 'Navidrome Subsonic OpenSubsonic Jellyfin Emby Plex WebDAV Nextcloud ownCloud 自建 媒体库 家庭音乐库 局域网 服务器 本地音乐',
      entries: ['Navidrome', 'Jellyfin', 'Emby', 'Plex', 'Subsonic', 'WebDAV'],
      body: (
        <>
          <AccountCard m={m} id="navidrome" />
          <section className="cx">
            <div className="cx-head">
              <i>
                <HardDrive size={20} />
              </i>
              <div>
                <strong>{tr('家庭媒体库', 'Home library')}</strong>
                <small>
                  {s.home?.host ||
                    tr(
                      'Jellyfin、Emby、Plex、Subsonic、WebDAV 与播放书签。',
                      'Jellyfin, Emby, Plex, Subsonic, WebDAV and bookmarks.'
                    )}
                </small>
              </div>
              <Button icon="homeLibrary" click={() => open('homeLibrary')}>
                {tr('管理', 'Manage')}
              </Button>
            </div>
          </section>
        </>
      )
    },
    {
      title: tr('同步与动态', 'Sync & presence'),
      keywords: 'Folia 视觉 动效 同步服务器 主题同步库 单曲配色 导入 导出 ZIP JSON R2 sync server theme library Discord Rich Presence 动态 分享 配置',
      entries: [tr('Folia 同步服务器', 'Folia sync server'), tr('Folia 主题同步库', 'Folia theme library'), 'Discord Rich Presence'],
      body: (
        <>
          <AccountCard m={m} id="sync" />
          <FoliaLibrary m={m} />
          <Discord m={m} />
        </>
      )
    }
  ]
}
