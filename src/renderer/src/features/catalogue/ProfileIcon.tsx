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
  Images,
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
  playlistSubscribersId: Users,
  radioDescId: ArrowDownWideNarrow,
  radioPostersId: Image,
  radioArtistsId: Users,
  radioSubscribersId: UserRoundPlus,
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
  artistFansId: Users,
  artistPartnersId: Users,
  artistPhotosId: Images,
  artistTopId: Flame,
  artistAlbumsId: Disc3,
  artistVideosId: Clapperboard,
  userCreatedId: ListPlus,
  userSavedId: Star,
  userAlbumsId: Disc3,
  userRadiosId: Radio,
  userSubscriptionsId: Bell
} satisfies Record<SubPage, LucideIcon>

function glyph(source: string, kind: string): LucideIcon {
  if (kind === 'radioId') {
    if (source === 'XM') return ArrowUpNarrowWide
    return source === 'DB' ? Images : Headphones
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
  const Glyph = glyph(source, kind)
  return <Glyph size={15} aria-hidden="true" className="action-symbol" />
}
