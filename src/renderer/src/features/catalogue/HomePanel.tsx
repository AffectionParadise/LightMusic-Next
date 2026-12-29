import { ListViewport } from '../../ui/ListViewport'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { choice, recall, useRecord } from '../../ui/browseMemory'
import { useBrowsePosition } from '../../ui/useBrowsePosition'
import { viewId } from '../../../../core/browseMemory'
import {
  ArrowRight,
  BookMarked,
  CheckCheck,
  CircleCheck,
  CloudOff,
  FileInput,
  Folder,
  User,
  GitMerge,
  House,
  LockKeyhole,
  MonitorSpeaker,
  Music2,
  Plug,
  PlugZap,
  Search,
  SearchX,
  Server,
  ShieldCheck,
  Unplug
} from 'lucide-react'
import type { Shared } from '../../lib/appContract'
import { Icon, type IconName } from '../../ui/Controls'
import { Choice, MenuButton } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import { LazyTail, ListEnd } from '../../ui/LazyTail'
import { askUser } from '../../ui/DecisionDialog'
import { ValidatedForm } from '../../ui/ValidatedForm'
import { FormInput } from '../../ui/Inputs'
import { homeNames, homeProtocols, needsUsername, supportsRemote, remoteKeys, previewPageSize, type HomeCommand, type HomeProtocol } from '../../../../shared/home'
import { timestamp } from '../../../../shared/model'
import { MediaDialog, MediaEmpty, MediaIntro, MediaSearch, useMediaTask } from './MediaDialog'

const stamp = (seconds?: number) => (seconds == null ? '—' : timestamp(seconds))
const remoteActions = {
  PreviousTrack: ['previous', '上一首', 'Previous'],
  PlayPause: ['playPause', '播放或暂停', 'Play / pause'],
  NextTrack: ['next', '下一首', 'Next'],
  Stop: ['stopPlayback', '停止', 'Stop']
} satisfies Record<(typeof remoteKeys)[number], [IconName, string, string]>

// 仅说明和地址字段改变高度，凭据、记住开关及提交按钮始终处于常规布局流。
function ConnectionSection({ children }: { children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const content = body.current!
    const frame = content.parentElement!
    const observer = new ResizeObserver(([entry]) => {
      frame.style.setProperty('--section-height', entry.borderBoxSize[0].blockSize + 'px')
    })
    observer.observe(content, { box: 'border-box' })
    return () => observer.disconnect()
  }, [])
  return (
    <div className="hub-section">
      <div ref={body}>{children}</div>
    </div>
  )
}

