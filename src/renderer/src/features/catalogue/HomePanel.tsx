import { ListViewport } from '../../ui/ListViewport'
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { choice, recall, useRecord } from '../../ui/browseMemory'
import { useBrowsePosition } from '../../ui/useBrowsePosition'
import { viewId } from '../../../../core/browseMemory'
import {
  BookMarked,
  CircleCheck,
  Folder,
  User,
  House,
  LockKeyhole,
  MonitorSpeaker,
  Music2,
  Plug,
  PlugZap,
  Search,
  SearchX,
  Server,
  Unplug
} from 'lucide-react'
import type { Shared } from '../../lib/appContract'
import { Icon } from '../../ui/Controls'
import { Choice, MenuButton } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import { LazyTail, ListEnd } from '../../ui/LazyTail'
import { askUser } from '../../ui/DecisionDialog'
import { ValidatedForm } from '../../ui/ValidatedForm'
import { FormInput } from '../../ui/Inputs'
import { homeNames, homeProtocols, needsUsername, supportsRemote, type HomeCommand, type HomeProtocol } from '../../../../shared/home'
import { HomeProgress } from './HomeProgress'
import { homeRefreshRow, useHomeRefresh } from './HomeRefresh'
import { HomeDevices } from './HomeDevices'
import { MediaDialog, MediaEmpty, MediaFeedback, MediaIntro, MediaSearch, useMediaTask } from './MediaDialog'

// 只为协议增减字段做高度过渡。缩放和中英文换行必须立即采用新行高。
function ConnectionSection({ protocol, children }: { protocol: HomeProtocol; children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const content = body.current!
    const frame = content.parentElement!
    let first = true
    const observer = new ResizeObserver(([entry]) => {
      frame.toggleAttribute('data-switch', first && frame.style.getPropertyValue('--section-height') !== '')
      first = false
      frame.style.setProperty('--section-height', entry.borderBoxSize[0].blockSize + 'px')
    })
    observer.observe(content, { box: 'border-box' })
    return () => observer.disconnect()
  }, [protocol])
  return (
    <div className="hub-section">
      <div ref={body}>{children}</div>
    </div>
  )
}

