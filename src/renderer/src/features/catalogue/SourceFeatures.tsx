import type { BrowseKind } from '../../../../shared/catalogue'
import { sourceManifest } from '../../../../shared/sources'
import { Icon, type IconName } from '../../ui/Controls'
import { Choice, MenuButton } from '../../ui/Popups'
import './sourceFeatures.css'

type Feature = {
  kind: BrowseKind
  term?: string
  icon: IconName
  zh: string
  en: string
}

// These destinations belong to the source, independent of the selected tab or its response.
const features: Partial<Record<string, Feature[]>> = {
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
}

type Props = {
  source: string
  en: boolean
  open: (kind: BrowseKind, term: string, label: string) => void
}

export function sourceFeatureTitle(
  { source, kind, term }: { source: string; kind: string; term: string },
  en: boolean
) {
  const entry = features[source]?.find(
    (item) => item.kind === kind && (kind === 'kgSheetsId' || kind === 'kgBooksId' || (item.term ?? '') === term)
  )
  return entry?.[en ? 'en' : 'zh']
}

export function SourceFeatures({ source, en, open }: Props) {
  const available = sourceManifest(source)?.browse
  const entries = features[source]?.filter(({ kind }) => available?.includes(kind))
  if (!entries?.length) return null
  const title = en ? 'Source highlights' : '音源特色'
  return (
    <MenuButton
      cls="source-features"
      menuClass="source-feature-menu"
      title={title}
      content={entries.map(({ kind, term = '', icon, zh, en: english }) => {
        const label = en ? english : zh
        return (
          <Choice key={kind} icon={icon} click={() => open(kind, term, label)}>
            {label}
          </Choice>
        )
      })}
    >
      <Icon name="sourceFeatures" size={17} />
      <span>{en ? 'Highlights' : title}</span>
      <Icon name="down" size={14} />
    </MenuButton>
  )
}
