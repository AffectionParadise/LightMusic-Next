import { useState, type ReactNode } from 'react'
import {
  ArrowDownToLine,
  CloudUpload,
  CloudOff,
  Disc3,
  ListMusic,
  Monitor,
  ShieldCheck,
  TriangleAlert
} from 'lucide-react'
import type { SourceAccount, SyncPreview } from '../../../../shared/sourceAccounts'
import { sourceName } from '../../../../shared/catalogue'
import { Reveal } from '../../ui/Disclosure'
import { SourceBadge } from '../tracks/TrackBadges'

type Locale = { en: boolean; account: SourceAccount }
export function SessionPanel({ account: a, en, children }: Locale & { children: ReactNode }) {
  return (
    <section className="account-session">
      <div className="session-summary">
        <span className="session-emblem">
          <ShieldCheck aria-hidden />
        </span>
        <div>
          <strong>{en ? 'This session' : '本次登录'}</strong>
          <small>
            {sourceName(a.source)}
            {a.name && ' · ' + a.name}
            {a.checked
              ? ' · ' +
                (en ? 'Verified ' : '已验证 ') +
                new Date(a.checked).toLocaleTimeString(en ? 'en' : 'zh-CN')
              : ''}
          </small>
        </div>
      </div>
      <p>
        {en
          ? 'Signing out removes the saved sign-in from this device. Imported songs stay in your library.'
          : '退出账号会清除本机保存的登录信息，已导入的音乐仍会保留。'}
      </p>
      <div className="session-actions">{children}</div>
    </section>
  )
}

function PreviewTracks({ names, en }: { names: string[]; en: boolean }) {
  const [open, toggle] = useState(false)
  const entries = (tracks: string[]) => (
    <ol>
      {tracks.map((name, i) => (
        <li key={i} data-tip={name}>
          {name}
        </li>
      ))}
    </ol>
  )
  const extra = names.length - 3
  return (
    <div className="sync-samples">
      {entries(names.slice(0, 3))}
      {extra > 0 && (
        <>
          <button type="button" aria-expanded={open} onClick={() => toggle(!open)}>
            {open
              ? en
                ? 'Show less'
                : '收起曲目'
              : en
                ? 'Show ' + extra + ' more'
                : '展开其余 ' + extra + ' 首'}
          </button>
          <Reveal>{open && entries(names.slice(3))}</Reveal>
        </>
      )}
    </div>
  )
}