export function HomePanel({ s, en, open, send, set }: Shared) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const h = s.home
  const connectionId = useId()
  const menu = useItemMenu()
  const [tab, choose] = useState(() => Number(choice('tab', 'home.tab', ['0','1','2'], '0')))
  const [selected, select] = useState<HomeProtocol>('jellyfin')
  const [credentialRevision, resetCredential] = useState(0)
  const protocol = h?.protocol || selected
  const name = homeNames[protocol]
  const remote = supportsRemote(protocol)
  const accountLabel = protocol === 'emby'
    ? cn('本人用户 ID（可选）', 'Your user ID (optional)')
    : cn('用户名', 'Username')
  const password = protocol === 'webdav' || protocol === 'subsonic'
  const credential = password
    ? cn('密码或应用密码', 'Password or app password')
    : protocol === 'openSubsonic' ? 'API Key' : cn('用户令牌', 'User token')
  const host = viewId([protocol, h?.host, h?.folder].join('.'))
  const currentDraft = () => ({ host, text: h?.query || (h?.host && protocol !== 'webdav' ? recall('search', 'home.' + host) : '') || '' })
  const [draft, setDraft] = useState(currentDraft)
  if (draft.host !== host) setDraft(currentDraft())
  const query = draft.text
  const search = (text: string) => setDraft({ host, text })
  const tracks = useRef<HTMLDivElement>(null)
  useRecord('tab', 'home.tab', String(tab))
  useRecord('search', 'home.' + host, query, !!h?.host)
  useBrowsePosition(tracks, tab === 0 && h?.items.length ? 'home.' + host + '.' + viewId(h.query) : '')
  const task = useMediaTask(en, h?.busy)
  const deviceView = h?.host && tab === 1 && remote ? host : ''
  useHomeRefresh(s.prefs.homeRefreshSeconds, host, !!deviceView && !task.busy)
  const act = (
    action: HomeCommand['action'],
    opts: Omit<HomeCommand, 'type' | 'action'> = {},
    status = cn('处理中…', 'Working…')
  ) => task.run({ type: 'home', action, ...opts }, status)
  const save = (value: string) => {
    task.clear()
    send({ type: 'home', action: 'download', value })
  }
  const refresh = () => act('sessions', {}, cn('正在查找设备…', 'Finding devices…'))
  // 从浏览记忆直接进入遥控页也需首次查询。按此次访问去重，任务结束或失败不会触发重试。
  const onEnterDevices = useEffectEvent(refresh)
  const visited = useRef('')
  useEffect(() => {
    if (!deviceView) visited.current = ''
    else if (!task.busy && visited.current !== deviceView) {
      visited.current = deviceView
      void onEnterDevices()
    }
  }, [deviceView, task.busy])
  if (!h) return null
  const connecting = tab === 0 && !h.host
  const feedback = <MediaFeedback en={en} task={task} cancel={() => send({ type: 'home', action: 'cancel' })} />
  const connect = cn('正在连接服务器…', 'Connecting…')
  const browse = (value: string) => act('browse', { value: value.trim() }, cn('正在搜索…', 'Searching…'))
  const forget = h.saved && (
    <button
      type="button"
      className="hub-action quiet"
      disabled={task.busy}
      onClick={async () => {
        const answer = await askUser({
          kind: 'settings',
          title: cn('清除保存的凭证？', 'Forget saved credentials?'),
          description: cn(
            '将断开当前连接，并清除保存的凭证。下次连接时需要重新输入凭证。',
            'This disconnects the server and removes the saved credentials. You will need to enter your credentials again.'
          ),
          danger: true,
          confirm: cn('清除凭证', 'Forget credentials')
        })
        if (answer === 'confirm') {
          search('')
          void act('forget')
        }
      }}
    >
      <Icon name="forgetCredentials" />
      {cn('清除保存的凭证', 'Forget credentials')}
    </button>
  )
  return (
    <MediaDialog
      en={en}
      title={cn('家庭媒体库', 'Home library')}
      icon={House}
      close={() => open('')}
      choices={[
        [Server, name],
        [MonitorSpeaker, cn('遥控设备', 'Remote')],
        [BookMarked, cn('进度与书签', 'Progress & bookmarks')]
      ]}
      active={tab}
      choose={choose}
      task={task}
    >
      {!connecting && feedback}
      {connecting && (
        <MediaIntro
          homeAction={
            <button form={connectionId} disabled={task.busy} className="hub-action strong" type="submit">
              <Plug />
              {cn('连接服务器', 'Connect')}
            </button>
          }
          caption={cn('你的私人曲库', 'Your private library')}
          icon={Music2}
          hint={cn(
            '浏览家里的音乐，保存到本地，或遥控自己的播放设备。',
            'Browse music, save tracks locally and control your own devices.'
          )}
        >
          {feedback}
          <ConnectionSection protocol={protocol}>
            <h3 className="hub-type">
              {cn('媒体库类型', 'Library type')}
              <MenuButton
                cls="hub-action"
                title={cn('媒体库类型', 'Library type')}
                disabled={task.busy}
                content={homeProtocols.map((key) => (
                  <Choice key={key} icon={Server} active={protocol === key} click={() => {
                    select(key)
                    task.clear()
                  }}>
                    {homeNames[key]}
                  </Choice>
                ))}
              >
                <Server size={16} />{name}<Icon name="down" size={14} />
              </MenuButton>
            </h3>
            <p key={protocol}>
              {protocol === 'webdav'
                ? cn('填写 HTTPS 音乐目录地址，建议使用独立应用密码。', 'Use the HTTPS URL of your music folder and a dedicated app password.')
                : protocol === 'openSubsonic'
                  ? cn('仅连接可信 HTTPS 服务。此协议会将 API Key 放入查询参数，请避免服务器记录查询串。', 'Use trusted HTTPS only. This protocol sends the API key in the query. Disable query logging.')
                  : cn('仅连接你信任的 HTTPS 服务器，使用本人的凭证。', 'Use your own credentials with a trusted HTTPS server.')}
            </p>
          </ConnectionSection>
          {h.saved && (
            <div className="hub-buttons">
              <button
                className="hub-action"
                disabled={task.busy}
                onClick={() => void act('reconnect', {}, connect)}
              >
                <PlugZap />
                {cn('连接已保存的服务器', 'Reconnect')}
              </button>
              {forget}
            </div>
          )}
          <ValidatedForm
            id={connectionId}
            en={en}
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault()
              if (task.busy) return
              const form = new FormData(e.currentTarget)
              void act(
                'connect',
                {
                  address: String(form.get('url')).trim(),
                  protocol,
                  username: String(form.get('username') ?? '').trim(),
                  token: password ? String(form.get('token')) : String(form.get('token')).trim(),
                  save: form.has('save')
                },
                connect
              )
              const token = e.currentTarget.elements.namedItem('token')
              if (token instanceof HTMLInputElement) token.value = ''
              resetCredential((revision) => revision + 1)
              search('')
            }}
          >
            <ConnectionSection protocol={protocol}>
              <div className="hub-field">
                <label htmlFor="home-server">{cn('服务器地址', 'Server address')}</label>
                <span className="hub-input">
                  <Server aria-hidden="true" />
                  <FormInput
                    required
                    key={protocol}
                    id="home-server"
                    type="url"
                    name="url"
                    clearLabel={cn('清空地址', 'Clear address')}
                    maxLength={2048}
                    disabled={task.busy}
                    onChange={task.clear}
                    placeholder={protocol === 'emby' ? 'https://media.example.org/emby/' : protocol === 'webdav' ? 'https://cloud.example.org/dav/Music/' : 'https://media.example.org/'}
                    aria-label={cn('服务器地址', 'Server address')}
                  />
                </span>
              </div>
              {(needsUsername(protocol) || protocol === 'emby') && (
                <div className="hub-field">
                  <label htmlFor="home-account">{accountLabel}</label>
                  <span className="hub-input">
                    <User aria-hidden="true" />
                    <FormInput
                      key={protocol}
                      id="home-account"
                      required={needsUsername(protocol)}
                      name="username"
                      maxLength={128}
                      disabled={task.busy}
                      clearLabel={protocol === 'emby' ? cn('清空用户 ID', 'Clear user ID') : cn('清空用户名', 'Clear username')}
                      onChange={task.clear}
                      aria-label={accountLabel}
                    />
                  </span>
                </div>
              )}
            </ConnectionSection>
            <div className="hub-field">
              <label htmlFor="home-credential">{credential}</label>
              <span className="hub-input">
                <LockKeyhole aria-hidden="true" />
                <FormInput
                  required
                  key={protocol + credentialRevision}
                  id="home-credential"
                  type="password"
                  name="token"
                  clearLabel={password ? cn('清空密码', 'Clear password') : protocol === 'openSubsonic'
                    ? cn('清空 API Key', 'Clear API key')
                    : cn('清空令牌', 'Clear token')}
                  autoComplete="off"
                  maxLength={512}
                  disabled={task.busy}
                  onChange={task.clear}
                  placeholder={credential}
                  aria-label={credential}
                />
              </span>
            </div>
            <label className="hub-remember">
              <input key={protocol} type="checkbox" name="save" disabled={task.busy} />
              {h.saved
                ? cn('记住连接，替换已保存的凭证', 'Remember and replace saved credentials')
                : cn('使用系统密钥库记住连接', 'Remember with system secure storage')}
            </label>
          </ValidatedForm>
        </MediaIntro>
      )}
      {tab === 0 && h.host && (
        <div className="hub-browser">
          <div className="hub-bar hub-server">
            <span className="hub-badge">
              <Server />
            </span>
            <div className="hub-copy">
              <h3 className="hub-line" data-tip={h.host}>
                {h.host}
              </h3>
              <p>
                <CircleCheck size={14} />
                {cn('已连接', 'Connected')} · {name}
              </p>
            </div>
            {forget}
            <button
              className="hub-action"
              disabled={task.busy}
              onClick={() => {
                search('')
                void act('disconnect')
              }}
            >
              <Unplug />
              {cn('断开', 'Disconnect')}
            </button>
          </div>
          <form
            className="hub-bar"
            onSubmit={(e) => {
              e.preventDefault()
              void browse(query)
            }}
          >
            <MediaSearch
              en={en}
              label={protocol === 'webdav' ? cn('搜索当前目录', 'Search this folder') : cn('搜索家庭媒体库', 'Search home library')}
              value={query}
              edit={search}
              reset={() => {
                if (h.query) void browse('')
              }}
            />
            <button disabled={task.busy} className="hub-action strong">
              <Search />
              {cn('搜索', 'Search')}
            </button>
          </form>
          <div className="hub-summary">
            <b>{cn('已加载 ' + h.items.length + ' 首', h.items.length + ' tracks loaded')}</b>
            <span>
              {cn('仅限允许下载的音频，单个文件最大 512 MiB', 'Permitted audio only, up to 512 MiB each')}
            </span>
          </div>
          <ListViewport en={en} ref={tracks} className="hub-tracks tool-body scroll" key={JSON.stringify([host, h.query])}>
            {h.folder && (
              <button className="hub-action" disabled={task.busy}
                onClick={() => void act('folder', {value: ''})}>
                <Icon name="back" />{cn('上一级', 'Up one level')}
              </button>
            )}
            {h.folders?.map((folder) => (
              <div key={folder.id} className="hub-bar">
                <button className="hub-action" disabled={task.busy}
                  onClick={() => void act('folder', {value: folder.id})}>
                  <Folder size={16} /><span className="hub-line" data-tip={folder.name}>{folder.name}</span>
                </button>
              </div>
            ))}
            {!h.items.length && !h.folders?.length && (
              <MediaEmpty icon={SearchX} title={cn('没有找到音频', 'No audio found')}>
                {h.query && (
                  <button
                    className="hub-action"
                    disabled={task.busy}
                    onClick={() => {
                      search('')
                      void browse('')
                    }}
                  >
                    <Icon name="libraryAll" size={15} />
                    {cn('查看全部', 'Show all')}
                  </button>
                )}
              </MediaEmpty>
            )}
            {h.items.map((item) => (
              <div className="hub-entry" key={item.id} {...menu.bind('audio:' + item.id)}>
                {menu.render('audio:' + item.id, item.title, () => (
                  <Choice icon="homeDownload" disabled={task.busy || !item.download} click={() => save(item.id)}>
                    {item.download ? cn('保存到本地', 'Save locally') : cn('服务器不允许下载', 'Download unavailable')}
                  </Choice>
                ))}
                <span className="hub-badge">
                  <Music2 />
                </span>
                <div className="hub-copy">
                  <b data-tip={item.title}>{item.title || cn('未命名音频', 'Untitled audio')}</b>
                  <p className="hub-line">
                    {[
                      !item.download && cn('服务器不允许下载', 'Download unavailable'),
                      item.artist,
                      item.album
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <button
                  className="hub-action"
                  disabled={task.busy || !item.download}
                  data-tip={
                    item.download
                      ? cn('保存到本地音乐', 'Save to Local Music')
                      : cn('服务器不允许下载', 'Download unavailable')
                  }
                  onClick={() => save(item.id)}
                >
                  {item.download ? <Icon name="homeDownload" /> : <LockKeyhole />}
                  {cn('保存到本地', 'Save locally')}
                </button>
              </div>
            ))}
            {h.more ? (
              <LazyTail
                key={JSON.stringify([h.host, h.query, h.page])}
                en={en}
                auto={!task.busy && s.prefs.autoLoadNetworkPages}
                load={async () => {
                  if (task.busy) return
                  const error = await window.light.send({
                    type: 'home',
                    action: 'browse',
                    value: h.query,
                    page: h.page + 1
                  })
                  if (error) throw Error(error)
                }}
              />
            ) : !task.busy && !task.error && h.items.length > 0 ? (
              <ListEnd en={en} kind="songs" />
            ) : null}
          </ListViewport>
        </div>
      )}
      {tab === 1 && (
        <HomeDevices
          en={en}
          h={h}
          enabled={remote}
          refreshRow={homeRefreshRow({ s, en, set })}
          busy={task.busy}
          error={task.error}
          back={() => choose(0)}
          refresh={refresh}
          control={(value, key) => void act('remote', { value, key })}
        />
      )}
      {tab === 2 && <HomeProgress en={en} h={h} busy={task.busy} act={act} />}
    </MediaDialog>
  )
}
