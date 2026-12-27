import type { LucideIcon } from 'lucide-react'
import {
  Activity,
  Album,
  AudioLines,
  AudioWaveform,
  Badge,
  BookOpenText,
  BookHeart,
  Bookmark,
  CalendarHeart,
  CalendarDays,
  CalendarRange,
  Cast,
  ChartColumn,
  ChartNoAxesCombined,
  ChartPie,
  Clapperboard,
  Clock3,
  Cloud,
  ContactRound,
  Crown,
  Disc3,
  DiscAlbum,
  Ear,
  FolderHeart,
  FolderOpen,
  GalleryVerticalEnd,
  Handshake,
  Headphones,
  HeartCrack,
  HeartPulse,
  House,
  Library,
  LibraryBig,
  ListMusic,
  ListOrdered,
  ListRestart,
  ListX,
  MailOpen,
  MessageSquareText,
  MicVocal,
  MonitorPlay,
  Music2,
  Mic,
  Radar,
  Radio,
  RadioReceiver,
  RadioTower,
  ShoppingBag,
  Sparkles,
  SquarePlay,
  ThumbsUp,
  TvMinimalPlay,
  UserRoundCheck,
  UserRoundMinus,
  UserRoundSearch,
  UsersRound,
  Video
} from 'lucide-react'
import type { PersonalFeed } from '../../../../shared/sourceAccounts'
import type { IconName } from '../../ui/Controls'

// The overflow menu and its pinned selection use the same symbol.
const icons = {
  daily: CalendarHeart,
  dailyHistory: CalendarRange,
  suggestedCreators: UserRoundSearch,
  wishAlbums: BookHeart,
  listeningAlbums: Ear,
  newSongs: Music2,
  newVideos: Clapperboard,
  suggestedRadios: RadioTower,
  suggestedPrograms: Mic,
  familiar: HeartPulse,
  suggestedVideos: MonitorPlay,
  followingDynamic: Activity,
  recentFollowing: ContactRound,
  liveFollowing: Cast,
  topics: BookOpenText,
  receivedComments: MailOpen,
  friends: Handshake,
  purchasedAlbums: DiscAlbum,
  home: House,
  radar: Radar,
  fm: Radio,
  likes: 'likedLibrary',
  playlists: 'playlists',
  collectedPlaylists: FolderHeart,
  audioCollections: Library,
  playlist: ListOrdered,
  recommended: ListMusic,
  albums: 'albumsSaved',
  artists: 'artists',
  likedVideos: ThumbsUp,
  watchLater: Clock3,
  videos: Video,
  radios: 'radios',
  cloud: Cloud,
  recent: 'trackHistory',
  recentVideos: TvMinimalPlay,
  recentAlbums: Disc3,
  recentPlaylists: ListRestart,
  recentRadios: RadioReceiver,
  recentVoices: AudioLines,
  week: ChartNoAxesCombined,
  yearRank: CalendarDays,
  allTime: 'charts',
  myRadio: MicVocal,
  programs: AudioWaveform,
  following: UserRoundCheck,
  followers: UsersRound,
  counts: ChartPie,
  accountStats: ChartColumn,
  level: Badge,
  membership: Crown,
  dislikedSongs: HeartCrack,
  dislikedArtists: UserRoundMinus,
  dislikedStyles: ListX,
  myComments: MessageSquareText,
  purchases: ShoppingBag,
  collection: 'cloudFavorites'
} as const

export function accountFeedIcons(source: string): Record<PersonalFeed, LucideIcon | IconName> {
  switch (source) {
    case 'BI':
      return { ...icons, playlists: FolderOpen, suggestedVideos: SquarePlay }
    case 'XM':
      return { ...icons, suggestedRadios: Album, radios: LibraryBig }
    case 'KG':
      return { ...icons, recommended: Headphones }
    case 'QQ':
      return { ...icons, home: GalleryVerticalEnd, fm: Sparkles, collection: Bookmark }
    case 'NC':
    case 'MG':
      return { ...icons, collection: Bookmark }
    default:
      return icons
  }
}
