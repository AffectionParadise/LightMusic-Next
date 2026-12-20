import type { BrowseKind } from './catalogue'

// Only expose these roots for their own provider. Some catalogue routes
// also accept detail IDs, so a tab needs a specific initial term.
const sections = {
  XM: [
    { kind: 'xmFm', icon: 'liveFm', zh: 'FM 直播电台', en: 'Live FM radio' },
    { kind: 'xmHome', icon: 'audioChannels', zh: '精选与频道', en: 'Highlights & channels' },
    { kind: 'xmCategory', icon: 'spokenTopics', zh: '分类专辑', en: 'Browse topics' },
    { kind: 'xmLatest', icon: 'newEpisodes', zh: '最近更新', en: 'Latest releases' },
    { kind: 'xmAnchors', icon: 'hostChart', zh: '主播榜', en: 'Host charts' }
  ],
  QI: [
    { kind: 'qiRadio', icon: 'randomRadio', zh: '随机电台', en: 'Random radio' },
    { kind: 'qiBanners', icon: 'featuredReleases', zh: '首页推荐', en: 'Featured releases' },
    { kind: 'qiArtists', icon: 'featuredArtists', zh: '推荐歌手', en: 'Featured artists' },
    { kind: 'qiVideos', icon: 'featuredVideos', zh: '精选视频', en: 'Featured videos' }
  ],
  KG: [
    {
      kind: 'kgChartsId',
      term: 'recommended',
      icon: 'featuredCharts',
      zh: '推荐榜单',
      en: 'Featured charts'
    },
    { kind: 'kgBooksId', term: '906', icon: 'freeAudiobooks', zh: '免费听书', en: 'Free audiobooks' },
    { kind: 'kgSheetsId', term: 'rank_1_0', icon: 'scoreCatalogue', zh: '曲谱目录', en: 'Sheet music' }
  ],
  QQ: [
    { kind: 'qqRadar', icon: 'musicRadar', zh: '音乐雷达', en: 'Music radar' },
    { kind: 'qqFeed', icon: 'featuredPlaylists', zh: '更多推荐歌单', en: 'Recommended playlists' }
  ]
} as const satisfies Record<
  string,
  readonly {
    kind: BrowseKind
    term?: string
    icon: string
    zh: string
    en: string
  }[]
>

type Section = (typeof sections)[keyof typeof sections][number]

export function sourceSections(source: string): readonly Section[] {
  return Object.hasOwn(sections, source) ? sections[source as keyof typeof sections] : []
}

export function sourceSectionOwner(kind: string) {
  return Object.keys(sections).find((source) => sourceSections(source).some((s) => s.kind === kind))
}

export function sectionTerm(source: string, kind: string) {
  const section = sourceSections(source).find((item) => item.kind === kind)
  return section && 'term' in section ? section.term : ''
}

// Preserve the order of the common sections across providers. Exclusive
// sections sit alongside their peers, even inside the overflow menu.
const sectionOrder = [
  'xmHome',
  'xmCategory',
  'xmLatest',
  'xmAnchors',
  'rank',
  'kgChartsId',
  'hotSongs',
  'new',
  'rising',
  'qqRadar',
  'qiRadio',
  'qiBanners',
  'recommended',
  'qqFeed',
  'hot',
  'latestPlaylists',
  'allPlaylists',
  'tags',
  'newAlbum',
  'singers',
  'qiArtists',
  'mvTop',
  'qiVideos',
  'hotRadio',
  'xmFm',
  'newRadio',
  'program',
  'kgBooksId',
  'kgSheetsId'
]
const sectionRank = new Map(sectionOrder.map((kind, index) => [kind, index]))

const rank = (id: string) =>
  id === 'saved' ? sectionOrder.length + 1 : (sectionRank.get(id) ?? sectionOrder.length)

export function compareSections([a]: readonly string[], [b]: readonly string[]) {
  return rank(a) - rank(b)
}
