export type Endpoint = 'lyrics' | 'obs' | 'stage'
export type Account = 'navidrome' | 'sync'
export const connectionDefaults = {
  obs: false,
  obsPort: 32110,
  transparent: true,
  showSong: true,
  hidePaused: false,
  keepMotion: false,
  layout: 'line' as 'line' | 'pair' | 'folia',
  alignment: 'center' as 'left' | 'center' | 'right',
  secondary: 'translation' as 'translation' | 'roman' | 'both' | 'stage' | 'off',
  size: 54,
  color: '#ffffff',
  obsPalette: 'follow' as 'follow' | 'custom' | 'cover',
  obsAccent: '#82bdff',
  obsBackground: '#101724',
  delay: 0,
  lyrics: false,
  lyricsPort: 32109,
  translations: true,
  words: true,
  stage: false,
  stagePlayerRead: false,
  stagePort: 32111,
  source: 'api' as 'api' | 'now' | 'cap',
  capPort: 8765,
  nowPort: 9863,
  player: '',
  basis: 'play_time' as 'timestamp' | 'play_time',
  sticky: false,
  discord: false,
  appId: '',
  shareArtist: true,
  shareAlbum: false,
  sharePaused: false,
  shareCover: false,
  showTime: true
}
export type ConnectionOptions = typeof connectionDefaults
export const libraryViews = [
  'songs', 'albums', 'artists', 'playlists', 'newest', 'recent', 'alphabeticalByName',
  'random', 'starred', 'album', 'artist', 'playlist'
] as const
export type LibraryView = (typeof libraryViews)[number]
export type LibraryQuery = { view: LibraryView; value: string; page: number }
export type LibraryEntry = { id: string; title: string; artist: string; view: 'album' | 'artist' | 'playlist' }
export type LibraryPage = LibraryQuery & {
  more: boolean; title?: string; entries: LibraryEntry[]; cover?: string; revision?: string
}
export type ServerInfo = {
  version: string
  server: string
  extensions: string[]
  folders: string[]
  download?: boolean
  stream?: boolean
}
type ServerSelection = { song: string; index?: number }
export type ServerEdit =
  | ({ type: 'serverStar'; value: boolean } & ServerSelection)
  | ({ type: 'serverAdd'; playlist: string } & ServerSelection)
  | { type: 'serverRemove'; playlist: string; song: string; index: number }
  | { type: 'serverCreate'; name: string }
  | { type: 'serverRename'; playlist: string; name: string }
  | { type: 'serverDelete'; playlist: string }
export type ConnectionAction =
  | ServerEdit
  | { type: 'serverTargets' }
  | { type: 'serverReports'; enabled: boolean }
  | { type: 'status' | 'copyStageAddress' | 'preview' | 'clear' | 'retryDiscord' }
  | { type: 'configure'; patch: Partial<ConnectionOptions> }
  | { type: 'copy' | 'retry'; target: Endpoint }
  | { type: 'rotate'; target: 'obs' | 'stage' }
  | {
      type: 'connect'
      target: Account
      address: string
      username?: string
      secret: string
      remember: boolean
    }
  | { type: 'disconnect' | 'forget' | 'reconnect' | 'cancel'; target: Account }
  | { type: 'browse' | 'import' | 'listen'; value: string }
  | ({ type: 'library' } & LibraryQuery)
  | { type: 'libraryBack' }
  | { type: 'pull' | 'push' }
  | { type: 'startupThemes'; target: 'sync'; enabled: boolean }
