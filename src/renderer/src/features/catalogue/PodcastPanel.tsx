import { Rss as ActionRss, X as ActionX, BellOff as ActionBellOff } from 'lucide-react'
import { askUser } from '../../ui/DecisionDialog'
import { useState } from 'react'
import { X, Download } from 'lucide-react'
import { useDialogFocus } from '../../ui/Popups'
import { Btn, type Shared } from '../../App'
import type { PodcastCommand } from '../../../../shared/podcast'
export function PodcastPanel({ en, s, open, send }: Shared) {
  const cn = (a: string, b: string) => (en ? b : a)
  const ref = useDialogFocus<HTMLElement>('podcasts')
  const [address, edit] = useState('')
  const [query, filter] = useState('')
  const view = s.podcasts
  const title = cn('播客订阅', 'Podcasts')
  const act = (action: PodcastCommand['action'], id = '') => send({ type: 'podcast', action, id })
  const close = () => open('')
  return (
    <div
      className="backdrop playback-tools-layer"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        className="dialog playback-tools"
        role="dialog"
        aria-label={title}
        aria-modal="true"
        tabIndex={-1}
        ref={ref}
      >
        <div className="row">
          <h2>{title}</h2>
          <div className="grow" />
          <Btn title={cn('关闭', 'Close')} click={close}>
            <X />
          </Btn>
        </div>
        <div className="body tool-body scroll">
          <p>
            {cn(
              '仅支持公开 HTTPS 地址，不含账号、参数或密钥。点选订阅刷新节目，下载后在本地音乐播放。取消订阅会保留下载。',
              'Use public HTTPS feeds without credentials or query parameters. Select to refresh. Downloads stay in Local Music after unsubscribing.'
            )}
          </p>
          <form
            className="media-actions"
            onSubmit={(e) => {
              e.preventDefault()
              act('add', address)
              filter('')
            }}
          >
            <input
              value={address}
              type="url"
              maxLength={2000}
              required
              placeholder="https://…/feed.xml"
              autoComplete="off"
              aria-label="RSS / Atom"
              onChange={(e) => edit(e.target.value)}
            />
            <button disabled={view?.busy} type="submit"><ActionRss size={15} aria-hidden="true" className="action-symbol" />
              {cn('订阅', 'Subscribe')}
            </button>
          </form>
          <label>
            <input
              type="checkbox"
              checked={!!view?.cleanup}
              disabled={view?.busy}
              onChange={(e) => act('cleanup', e.currentTarget.checked ? 'yes' : 'no')}
            />
            {cn(
              '启动时将已播完满 7 天的订阅下载移入系统回收站',
              'On launch, trash podcast downloads finished at least 7 days ago'
            )}
          </label>
          <p>
            {cn(
              '跳过收藏、其他歌单、队列、导入文件和内容已变化的单集。',
              'Skips favorites, playlists, queued episodes, imports and modified files.'
            )}
          </p>
          {view?.busy && (
            <div className="media-actions">
              <span role="status">{cn('载入中…', 'Loading…')}</span>
              <button onClick={() => act('cancel')}><ActionX size={15} aria-hidden="true" className="action-symbol" />{cn('取消', 'Cancel')}</button>
            </div>
          )}
          {view?.feeds.map((f) => (
            <div className="media-mark" key={f.id}>
              <button
                disabled={view.busy}
                aria-pressed={view.selected === f.id}
                onClick={() => {
                  act('open', f.id)
                  filter('')
                }}
              >
                <b>{f.title}</b>
              </button>
              <button
                disabled={view.busy}
                onClick={async () => {
                  const answer = await askUser({
                    kind: 'audio',
                    title: cn('取消订阅播客？', 'Unsubscribe from podcast?'),
                    description: cn('将从订阅列表移除此播客，停止接收新节目。', 'Remove this podcast from subscriptions and stop receiving new episodes.'),
                    items: [{ title: f.title }],
                    danger: true,
                    confirm: cn('取消订阅', 'Unsubscribe')
                  })
                  if (answer === 'confirm') act('remove', f.id)
                }}
              ><ActionBellOff size={15} aria-hidden="true" className="action-symbol" />
                {cn('取消订阅', 'Unsubscribe')}
              </button>
            </div>
          ))}
          {!!view?.episodes.length && (
            <input
              value={query}
              onChange={(e) => filter(e.target.value)}
              placeholder={cn('查找单集', 'Find episodes')}
            />
          )}
          {view?.episodes
            .filter((item) => item.title.toLowerCase().includes(query.trim().toLowerCase()))
            .map((item) => (
              <div className="media-mark" key={item.id}>
                <button
                  disabled={view.busy}
                  title={cn('下载到本地音乐', 'Download') + ' · ' + item.title}
                  onClick={() => act('get', item.id)}
                >
                  <Download />
                  <b>{item.title}</b>
                </button>
                <span>{item.date}</span>
              </div>
            ))}
        </div>
      </section>
    </div>
  )
}