export function SyncPanel({
  account: a,
  en,
  plan,
  busy,
  submit
}: Locale & {
  plan: SyncPreview
  busy: boolean
  submit: (direction: 'pull' | 'push', label: string) => void
}) {
  const cn = (zh: string, us: string) => (en ? us : zh)
  const source = sourceName(a.source)
  const metrics = [
    [cn('已匹配', 'Matched'), plan.matched],
    [cn('可导入', 'To import'), plan.pull],
    [cn('可添加', 'To like'), plan.push],
    [cn('暂缺详情', 'Unavailable'), plan.missing]
  ] as const
  return (
    <section className="account-preview">
      <div className="sync-overview">
        <div className="sync-identity">
          <SourceBadge source={a.source} en={en} />
          <strong>
            {source}
            {a.name && ' · ' + a.name}
          </strong>
          <span>{cn('喜欢的歌曲', 'Liked songs')}</span>
        </div>
        <dl>
          {metrics.map(([label, n]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{n}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="sync-options">
        {(['pull', 'push'] as const).map((direction) => {
          const pull = direction === 'pull'
          const label =
            (pull
              ? cn('导入本地收藏', 'Add to local likes')
              : a.source === 'QQ'
                ? cn('前往官网喜欢', 'Like on QQ Music')
                : cn('添加到云端喜欢', 'Add to cloud likes')) +
            ' · ' +
            plan[direction]
          const names = pull ? plan.samples : plan.uploads
          const remaining = pull ? plan.remainingPull : plan.remainingPush
          const Glyph = pull ? ArrowDownToLine : CloudUpload
          return (
            <article key={direction}>
              <div className="sync-route">
                <Glyph size={18} aria-hidden />
                <strong>
                  {pull ? source : cn('本地收藏', 'Local likes')} →{' '}
                  {pull ? cn('本地收藏', 'Local likes') : source}
                </strong>
              </div>
              {plan[direction] ? (
                <>
                  <PreviewTracks names={names} en={en} />
                  <button
                    className={'pill' + (pull ? ' primary' : '')}
                    type="button"
                    disabled={busy}
                    onClick={() => submit(direction, label)}
                  >
                    {label}
                  </button>
                </>
              ) : (
                <small>{cn('本批没有可新增的歌曲', 'Nothing to add in this batch')}</small>
              )}
              {!!remaining && (
                <small>
                  {cn('本批以外还有 ', 'Outside this batch · ')}
                  {remaining}
                  {cn(' 首', ' tracks')}
                </small>
              )}
            </article>
          )
        })}
      </div>
      <div className="sync-explanation">
        <strong>{cn('仅新增，不删除', 'Additions only. No deletions.')}</strong>
        {!!plan.pull && (
          <p>{cn(
            '按云端列表顺序导入，续批接在已导入的歌曲之后。已有收藏的相对位置保持不变。',
            'Import in cloud order. Later batches follow earlier ones without reordering existing favorites.'
          )}</p>
        )}
        {!!plan.missing && (
          <p>{cn(
            '暂缺详情的歌曲会先跳过。其余歌曲导入后，可重新预览补齐。',
            'Unavailable songs are skipped. Preview again after importing the rest to retry them.'
          )}</p>
        )}
        {!!plan.push && (!!plan.remainingPush || plan.push > 1) && (
          <p>{cn(
            '云端从列表末尾逐首添加，方便新收藏置顶后保持列表顺序。实际排序由平台决定。',
            'Songs are added from the end so newest-first services keep your list order. The service controls the final order.'
          )}</p>
        )}
        <p>
          {cn(
            '预览有效期两分钟。只比较同源歌曲，不包含本地文件、MV、节目或其他歌单。',
            'This preview is valid for two minutes. It excludes files, videos, episodes and other playlists.'
          )}
        </p>
        <p>
          {a.source === 'QQ'
            ? cn(
                '每批最多导入 30 首。添加时一次打开一首，在 QQ 音乐官网点喜欢并关闭窗口后核对。',
                'Import up to 30 songs. Like one song on QQ Music, then close its window for verification.'
              )
            : cn(
                '每批最多导入 30 首，或向云端添加 10 条喜欢记录。',
                'Import up to 30 songs or add up to 10 cloud likes per batch.'
              )}
        </p>
      </div>
    </section>
  )
}

export function AccountLoading({ en }: { en: boolean }) {
  return (
    <div className="account-loading" role="status" aria-label={en ? 'Loading' : '正在加载'}>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i}>
          <span />
          <i />
          <i />
        </div>
      ))}
    </div>
  )
}

export function AccountMessage({
  en,
  offline,
  message,
  empty,
  children
}: {
  en: boolean
  offline?: boolean
  message?: string
  empty?: 'song' | 'playlist' | 'info'
  children?: ReactNode
}) {
  const Glyph = offline
    ? CloudOff
    : empty === 'playlist'
      ? ListMusic
      : empty === 'song'
        ? Disc3
        : empty
          ? Monitor
          : TriangleAlert
  const title = offline
    ? en
      ? 'Playlist verification required'
      : '歌单需要验证'
    : empty
      ? en
        ? 'No items'
        : '暂无内容'
      : en
        ? 'Unable to load this section'
        : '暂时无法加载'
  return (
    <section className="empty-state account-state" role="status">
      <div className="empty-state-card">
        <div className="empty-state-icon" aria-hidden="true">
          <Glyph size={30} strokeWidth={1.55} />
        </div>
        <h2>{title}</h2>
        {message && <p>{message}</p>}
        {children && <div className="empty-state-actions">{children}</div>}
      </div>
    </section>
  )
}

export function AccountCover({ cover, index }: { cover?: string; index: number }) {
  const [failed, fail] = useState(false)
  return (
    <div className="account-cover" data-tone={index % 5} aria-hidden>
      {cover && !failed ? (
        <img width={44} height={44} loading="lazy" src={cover} alt="" onError={() => fail(true)} />
      ) : (
        <Disc3 size={24} />
      )}
    </div>
  )
}
