import { Server as ActionServer, MonitorSpeaker as ActionMonitorSpeaker, BookMarked as ActionBookMarked, X as ActionX, Unplug as ActionUnplug, PlugZap as ActionPlugZap, KeyRound as ActionKeyRound, Plug as ActionPlug, Search as ActionSearch, RefreshCw as ActionRefreshCw, SkipBack as ActionSkipBack, Play as ActionPlay, SkipForward as ActionSkipForward, Square as ActionSquare, FileOutput as ActionFileOutput, FileInput as ActionFileInput, GitMerge as ActionGitMerge } from 'lucide-react'
import { LazyTail } from '../../ui/LazyTail'
import { askUser } from '../../ui/DecisionDialog'
import { useState } from 'react'
import { X, Download } from 'lucide-react'
import { Btn, type Shared } from '../../App'
import { useDialogFocus } from '../../ui/Popups'
import { remoteKeys, type HomeCommand } from '../../../../shared/home'

export function HomePanel({ s, en, open, send }: Shared) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const ref = useDialogFocus<HTMLElement>('home')
  const [tab, set] = useState(0)
  const [query, search] = useState(s.home?.query || '')
  const h = s.home
  if (!h) return null
  const title = cn('家庭媒体库', 'Home library')
  const act = (action: HomeCommand['action'], opts: Omit<HomeCommand, 'type' | 'action'> = {}) =>
    send({ type: 'home', action, ...opts })
  const close = () => open('')
  const stamp = (n?: number) =>
    n == null ? '—' : Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0')
  return (
    <div
      className="backdrop playback-tools-layer"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        ref={ref}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-label={title}
        className="dialog playback-tools"
      >
        <div className="row">
          <h2>{title}</h2>
          <div className="grow" />
          <Btn title={cn('关闭', 'Close')} click={close}>
            <X />
          </Btn>
        </div>
        <nav>
          {['Jellyfin', cn('遥控设备', 'Remote'), cn('进度与书签', 'Progress & bookmarks')].map((v, i) => (
            <button
              key={i}
              aria-pressed={tab === i}
              onClick={() => {
                set(i)
                if (i === 1 && h.host) act('sessions')
              }}
            >{[<ActionServer key="0" size={15} aria-hidden="true" className="action-symbol" />,<ActionMonitorSpeaker key="1" size={15} aria-hidden="true" className="action-symbol" />,<ActionBookMarked key="2" size={15} aria-hidden="true" className="action-symbol" />][i]}
              {v}
            </button>
          ))}
        </nav>
        <div className="body tool-body scroll">
          {h.busy && (
            <button onClick={() => act('cancel')}><ActionX size={15} aria-hidden="true" className="action-symbol" />{cn('处理中，点击取消', 'Working · Cancel')}</button>
          )}
          {tab !== 2 && (
            <div className="media-actions">
              {h.host ? (
                <>
                  <b>{h.host}</b>
                  <button disabled={h.busy} onClick={() => act('disconnect')}><ActionUnplug size={15} aria-hidden="true" className="action-symbol" />
                    {cn('断开', 'Disconnect')}
                  </button>
                </>
              ) : (
                h.saved && (
                  <button disabled={h.busy} onClick={() => act('reconnect')}><ActionPlugZap size={15} aria-hidden="true" className="action-symbol" />
                    {cn('连接已保存的服务器', 'Reconnect')}
                  </button>
                )
              )}
              {h.saved && (
                <button disabled={h.busy} onClick={async () => {
                  const answer = await askUser({
                    kind: 'settings',
                    title: cn('清除保存的凭证？', 'Forget saved credentials?'),
                    description: cn('下次连接服务器时需要重新输入访问令牌。', 'You will need the access token to reconnect.'),
                    danger: true,
                    confirm: cn('清除凭证', 'Forget credentials')
                  })
                  if (answer === 'confirm') act('forget')
                }}><ActionKeyRound size={15} aria-hidden="true" className="action-symbol" />
                  {cn('清除保存的凭证', 'Forget credentials')}
                </button>
              )}
            </div>
          )}
          {tab === 0 && !h.host && (
            <>
              <p>
                {cn(
                  '仅连接你信任的 HTTPS 服务，使用本人的 Jellyfin 用户令牌。默认退出即清除，可选由系统密钥库保护。',
                  'Use your own user token with a trusted HTTPS server. Credentials are session-only unless saved with OS protection.'
                )}
              </p>
              <form
                className="tool-body"
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault()
                  const form = new FormData(e.currentTarget)
                  act('connect', {
                    address: String(form.get('url')).trim(),
                    token: String(form.get('token')).trim(),
                    save: form.has('save')
                  })
                  e.currentTarget.reset()
                  search('')
                }}
              >
                <input
                  required
                  type="url"
                  name="url"
                  maxLength={2048}
                  placeholder="https://jellyfin.example.org"
                  aria-label={cn('服务器地址', 'Server address')}
                />
                <input
                  required
                  type="password"
                  name="token"
                  autoComplete="off"
                  maxLength={512}
                  placeholder={cn('用户令牌', 'User token')}
                  aria-label={cn('用户令牌', 'User token')}
                />
                <label>
                  <input type="checkbox" name="save" />{' '}
                  {cn(
                    '记住连接，替换之前保存的凭证',
                    'Remember this connection, replacing saved credentials'
                  )}
                </label>
                <button disabled={h.busy}><ActionPlug size={15} aria-hidden="true" className="action-symbol" />{cn('连接服务器', 'Connect')}</button>
              </form>
            </>
          )}
          {tab === 0 && h.host && (
            <>
              <form
                className="media-actions"
                onSubmit={(e) => {
                  e.preventDefault()
                  act('browse', { value: query })
                }}
              >
                <input
                  aria-label={cn('搜索家庭媒体库', 'Search home library')}
                  maxLength={240}
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <button disabled={h.busy}><ActionSearch size={15} aria-hidden="true" className="action-symbol" />{cn('搜索', 'Search')}</button>
              </form>
              <p>
                {cn(
                  '按服务器下载权限保存到本地音乐。单个音频上限 512 MiB。',
                  'Download permitted audio to Local Music. Limit 512 MiB per file.'
                )}
              </p>
              {!h.items.length && <p>{cn('没有找到音频', 'No audio found')}</p>}
              {h.items.map((item) => (
                <div className="media-actions" key={item.id}>
                  <div className="grow">
                    <b>{item.title}</b>
                    <p>{[item.artist, item.album].filter(Boolean).join(' · ')}</p>
                  </div>
                  <button
                    disabled={h.busy || !item.download}
                    onClick={() => act('download', { value: item.id })}
                  >
                    <Download size={16} />
                    {cn('保存到本地', 'Save locally')}
                  </button>
                </div>
              ))}
              {h.more && (
                <LazyTail
                  key={JSON.stringify([h.host, h.query, h.page])}
                  en={en}
                  auto={!h.busy}
                  load={async () => {
                    if (h.busy) return
                    const error = await window.light.send({
                      type: 'home',
                      action: 'browse',
                      value: h.query,
                      page: h.page + 1
                    })
                    if (error) throw Error(error)
                  }}
                />
              )}
            </>
          )}
          {tab === 1 && (
            <>
              <p>
                {cn(
                  '只列出当前账户可遥控的本人设备。操作会直接影响该设备的播放。',
                  'Control your own active devices. Commands affect playback on the selected device.'
                )}
              </p>
              <button disabled={!h.host || h.busy} onClick={() => act('sessions')}><ActionRefreshCw size={15} aria-hidden="true" className="action-symbol" />
                {h.host
                  ? cn('刷新设备', 'Refresh devices')
                  : cn('请先连接 Jellyfin', 'Connect to Jellyfin first')}
              </button>
              {h.sessions.map((device) => (
                <div key={device.id}>
                  <p>
                    {device.device} · {device.title}
                  </p>
                  <div className="media-actions">
                    {remoteKeys.map((key, i) => (
                      <button
                        disabled={h.busy}
                        key={key}
                        onClick={() => act('remote', { value: device.id, key })}
                      >{[<ActionSkipBack key="0" size={15} aria-hidden="true" className="action-symbol" />,<ActionPlay key="1" size={15} aria-hidden="true" className="action-symbol" />,<ActionSkipForward key="2" size={15} aria-hidden="true" className="action-symbol" />,<ActionSquare key="3" size={15} aria-hidden="true" className="action-symbol" />][i]}
                        {en
                          ? ['Previous', 'Play / pause', 'Next', 'Stop'][i]
                          : ['上一首', '播放或暂停', '下一首', '停止'][i]}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </>
          )}
          {tab === 2 && (
            <>
              <p>
                {cn(
                  '将进度文件带到另一台设备，预览后按曲目合并。文件含书签文字和播放进度，请妥善保存。仅匹配唯一指纹或同一来源编号。',
                  'Transfer the file yourself. It contains bookmark text and progress. Only unique file fingerprints or matching provider IDs qualify.'
                )}
              </p>
              <div className="media-actions">
                <button disabled={h.busy} onClick={() => act('export')}><ActionFileOutput size={15} aria-hidden="true" className="action-symbol" />
                  {cn('导出进度', 'Export progress')}
                </button>
                <button disabled={h.busy} onClick={() => act('preview')}><ActionFileInput size={15} aria-hidden="true" className="action-symbol" />
                  {cn('预览导入', 'Preview import')}
                </button>
                {h.preview && <button onClick={() => act('dismiss')}><ActionX size={15} aria-hidden="true" className="action-symbol" />{cn('关闭预览', 'Dismiss')}</button>}
              </div>
              {h.preview && !h.preview.length && <p>{cn('没有待合并的差异', 'No pending changes')}</p>}
              {h.preview?.map((p) => (
                <div key={p.key} className="media-actions">
                  <div className="grow">
                    <b>{p.title}</b>
                    <p>
                      {stamp(p.current)} → {stamp(p.position)} · {cn('书签', 'Marks')} {p.localMarks} →{' '}
                      {p.marks}
                    </p>
                  </div>
                  <button disabled={h.busy} onClick={() => act('merge', { value: p.key })}><ActionGitMerge size={15} aria-hidden="true" className="action-symbol" />
                    {cn('采用进度并合并书签', 'Apply and merge')}
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      </section>
    </div>
  )
}
