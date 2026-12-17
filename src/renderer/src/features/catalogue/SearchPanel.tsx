import { useEffect, useState, type RefObject } from 'react'
import {
  ArrowRight,
  ChartNoAxesColumn,
  type LucideIcon,
  X,
  History,
  TrendingUp,
  Trash2,
  Mic2,
  Disc3,
  ListMusic,
  Music2,
  Clapperboard,
  Podcast,
  Radio,
  UserRound,
  Captions
} from 'lucide-react'
import { channels, songChannels, otherChannels, programOnly } from '../../../../shared/sources'
import { userInput } from '../../../../shared/user'
import { programInput, radioInput } from '../../../../shared/radio'
import { artistInput } from '../../../../shared/artist'
import { albumInput } from '../../../../shared/album'
import { playlistInput } from '../../../../shared/playlist'
import { sourcesFor, supports } from '../../../../shared/catalogue'
import type { Shared } from '../../App'
import { api } from '../../audio/audio'
import { sourceIcon } from '../tracks/TrackBadges'
import { Segments } from '../../ui/Controls'

const searchIcons: Record<string, LucideIcon> = {
  music: Music2,
  programSearch: Podcast,
  lyricSearch: Captions,
  artist: Mic2,
  album: Disc3,
  playlist: ListMusic,
  radio: Radio,
  user: UserRound,
  mv: Clapperboard,
  rank: ChartNoAxesColumn
}
function CategoryIcon({ kind }: { kind: string }) {
  const Glyph = searchIcons[kind.replace(/Id$/, '')] ?? Music2
  return <Glyph aria-hidden="true" className="category-icon" size={17} />
}

export type CatalogueRequest = {
  author?: import('../../../../shared/comments').CommentAuthor
  kind: string
  term: string
  source: string
  id: number
  name?: string
  fromPlayer?: boolean
}
export const programStation = (source: string) => programOnly.some((key) => key === source)
export function sourceMode(key: string): string {
  if (programStation(key)) return 'programSearch'
  if (['BI', 'YY', 'HK'].includes(key)) return 'mv'
  if (['DB', 'DT'].includes(key)) return 'album'
  return 'music'
}
export function searchSources(kind: string) {
  const keys = kind === 'music' ? [...songChannels, ...programOnly, ...otherChannels] : sourcesFor(kind)
  return kind.endsWith('Id') ? keys : ['ALL', ...keys]
}

export function SourcePicker({
  value,
  options,
  en,
  label,
  onChange,
  music
}: {
  value: string
  options: readonly string[]
  en: boolean
  label: string
  onChange: (key: string) => void
  music?: boolean
}) {
  return (
    <label className="source-picker" data-source={value} style={sourceIcon(value)}>
      <select
        className="station"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((k) => {
          const extra =
            music && programStation(k)
              ? en
                ? ' · Shows'
                : ' · 节目'
              : music && otherChannels.some((id) => id === k)
                ? ['LZ', 'DT', 'DB'].includes(k)
                  ? en
                    ? ' Albums'
                    : ' 专辑'
                  : k === 'FA'
                    ? en
                      ? ' Hot'
                      : ' 热门'
                    : ' MV'
                : ''
          return (
            <option key={k} value={k} className="source-option" style={sourceIcon(k)}>
              {k === 'ALL'
                ? en
                  ? 'All sources'
                  : '全部音源'
                : channels[k as keyof typeof channels] + extra}
            </option>
          )
        })}
      </select>
    </label>
  )
}