export function HomePanel({ s, en, open, send }: Shared) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const h = s.home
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
  if (!h) return null
  const page = h.previewPage ?? 0
  const total = h.previewTotal ?? h.preview?.length ?? 0
  const mergeLabel = h.importReport?.folia
    ? cn('合并笔记', 'Merge notes') : cn('采用进度并合并书签', 'Apply and merge')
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
      choose={(index) => {
        choose(index)
        if (index === 1 && h.host && remote) void refresh()
      }}
      task={task}
      cancel={() => send({ type: 'home', action: 'cancel' })}
    >
      {tab === 0 && !h.host && (
        <MediaIntro
          home
          caption={cn('你的私人曲库', 'Your private library')}
          icon={Music2}
          hint={cn(
            '浏览家里的音乐，保存到本地，或遥控自己的播放设备。',
            'Browse music, save tracks locally and control your own devices.'
          )}
        >
          <ConnectionSection>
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
            <ConnectionSection>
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
            <button disabled={task.busy} className="hub-action strong" type="submit">
              <Plug />
              {cn('连接服务器', 'Connect')}
            </button>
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
                auto={!task.busy}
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
      {tab === 1 && (!h.host || !remote) && (
        <MediaEmpty icon={CloudOff} title={h.host ? cn('当前媒体库不支持遥控', 'Remote control unavailable') : cn('尚未连接服务器', 'Server disconnected')}>
          <p>
            {cn(
              '连接 Jellyfin 或 Emby 后，即可遥控当前账户下的设备。',
              'Connect to Jellyfin or Emby to control your devices.'
            )}
          </p>
          <button className="hub-action strong" onClick={() => choose(0)}>
            <Plug />
            {h.host ? cn('返回曲库', 'Back to library') : cn('前往连接', 'Go to connection')}
          </button>
        </MediaEmpty>
      )}
      {tab === 1 && h.host && remote && (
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
            <button className="hub-action" disabled={task.busy} onClick={() => void refresh()}>
              <Icon name="refreshDevices" />
              {cn('刷新设备', 'Refresh devices')}
            </button>
          </div>
          {!h.sessions.length && !task.busy && !task.error && (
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
            <div className="hub-device" key={device.id} role="group" aria-label={device.device}
              {...menu.bind('device:' + device.id)}>
              {menu.render('device:' + device.id, device.device, () => remoteKeys.map((key) => {
                const [icon, zh, english] = remoteActions[key]
                return <Choice key={key} icon={icon} disabled={task.busy}
                  click={() => void act('remote', { value: device.id, key })}>{cn(zh, english)}</Choice>
              }))}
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
                      disabled={task.busy}
                      key={key}
                      className={'hub-action' + (key === 'PlayPause' ? ' strong' : '')}
                      onClick={() => void act('remote', { value: device.id, key })}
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
      )}
      {tab === 2 && (
        <ListViewport en={en} className="hub-page scroll">
          <h3>{cn('跨设备传递进度', 'Transfer listening progress')}</h3>
          <p>
            {cn(
              '在原设备导出文件，带到另一台设备预览，再逐首合并。无需连接服务器。',
              'Export a file on one device, then preview and merge each track on another. No server connection needed.'
            )}
          </p>
          <div className="hub-transfer">
            <button
              aria-label={cn('导出进度', 'Export progress')}
              disabled={task.busy}
              onClick={() => void act('export')}
            >
              <Icon name="syncExport" />
              <b>{cn('导出进度', 'Export progress')}</b>
              <span>
                {cn(
                  '将播放进度和书签文字保存为文件，请妥善保管。',
                  'Save progress and bookmark text to a file. Keep it private.'
                )}
              </span>
            </button>
            <button
              aria-label={cn('预览导入', 'Preview import')}
              disabled={task.busy}
              onClick={() => void act('preview')}
            >
              <FileInput />
              <b>{cn('预览导入', 'Preview import')}</b>
              <span>
                {cn(
                  '轻音进度、Folia 时刻或音乐笔记 v1/v2。JSON 最多 4 MiB、20,000 首。仅合并能在曲库中唯一匹配的歌曲。',
                  'LightMusic progress, Folia moments or music-notes v1/v2. JSON up to 4 MiB and 20,000 songs. Only unique library matches can be merged.'
                )}
              </span>
            </button>
          </div>
          <div className="hub-bar">
            <p className="hub-copy">{cn(
              'Folia 文件含曲名、来源编号或文件夹名、文件名及书签，不含播放进度。无法匹配的歌曲会跳过。',
              'Folia files include titles, provider IDs or folder and file names, and bookmarks. Progress and unsupported songs are omitted.'
            )}</p>
            <button className="hub-action" disabled={task.busy} onClick={() => void act('exportFolia')}>
              {cn('导出 Folia 时刻', 'Export Folia moments')}
            </button>
          </div>
          {h.exportedNotes && <p className="hub-help" role="status">
            {cn('已导出歌曲', 'Songs exported')} · {h.exportedNotes.count}
            {' · '}{cn('跳过', 'Skipped')} · {h.exportedNotes.skipped}
          </p>}
          {h.preview && (
            <>
              <div className="hub-bar">
                <b className="hub-copy">
                  {cn('待合并', 'Pending')} · {total}
                </b>
                {h.importReport?.folia && total > 1 && (
                  <button className="hub-action" disabled={task.busy} onClick={() => void act('mergeNotes')}>
                    {cn('合并全部笔记', 'Merge all notes')} · {total}
                  </button>
                )}
                <button
                  className="hub-action quiet"
                  disabled={task.busy}
                  onClick={() => void act('dismiss')}
                >
                  <Icon name="close" />
                  {cn('关闭预览', 'Dismiss')}
                </button>
              </div>
              {h.importReport?.folia && <p className="hub-help">
                {cn('保留标签、普通评论和精确秒数，不改变进度。每首最多 32 个标签和 1,000 条评论。', 'Tags, untimed comments and exact seconds are kept. Progress stays unchanged. Up to 32 tags and 1,000 comments per song.')}
              </p>}
              {!!h.importReport?.unmatched && <div className="hub-copy">
                <b>{cn('未匹配或有歧义', 'Unmatched or ambiguous')} · {h.importReport.unmatched}</b>
                <p>{h.importReport.names.join(' · ')}{h.importReport.unmatched > h.importReport.names.length && ' …'}</p>
              </div>}
              {!!h.importReport?.skipped && <p className="hub-help">
                {cn('无效、超出时长或超过书签上限，已跳过', 'Skipped invalid, out-of-range or excess bookmarks')} · {h.importReport.skipped}
              </p>}
              {!h.preview.length && (
                <MediaEmpty icon={CheckCheck} title={cn('没有待合并的差异', 'No pending changes')} />
              )}
              {total > previewPageSize && (
                <div className="hub-bar">
                  <button className="hub-action quiet" disabled={task.busy || !page}
                    onClick={() => void act('previewPage', { page: page - 1 })}>{cn('上一页', 'Previous page')}</button>
                  <span role="status">{page + 1} / {Math.ceil(total / previewPageSize)}</span>
                  <button className="hub-action quiet" disabled={task.busy || (page + 1) * previewPageSize >= total}
                    onClick={() => void act('previewPage', { page: page + 1 })}>{cn('下一页', 'Next page')}</button>
                </div>
              )}
              {h.preview.map((item) => (
                <div className="hub-entry" key={item.key} {...menu.bind('progress:' + item.key)}>
                  {menu.render('progress:' + item.key, item.title, () => (
                    <button role="menuitem" disabled={task.busy} onClick={() => void act('merge', { value: item.key })}>
                      <GitMerge />
                      {mergeLabel}
                    </button>
                  ))}
                  <div className="hub-copy">
                    <b>{item.title}</b>
                    <p>
                      {h.importReport?.folia ? <>
                        {cn('标签', 'Tags')} +{item.tags} · {cn('评论', 'Comments')} +{item.comments}
                      </> : <>
                        {cn('进度', 'Progress')} {stamp(item.current)} <ArrowRight size={14} />{' '}
                        {stamp(item.position)}
                        {' · '}
                        {cn('书签', 'Bookmarks')} {item.localMarks} <ArrowRight size={14} /> {item.marks}
                      </>}
                    </p>
                  </div>
                  <button
                    className="hub-action"
                    disabled={task.busy}
                    onClick={() => void act('merge', { value: item.key })}
                  >
                    <GitMerge />
                    {mergeLabel}
                  </button>
                </div>
              ))}
            </>
          )}
          {!h.preview && (
            <p className="hub-help">
              <ShieldCheck size={16} />
              {cn('确认合并前，本地进度和书签不会改变。', 'Nothing changes until you confirm a merge.')}
            </p>
          )}
        </ListViewport>
      )}
    </MediaDialog>
  )
}
