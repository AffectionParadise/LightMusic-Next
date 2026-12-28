import { ListViewport } from '../../ui/ListViewport'
import { MenuButton, Choice } from '../../ui/Popups'
import { Icon as ControlIcon } from '../../ui/Controls'
import { ClearField } from '../../ui/Inputs'
import { useEffect, useState } from 'react'
import {
  Star,
  StarOff,
  ListMinus,
  ListPlus,
  Check,
  Cloud,
  XCircle,
  LibraryBig,
  Plug,
  Search,
  Unplug
} from 'lucide-react'
import type { ConnectionAction, Account, AccountState, LibraryView } from '../../../../shared/connections'
import { Reveal } from '../../ui/Disclosure'
import { askUser } from '../../ui/DecisionDialog'
import { ValidatedForm } from '../../ui/ValidatedForm'
import type { Tr, Model } from './useConnections'

import { Button, Entry, Choices, Card } from './ConnectionCards'

function ServerLibrary({
  account,
  en,
  tr,
  working,
  run
}: {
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
    ['songs', tr('歌曲', 'Songs')],
    ['albums', tr('专辑', 'Albums')],
    ['artists', tr('歌手', 'Artists')],
    ['playlists', tr('歌单', 'Playlists')]
  ]
  const groups: [LibraryView, string][] = [
    ['newest', tr('最近添加', 'Recently added')],
    ['recent', tr('最近播放', 'Recently played')],
    ['alphabeticalByName', tr('所有专辑', 'All albums')],
    ['starred', tr('星标歌曲', 'Starred songs')],
    ['random', tr('随机歌曲', 'Random songs')]
  ]
  const browse = (view: LibraryView, value = '', page = 0) => run({ type: 'library', view, value, page })
  const name = library?.title || [...groups, ...searchKinds].find(([id]) => id === library?.view)?.[1]
  return (
    <>
      <Reveal>
        {server && (
          <small>
            {[
              server.server,
              server.version && 'Subsonic ' + server.version,
              server.stream === false && tr('无播放权限', 'Streaming denied'),
              server.download === false && tr('无下载权限', 'Downloads denied'),
              server.download === true && tr('允许下载', 'Downloads allowed'),
              server.folders.join(', '),
              server.extensions.join(', ')
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        )}
      </Reveal>
      <div className="cx-actions">
        {groups.map(([id, label]) => (
          <button
            key={id}
            className="pill"
            disabled={working}
            aria-pressed={library?.view === id}
            onClick={() => void browse(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="cx-actions">
        <label>
          <input
            type="checkbox"
            checked={!!account.reporting}
            disabled={working}
            onChange={(e) => void run({ type: 'serverReports', enabled: e.target.checked })}
          />
          {tr('本次连接上报正在播放和收听记录', 'Report playback and listens for this connection')}
        </label>
        <button className="pill" disabled={working} onClick={() => void run({ type: 'serverTargets' })}>
          {tr('载入我创建的歌单', 'Load my playlists')}
        </button>
        <Reveal>
          {account.owned && (
            <small>
              {account.owned.length
                ? tr('从歌曲的更多菜单添加到歌单。', 'Add tracks from their More menu.')
                : tr('未找到本人创建的歌单。', 'No playlists owned by you.')}
            </small>
          )}
        </Reveal>
        <Reveal>
          {account.reportFailed && (
            <small role="status">
              {tr('上报失败，播放不受影响。', 'Reporting failed. Playback continues.')}
            </small>
          )}
        </Reveal>
      </div>
      <Choices
        label={tr('搜索类别', 'Search category')}
        items={searchKinds}
        value={kind}
        select={(next) => choose(next as LibraryView)}
      />
      <form
        className="cx-find"
        onSubmit={(e) => {
          e.preventDefault()
          if (!working) void browse(kind, query)
        }}
      >
        <ClearField
          aria-label={tr('搜索服务器曲库', 'Search server library')}
          placeholder={tr('输入关键词', 'Enter keywords')}
          value={query}
          maxLength={180}
          change={search}
          clearLabel={tr('清空关键词', 'Clear keywords')}
        />
        <button className="pill" disabled={working}>
          <Search size={14} />
          {tr('搜索', 'Search')}
        </button>
      </form>
      <div className="cx-actions">
        <Reveal>
          {account.canGoBack && (
            <button className="pill" disabled={working} onClick={() => void run({ type: 'libraryBack' })}>
              {tr('返回', 'Back')}
            </button>
          )}
        </Reveal>
        <Reveal>{library?.cover && <img alt="" width={48} height={48} src={library.cover} />}</Reveal>
        <b>{name}</b>
      </div>
      <Reveal>
        {library && (library.view === 'playlists' || library.revision) && (
          <form
            className="cx-find"
            onSubmit={(e) => {
              e.preventDefault()
              if (working || !playlistName.trim()) return
              void run(
                library.revision
                  ? { type: 'serverRename', playlist: library.value, name: playlistName.trim() }
                  : { type: 'serverCreate', name: playlistName.trim() }
              )
            }}
          >
            <ClearField
              value={playlistName}
              maxLength={180}
              change={rename}
              aria-label={tr('服务器歌单名', 'Server playlist name')}
              placeholder={tr('新歌单名', 'New playlist name')}
              clearLabel={tr('清空歌单名', 'Clear playlist name')}
            />
            <button className="pill" disabled={working || !playlistName.trim()}>
              {library.revision ? tr('重命名', 'Rename') : tr('新建歌单', 'Create playlist')}
            </button>
            <Reveal>
              {library.revision && (
                <button
                  type="button"
                  className="pill"
                  disabled={working}
                  onClick={() => void run({ type: 'serverDelete', playlist: library.value })}
                >
                  {tr('删除歌单', 'Delete playlist')}
                </button>
              )}
            </Reveal>
          </form>
        )}
      </Reveal>
      <ListViewport
        en={en}
        className="cx-songs scroll"
        key={JSON.stringify([library?.view, library?.value, library?.page])}
      >
        {library?.entries.map((row) => (
          <div key={row.id}>
            <div>
              <b data-tip={row.title}>{row.title}</b>
              <small data-tip={row.artist}>{row.artist}</small>
            </div>
            <button className="pill" disabled={working} onClick={() => void browse(row.view, row.id)}>
              {tr('查看', 'Open')}
            </button>
          </div>
        ))}
        {items?.map((song) => (
          <div key={JSON.stringify([song.id, song.index])}>
            <div>
              <b data-tip={song.title}>{song.title}</b>
              <small data-tip={[song.artist, song.album].filter(Boolean).join(' · ')}>
                {[song.artist, song.album].filter(Boolean).join(' · ')}
              </small>
            </div>
            <Button
              icon="play"
              disabled={working || server?.stream === false}
              click={() => run({ type: 'listen', value: song.id })}
            >
              {tr('播放', 'Play')}
            </Button>
            <Button
              icon="remoteImport"
              disabled={working || server?.download === false}
              click={() => run({ type: 'import', value: song.id })}
            >
              {tr('导入', 'Import')}
            </Button>
            <MenuButton
              title={tr('更多', 'More') + ' · ' + song.title}
              disabled={working}
              content={
                <>
                  <Choice
                    icon={song.starred ? StarOff : Star}
                    click={() =>
                      void run({
                        type: 'serverStar',
                        song: song.id,
                        index: song.index,
                        value: !song.starred
                      })
                    }
                  >
                    {song.starred
                      ? tr('取消服务器星标', 'Unstar on server')
                      : tr('在服务器上星标', 'Star on server')}
                  </Choice>
                  {account.owned?.map((target) => (
                    <Choice
                      key={target.id}
                      icon={ListPlus}
                      click={() =>
                        void run({
                          type: 'serverAdd',
                          playlist: target.id,
                          song: song.id,
                          index: song.index
                        })
                      }
                    >
                      {tr('添加到 ', 'Add to ') + target.name}
                    </Choice>
                  ))}
                  {library?.revision && song.index !== undefined && (
                    <Choice
                      icon={ListMinus}
                      danger
                      click={() =>
                        void run({
                          type: 'serverRemove',
                          playlist: library.value,
                          song: song.id,
                          index: song.index!
                        })
                      }
                    >
                      {tr('移出服务器歌单', 'Remove from server playlist')}
                    </Choice>
                  )}
                </>
              }
            >
              <ControlIcon name="more" size={16} />
            </MenuButton>
          </div>
        ))}
        <Reveal>
          {!items?.length && !library?.entries.length && (
            <small>{tr('当前没有结果，试试其他关键词。', 'No results. Try a different query.')}</small>
          )}
        </Reveal>
      </ListViewport>
      <Reveal>
        {library && (library.more || library.page > 0) && (
          <div className="cx-actions">
            <button
              className="pill"
              disabled={working || !library.page}
              onClick={() => void browse(library.view, library.value, library.page - 1)}
            >
              {tr('上一页', 'Previous')}
            </button>
            <span>{library.page + 1}</span>
            <button
              className="pill"
              disabled={working || !library.more}
              onClick={() => void browse(library.view, library.value, library.page + 1)}
            >
              {tr('下一页', 'Next')}
            </button>
          </div>
        )}
      </Reveal>
    </>
  )
}

export function AccountCard({ m, id }: { m: Model; id: Account }) {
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
