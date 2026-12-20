type Props = {
  kind: string
  term: string
  en: boolean
  open: (kind: string, term: string, label: string) => void
}

const entries = [
  ['qiRadio', '随机电台', 'Random radio'],
  ['qiBanners', '首页推荐', 'Featured releases'],
  ['qiArtists', '推荐歌手', 'Featured artists'],
  ['qiVideos', '精选视频', 'Featured videos']
]

export function QiPanel({ kind, term, en, open }: Props) {
  const search = ['music', 'album', 'artist'].includes(kind) && term.trim()
  if (
    !search &&
    !['recommended', 'hot', 'new', 'newAlbum', 'hotSongs', 'singers', 'mvTop', 'rank'].includes(kind)
  )
    return null
  const links = search ? [['qiOverview', '综合搜索', 'All results']] : entries
  return (
    <div className="row categories" role="group" aria-label={en ? 'Qianqian Music' : '千千音乐'}>
      {links.map(([target, zh, english]) => {
        const label = en ? english : zh
        return (
          <button
            type="button"
            className="pill"
            key={target}
            onClick={() => open(target, search ? term : '', search ? label + ' · ' + term : label)}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}
