import { Icon, type IconName } from '../../ui/Controls'
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  AudioLines,
  Bell,
  CalendarDays,
  ChartNoAxesColumn,
  Clapperboard,
  Disc3,
  Film,
  Flame,
  Headphones,
  Heart,
  History,
  Image,
  ListMusic,
  ListPlus,
  MicVocal,
  Music2,
  Radio,
  Sparkles,
  Star,
  UserRoundPlus,
  Users,
  Video,
  type LucideIcon
} from 'lucide-react'
import type { SubPage } from '../../../../shared/profiles'

const sections = {
  playlistSubscribersId: 'playlistListeners',
  radioDescId: ArrowDownWideNarrow,
  radioPostersId: Image,
  radioArtistsId: 'contributors',
  radioSubscribersId: 'radioListeners',
  userFeaturedId: Star,
  userAudioSavedId: Heart,
  userCollectionsId: ListMusic,
  userWeekId: CalendarDays,
  userAllId: History,
  userDescId: ArrowDownWideNarrow,
  userRecommendedId: Sparkles,
  userHotId: Flame,
  userVideosId: Video,
  userVideosPlayedId: ChartNoAxesColumn,
  userVideosSavedId: Heart,
  userFollowsId: UserRoundPlus,
  userFansId: Users,
  userCoversId: MicVocal,
  userBackingId: AudioLines,
  artistFansId: 'artistListeners',
  artistPartnersId: 'artistTeam',
  artistPhotosId: 'photoStack',
  artistTopId: Flame,
  artistAlbumsId: Disc3,
  artistVideosId: Clapperboard,
  userCreatedId: ListPlus,
  userSavedId: Star,
  userAlbumsId: 'albumsSaved',
  userRadiosId: Radio,
  userSubscriptionsId: Bell
} satisfies Record<SubPage, LucideIcon | IconName>

export function profileGlyph(source: string, kind: string): LucideIcon | IconName {
  if (kind === 'radioId') {
    if (source === 'XM') return ArrowUpNarrowWide
    return source === 'DB' ? 'photoStack' : Headphones
  }
  if (kind === 'artistId') {
    if (source === 'ME') return Radio
    return source === 'DB' ? Film : Music2
  }
  if (kind === 'userId') {
    if (source === 'XM') return ArrowUpNarrowWide
    if (source === 'HK') return Video
    if (source === 'DB' || source === 'DT') return Disc3
    if (source === 'QQ' || source === 'NC') return ListMusic
    return AudioLines
  }
  if (source === 'XM' && kind === 'userRadiosId') return Disc3
  if (source === 'DB' && kind === 'userRadiosId') return Film
  return Object.hasOwn(sections, kind) ? sections[kind as SubPage] : ListMusic
}

export function ProfileIcon({ source, kind }: { source: string; kind: string }) {
  const Glyph = profileGlyph(source, kind)
  if (typeof Glyph === 'string') return <Icon name={Glyph} cls="action-symbol" size={15} />
  return <Glyph size={15} aria-hidden="true" className="action-symbol" />
}
