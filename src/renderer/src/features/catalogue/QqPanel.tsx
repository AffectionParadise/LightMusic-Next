import type { Entity } from '../../../../shared/model'
import { SegmentNav } from '../../ui/SegmentNav'
import './qqPanel.css'

type Props = {
  kind: string
  term: string
  en: boolean
  items: Entity[]
  more?: boolean
  categories?: string[]
  notes?: string[]
  matches: (value: string) => boolean
  open: (kind: string, term: string, label: string) => void
}

export function QqPanel({ kind, term, en, items, categories, notes, open, matches, more }: Props) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const action = (kind: string, key: string, label: string) => (
    <button type="button" className="pill" key={kind + key} onClick={() => open(kind, key, label)}>
      {label}
    </button>
  )
  const song =
    kind === 'related' && term.startsWith('song.')
      ? term.slice(5)
      : kind === 'qqLists'
        ? term.split(',')[0]
        : ''
  const artist = term.replace(/_\d+$/, '')
  const included = kind === 'qqLists' ? term.split(',').slice(1) : []
  const current = items
    .filter((t) => t.kind === 'playlist' && /^[1-9]\d{0,15}$/.test(t.id))
    .map((t) => t.id)
  const previous = [...new Set([...included, ...current])].slice(-8)
  const labels: Record<string, string> = {
    company: cn('发行公司', 'Label'),
    genre: cn('流派', 'Genre'),
    lan: cn('语言', 'Language'),
    pub_time: cn('发行日期', 'Released'),
    fans: cn('收藏人数', 'Saves'),
    bpm: 'BPM',
    comments: cn('社区评论数', 'Community comments'),
    tags: cn('歌曲标签', 'Tags'),
    annotations: cn('有助唱标注', 'Singing annotations available')
  }
  if (kind === 'qqMomentsId' || kind === 'qqCreditsId') {
    const lines = notes?.filter(matches)
    return lines?.length ? (
      <dl className="qq-facts">
        {lines.map((line, i) => {
          const offset = line.indexOf('\t')
          const name = line.slice(0, offset)
          return (
            <div key={i}>
              <dt>{Object.hasOwn(labels, name) ? labels[name] : name}</dt>
              <dd>{line.slice(offset + 1)}</dd>
            </div>
          )
        })}
      </dl>
    ) : null
  }
  const buttons = []
  if (song) {
    buttons.push(
      action('qqVersionsId', song, cn('其他版本', 'Other versions')),
      action('qqCreditsId', song, cn('制作名单与发行资料', 'Credits and release')),
      action('qqMomentsId', song, cn('时刻评论', 'Timed comments'))
    )
    if (current.length && (kind !== 'qqLists' || more))
      buttons.push(action('qqLists', [song, ...previous].join(','), cn('换一批歌单', 'More playlists')))
  }
  if (kind === 'related' && term.startsWith('video.'))
    buttons.push(action('qqSongsId', term.slice(6), cn('相关歌曲', 'Related songs')))
  if (kind === 'programSearch') buttons.push(action('qqShowSearch', term, cn('节目专辑', 'Show albums')))
  const albums = kind === 'artistAlbumsId' || kind === 'qqAlbumsId'
  if (albums || kind === 'artistVideosId' || kind === 'qqVideosId') {
    const options = new Map<string, string>()
    if (albums) {
      options.set('0', cn('录音室专辑', 'Studio albums'))
      options.set('1', cn('现场专辑', 'Live albums'))
      options.set('11', 'EP')
    } else {
      for (const tag of categories ?? []) {
        const match = /^(\d{1,4}) (.+)$/.exec(tag)
        if (match && match[1] !== '0' && !options.has(match[1])) options.set(match[1], match[2])
      }
    }
    const selected = term === artist ? 'all' : term.slice(artist.length + 1)
    if (!options.size && selected === 'all') return null
    return (
      <div className="qq-actions">
        <SegmentNav en={en}
          label={albums ? cn('专辑类型', 'Album types') : cn('视频分类', 'Video categories')}
          value={selected}
          options={[
            ['all', albums ? cn('全部专辑', 'All albums') : cn('全部视频', 'All videos')],
            ...options
          ]}
          onChange={(id, label) => {
            if (id === 'all') open(albums ? 'artistAlbumsId' : 'artistVideosId', artist, label)
            else open(albums ? 'qqAlbumsId' : 'qqVideosId', artist + '_' + id, label)
          }}
        />
      </div>
    )
  }
  return buttons.length ? (
    <div className="qq-actions" role="group" aria-label={cn('QQ 音乐', 'QQ Music')}>
      {buttons}
    </div>
  ) : null
}
