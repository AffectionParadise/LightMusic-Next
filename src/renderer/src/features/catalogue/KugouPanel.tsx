import { useState } from 'react'
import type { KugouDetails } from '../../../../shared/kugou'
import './kugou.css'

type Props = {
  kind: string
  term: string
  data?: KugouDetails
  en: boolean
  open: (kind: string, term: string, title: string) => void
}

export function KugouPanel({ kind, term, data, en, open }: Props) {
  const [query, setQuery] = useState(kind === 'kgBookSearch' ? term : '')
  const cn = (zh: string, english: string) => (en ? english : zh)
  const books = kind === 'kgBooksId' || kind === 'kgBookSearch'
  const artist = kind === 'artistId' || kind === 'kgRecentId'
  const videos = kind === 'artistVideosId' || kind === 'kgVideosId'
  const showBooks = ['rank', 'newAlbum', 'recommended'].includes(kind)
  if (!books && !artist && !videos && !showBooks && !data) return null
  const [author, tag] = term.split('_')
  const index = data?.index
  const format = (n: number) => n.toLocaleString(en ? 'en' : 'zh-CN')
  const button = (dest: string, id: string, label: string, selected = false) => (
    <button
      className="pill"
      type="button"
      key={dest + id}
      aria-pressed={selected || undefined}
      disabled={selected}
      onClick={() => open(dest, id, label)}
    >
      {label}
    </button>
  )
  return (
    <section className="kg-extras" aria-label={cn('酷狗音乐', 'KuGou Music')}>
      {showBooks && button('kgBooksId', '906', cn('免费听书', 'Free audiobooks'))}
      {books && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (query.trim())
              open('kgBookSearch', query.trim(), cn('听书搜索', 'Audiobooks') + ' · ' + query.trim())
          }}
        >
          {kind === 'kgBookSearch' && button('kgBooksId', '906', cn('免费听书', 'Free audiobooks'))}
          <input
            type="search"
            maxLength={120}
            aria-label={cn('书名或主播', 'Title or narrator')}
            placeholder={cn('书名或主播', 'Title or narrator')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="pill" disabled={!query.trim()} type="submit">
            {cn('搜索听书', 'Search audiobooks')}
          </button>
        </form>
      )}
      {artist && (
        <>
          {button('artistId', term, cn('热门歌曲', 'Popular songs'), kind === 'artistId')}
          {button('kgRecentId', term, cn('最新歌曲', 'Latest songs'), kind === 'kgRecentId')}
        </>
      )}
      {videos && (
        <>
          {button('artistVideosId', author, cn('全部视频', 'All videos'), !tag)}
          {[
            ['18', cn('官方', 'Official')],
            ['20', cn('现场', 'Live')],
            ['23', cn('饭制', 'Fan videos')],
            ['42419', cn('歌手发布', 'Artist uploads')]
          ].map(([id, label]) => button('kgVideosId', author + '_' + id, label, id === tag))}
        </>
      )}
      {!!data?.unavailable && (
        <span role="status">
          {en
            ? data.unavailable + ' unavailable entries in the loaded pages'
            : '已加载的歌单中有 ' + data.unavailable + ' 个位置暂不可用'}
        </span>
      )}
      {index && (
        <>
          <strong>
            {cn('音乐指数', 'Music index')} {format(index.score)}
          </strong>
          <time dateTime={index.date}>{index.date}</time>
          {!!index.rank && (
            <span>
              {cn('排名', 'Rank')} {format(index.rank)}
            </span>
          )}
          {index.listeners != null && (
            <span>
              {cn('累计听众', 'Total listeners')} {format(index.listeners)}
            </span>
          )}
          {index.increase != null && (
            <span>
              {cn('新增听众', 'New listeners')} {format(index.increase)}
            </span>
          )}
        </>
      )}
      {data?.dynamicCover && <span>{cn('原站提供动态封面', 'Animated cover on KuGou')}</span>}
      {data?.issue && <strong>{data.issue}</strong>}
      {data?.intro && (
        <details>
          <summary>{cn('榜单简介', 'About this chart')}</summary>
          <p>{data.intro}</p>
        </details>
      )}
      {!!data?.periods?.length && (
        <details>
          <summary>{cn('往期期号', 'Past issues')}</summary>
          <small>{cn('仅提供期号，曲目列表为当前期。', 'Only the current track list is available.')}</small>
          <p tabIndex={0}>{data.periods.join(' · ')}</p>
        </details>
      )}
    </section>
  )
}