export type ServiceState = 'off' | 'starting' | 'active' | 'busy' | 'failed' | 'denied' | 'occupied'
export type RemoteSong = {
  id: string; title: string; artist: string; album: string; duration: number; index?: number; starred?: boolean
}
export type ImportedSong = RemoteSong & { lyric?: string; translation?: string }
export type AccountState = {
  owned?: { id: string; name: string }[]
  reporting?: boolean
  reportFailed?: boolean
  host?: string
  saved: boolean
  busy: boolean
  items?: RemoteSong[]
  library?: LibraryPage
  canGoBack?: boolean
  server?: ServerInfo
  updated?: string
  startupThemes?: boolean
  savedSession?: boolean
  cachedThemes?: number
  startupFailed?: boolean
}
export type ConnectionView = {
  config: ConnectionOptions
  services: Record<Endpoint | 'discord', ServiceState>
  accounts: Record<Account, AccountState>
  clients: number
  players: string[]
  title: string
  line: string
  external: boolean
  error?: string
  notice?: string
}
const choices = {
  obsPalette: ['follow','custom','cover'],
  layout: ['line', 'pair', 'folia'],
  alignment: ['left', 'center', 'right'],
  secondary: ['translation', 'roman', 'both', 'stage', 'off'],
  source: ['api', 'now', 'cap'],
  basis: ['timestamp', 'play_time']
}
export function optionsWith(base: ConnectionOptions, input: unknown): ConnectionOptions | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(connectionDefaults, key)) return
    if (typeof value !== typeof Reflect.get(connectionDefaults, key)) return
    if (typeof value === 'number') {
      const [low, high] = key === 'size' ? [18, 144] : key === 'delay' ? [-5000, 5000] : [1024, 65535]
      if (!Number.isInteger(value) || value < low || value > high) return
    } else if (typeof value === 'string') {
      if (key === 'color' || key === 'obsAccent' || key === 'obsBackground') {
        if (!/^#[0-9a-f]{6}$/i.test(value)) return
      } else if (key === 'player') {
        if (!/^[a-zA-Z0-9_-]{0,64}$/.test(value)) return
      } else if (key === 'appId') {
        if (value !== '' && !/^\d{16,24}$/.test(value)) return
      } else if (!choices[key as keyof typeof choices]?.includes(value)) return
    }
  }
  const result = { ...base, ...input }
  if (result.discord && !result.appId) return
  return result
}
export function validConnectionAction(value: unknown): value is ConnectionAction {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const v = value as Record<string, unknown>
  const account = v.target === 'navidrome' || v.target === 'sync'
  const text = (s: unknown, max: number) => typeof s === 'string' && s.length <= max && !s.includes('\0')
  const ref = (id: unknown) => typeof id === 'string' && !!id && text(id, 255) && !/[\p{Cc}]/u.test(id)
  const name = (n: unknown) => typeof n === 'string' && ref(n) && !!n.trim() && n.length <= 180
  const index = Number.isInteger(v.index) && Number(v.index) >= 0 && Number(v.index) < 24000
  const fields = (...keys: string[]) => Object.keys(v).every(k => k === 'type' || keys.includes(k))
  switch (v.type) {
    case 'serverTargets': return fields()
    case 'serverReports': return fields('enabled') && typeof v.enabled === 'boolean'
    case 'serverStar': return fields('song', 'index', 'value') && ref(v.song) &&
      (v.index === undefined || index) && typeof v.value === 'boolean'
    case 'serverAdd':
    case 'serverRemove': return fields('song', 'index', 'playlist') && ref(v.song) && ref(v.playlist) &&
      (index || v.type === 'serverAdd' && v.index === undefined)
    case 'serverCreate': return fields('name') && name(v.name)
    case 'serverRename': return fields('playlist', 'name') && ref(v.playlist) && name(v.name)
    case 'serverDelete': return fields('playlist') && ref(v.playlist)
    case 'status':
    case 'copyStageAddress':
    case 'preview':
    case 'clear':
    case 'retryDiscord':
    case 'push':
    case 'pull':
    case 'libraryBack':
      return true
    case 'configure':
      return (
        !!v.patch &&
        typeof v.patch === 'object' &&
        !Array.isArray(v.patch) &&
        Object.keys(v.patch).length <= Object.keys(connectionDefaults).length
      )
    case 'startupThemes':
      return v.target === 'sync' && typeof v.enabled === 'boolean' && Object.keys(v).length === 3
    case 'retry':
    case 'copy':
      return v.target === 'lyrics' || v.target === 'obs' || v.target === 'stage'
    case 'rotate':
      return v.target === 'obs' || v.target === 'stage'
    case 'connect':
      return (
        account &&
        text(v.address, 1024) &&
        text(v.secret, 2048) &&
        !!v.secret &&
        (v.username === undefined || text(v.username, 140)) &&
        typeof v.remember === 'boolean'
      )
    case 'forget':
    case 'disconnect':
    case 'reconnect':
    case 'cancel':
      return account
    case 'browse':
    case 'import':
      return text(v.value, 255)
    case 'listen':
      return text(v.value, 255) && !!v.value && Object.keys(v).length === 2
    case 'library':
      return typeof v.view === 'string' && libraryViews.includes(v.view as LibraryView) &&
        text(v.value, 255) && typeof v.page === 'number' && Number.isInteger(v.page) && v.page >= 0 && v.page < 1000
    default:
      return false
  }
}