export function SearchPanel({
  s,
  en,
  send,
  source,
  kind,
  q,
  hasResults,
  input,
  changeKind,
  changeSource,
  edit,
  submit
}: Pick<Shared, 's' | 'en' | 'send'> & {
  source: string
  kind: string
  q: string
  hasResults: boolean
  input: RefObject<HTMLInputElement | null>
  changeKind: (key: string, quick?: boolean) => void
  changeSource: (key: string) => void
  edit: (text: string) => void
  submit: (text: string) => void
}) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const kinds: Record<string, string> = {
    music: cn('歌曲', 'Songs'),
    programSearch: cn('节目', 'Shows'),
    artist: cn('歌手', 'Artists'),
    album: cn('专辑', 'Albums'),
    playlist: cn('歌单', 'Playlists'),
    lyricSearch: cn('歌词', 'Lyrics'),
    mv: 'MV',
    radio: source === 'DB' ? cn('电影、图书与游戏', 'Movies, books & games') : cn('电台', 'Radio'),
    user: cn('用户', 'Users'),
    playlistId: cn('歌单 ID', 'Playlist ID'),
    rankId: cn('榜单 ID', 'Chart ID'),
    albumId: cn('专辑 ID', 'Album ID'),
    artistId: cn('歌手 ID', 'Artist ID'),
    radioId: cn('电台 ID', 'Radio ID'),
    userId: cn('用户 ID', 'User ID')
  }
  const [tips, setTips] = useState<string[]>([])
  const music = kind === 'music',
    byId = kind.endsWith('Id')
  useEffect(() => {
    input.current?.setCustomValidity('')
  }, [kind, source, input, q])
  const history = music ? s.searches : s.catalogSearches[kind] || []
  const inputTerm = q.trim()
  const suggestions = inputTerm ? s.prefs.suggest : s.prefs.hotSearch
  const direct = kind === 'programSearch' && (/^https?:\/\//i.test(inputTerm) || /^id:/i.test(inputTerm))
  const offer = suggestions && !hasResults && !byId && !direct
  useEffect(() => {
    setTips([])
    if (!offer) return
    let alive = true
    const task = setTimeout(() => {
      const key = inputTerm ? 'suggest' : 'trends'
      if (!supports(source, key)) return
      void api
        .discover(key, inputTerm, 1, source)
        .then((r) => {
          if (alive) setTips([...new Set(r.notes)].filter(Boolean).slice(0, 10))
        })
        .catch(() => {})
    }, 300)
    return () => {
      alive = false
      clearTimeout(task)
    }
  }, [inputTerm, source, offer])
  const clearTitle = music
    ? cn('清除搜索历史', 'Clear search history')
    : cn('清除此分类的搜索历史', 'Clear section history')
  const clearHistory = () => send(music ? { type: 'clearSearch' } : { type: 'clearSection', id: kind })
  const options = Object.keys(kinds)
  const modes = [
    ...(source === 'ALL' || songChannels.some((id) => id === source) ? ['music'] : []),
    ...['programSearch', 'lyricSearch'].filter((id) => supports(source, id))
  ]
  const hasModes = modes.length > 1 && modes.includes(kind)
  const text = music
    ? cn('搜索在线歌曲', 'Search songs')
    : cn(byId ? '输入' : '搜索', 'Find ') + kinds[kind]
  return (
    <>
      <div className="explore-heading">
        <h1>{cn('搜索', 'Search')}</h1>
        {hasModes && (
          <Segments
            label={cn('音源搜索方式', 'Source search modes')}
            items={modes.map((key) => kinds[key])}
            icons={modes.map((key) => (
              <CategoryIcon key={key} kind={key} />
            ))}
            value={modes.indexOf(kind)}
            change={(i) => changeKind(modes[i], true)}
          />
        )}
        <div className="grow" />
        {hasResults && !music && !!history.length && (
          <button
            className="btn clear-category"
            title={clearTitle}
            aria-label={clearTitle}
            onClick={clearHistory}
          >
            <Trash2 size={15} />
          </button>
        )}
        <SourcePicker
          value={source}
          options={searchSources(kind)}
          label={cn('搜索音源', 'Search source')}
          en={en}
          onChange={changeSource}
          music={music}
        />
      </div>
      <form
        role="search"
        className="search-field"
        onSubmit={(e) => {
          e.preventDefault()
          if (kind === 'userId' && !userInput(q, source)) {
            input.current?.setCustomValidity(
              cn('请输入当前音源的用户 ID 或完整主页链接', 'Enter a user ID or a full profile URL')
            )
            input.current?.reportValidity()
            return
          }
          if (kind === 'programSearch' && /^https?:\/\//i.test(q.trim()) && !programInput(q,source)) {
            input.current?.setCustomValidity(cn('请粘贴喜马拉雅或猫耳单期节目链接。专辑链接请用「电台 ID」打开。','Use a Ximalaya or MissEvan episode URL. Open albums under Radio ID.'))
            input.current?.reportValidity()
            return
          }
          if (kind === 'radioId' && !radioInput(q, source)) {
            input.current?.setCustomValidity(
              cn('请输入当前音源的电台 ID 或完整电台链接', 'Enter a radio ID or a full station URL')
            )
            input.current?.reportValidity()
            return
          }
          if (kind === 'artistId' && !artistInput(q, source)) {
            input.current?.setCustomValidity(
              cn('请输入当前音源的歌手 ID 或完整歌手链接', 'Enter an artist ID or a full artist URL')
            )
            input.current?.reportValidity()
            return
          }
          if (kind === 'albumId' && !albumInput(q, source)) {
            input.current?.setCustomValidity(
              cn('请输入当前音源的专辑 ID 或完整专辑链接', 'Enter an album ID or a full album URL')
            )
            input.current?.reportValidity()
            return
          }
          if (kind === 'playlistId' && !playlistInput(q, source)) {
            input.current?.setCustomValidity(
              cn(
                '请输入当前音源的歌单 ID 或完整歌单链接',
                'Enter a playlist ID for this provider or a full playlist URL'
              )
            )
            input.current?.reportValidity()
            return
          }
          submit(q.trim())
        }}
      >
        <CategoryIcon kind={kind} />
        <label className="search-type">
          <select
            value={kind}
            aria-label={cn('搜索类型', 'Search type')}
            onChange={(e) => changeKind(e.target.value)}
          >
            {options
              .filter((id) => !id.endsWith('Id'))
              .map((id) => (
                <option key={id} value={id}>
                  <CategoryIcon kind={id} />
                  {kinds[id]}
                </option>
              ))}
            <optgroup label={cn('按 ID 查找', 'Find by ID')}>
              {options
                .filter((id) => id.endsWith('Id'))
                .map((id) => (
                  <option key={id} value={id}>
                    <CategoryIcon kind={id} />
                    {kinds[id]}
                  </option>
                ))}
            </optgroup>
          </select>
        </label>
        <input
          type="text"
          spellCheck={false}
          autoComplete="off"
          maxLength={
            kind === 'playlistId' ||
            kind === 'albumId' ||
            kind === 'artistId' ||
            kind === 'radioId' ||
            kind === 'userId'
              ? 2000
              : music
                ? 120
                : 180
          }
          ref={input}
          placeholder={
            kind === 'playlistId'
              ? cn('输入歌单 ID 或粘贴完整歌单链接', 'Playlist ID or full playlist URL')
              : kind === 'userId'
                ? cn('输入用户 ID 或粘贴完整主页链接', 'User ID or full profile URL')
                : kind === 'radioId'
                  ? cn('电台 ID、电台链接或喜马拉雅 RSS 地址', 'Station ID, URL or Ximalaya RSS link')
                  : kind==='programSearch'
                  ? cn('关键词或喜马拉雅、猫耳单期链接','Keywords or Ximalaya / MissEvan episode URL')
                  : kind === 'artistId'
                    ? cn('输入歌手 ID 或粘贴完整歌手链接', 'Artist ID or full artist URL')
                    : kind === 'albumId'
                      ? cn('输入专辑 ID 或粘贴完整专辑链接', 'Album ID or full album URL')
                      : kind === 'lyricSearch'
                        ? cn('输入记得的一句歌词', 'Enter a line you remember')
                        : text
          }
          aria-label={text}
          value={q}
          onChange={(e) => edit(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape' && q) {
              e.stopPropagation()
              edit('')
            }
          }}
        />
        {q && (
          <button
            type="button"
            className="btn"
            aria-label={cn('清除输入', 'Clear input')}
            onClick={() => {
              edit('')
              input.current?.focus()
            }}
          >
            <X size={17} />
          </button>
        )}
        <button
          className="search-submit"
          aria-label="Search"
          disabled={!inputTerm && !(music && ['LZ', 'FA'].includes(source))}
        >
          <ArrowRight size={20} />
        </button>
      </form>
      {!hasResults && (
        <div className="scroll search-start">
          {!!history.length && (
            <section>
              <div className="search-caption">
                <History />
                {cn('最近搜索', 'Recent searches')}
                <button title={clearTitle} aria-label={clearTitle} onClick={clearHistory}>
                  <Trash2 />
                </button>
              </div>
              <div className="history-chips">
                {history.slice(0, 10).map((x) => (
                  <button key={x} onClick={() => submit(x)}>
                    {x}
                  </button>
                ))}
              </div>
            </section>
          )}
          {offer && !!tips.length ? (
            <section>
              <div className="search-caption">
                <TrendingUp />
                {inputTerm ? cn('搜索建议', 'Suggestions') : cn('热门搜索', 'Trending searches')}
              </div>
              <div
                className="trending-terms"
                style={{ gridTemplateRows: 'repeat(' + Math.ceil(tips.length / 2) + ', auto)' }}
              >
                {tips.map((x, i) => (
                  <button key={x} onClick={() => submit(x)}>
                    <b>{String(i + 1).padStart(2, '0')}</b>
                    <span>{x}</span>
                    <ArrowRight />
                  </button>
                ))}
              </div>
            </section>
          ) : (
            !byId && (
              <section>
                <div className="search-caption">{cn('按类型查找', 'Search by type')}</div>
                <div className="quick-types">
                  {options
                    .filter((key) => !key.endsWith('Id') && !(hasModes && modes.includes(key)))
                    .map((key) => (
                      <button
                        key={key}
                        aria-pressed={kind === key}
                        onClick={() => {
                          changeKind(key)
                          input.current?.focus()
                        }}
                      >
                        <CategoryIcon kind={key} />
                        {kinds[key]}
                      </button>
                    ))}
                </div>
              </section>
            )
          )}
        </div>
      )}
    </>
  )
}
