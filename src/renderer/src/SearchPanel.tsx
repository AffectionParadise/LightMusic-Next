import { useEffect, useState, type RefObject } from 'react'
import {
  ArrowRight,
  Search,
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
import { channels, songChannels, otherChannels, programOnly } from '../../shared/sources'
import { sourcesFor, supports } from '../../shared/catalogue'
import type { Shared } from './App'
import { api } from './audio'
import { sourceIcon } from './TrackBadges'
import { Segments } from './Controls'

export type CatalogueRequest = { kind: string; term: string; source: string; id: number; name?: string }
export const programStation = (source: string) => programOnly.some((key) => key === source)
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
    radio: source === 'DB' ? cn('电影', 'Movies') : cn('电台', 'Radio'),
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
  const history = music ? s.searches : s.catalogSearches[kind] || []
  const inputTerm = q.trim()
  const suggestions = inputTerm ? s.prefs.suggest : s.prefs.hotSearch
  const offer = suggestions && !hasResults && !byId
  useEffect(() => {
    setTips([])
    if (!offer) return
    let alive = true
    const task = setTimeout(() => {
      const key = inputTerm ? 'suggest' : 'trends'
      void api
        .discover(key, inputTerm, 1, supports(source, key) ? source : 'NC')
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
          submit(q.trim())
        }}
      >
        <Search size={21} aria-hidden />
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
                  {kinds[id]}
                </option>
              ))}
            <optgroup label={cn('按 ID 查找', 'Find by ID')}>
              {options
                .filter((id) => id.endsWith('Id'))
                .map((id) => (
                  <option key={id} value={id}>
                    {kinds[id]}
                  </option>
                ))}
            </optgroup>
          </select>
        </label>
        <input
          list={music ? undefined : 'catalog-history'}
          autoComplete="off"
          maxLength={music ? 120 : 180}
          ref={input}
          placeholder={text}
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
        {!music && (
          <datalist id="catalog-history">
            {history.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        )}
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
                  {Object.entries({
                    ...(!hasModes && { music: Music2, programSearch: Podcast, lyricSearch: Captions }),
                    artist: Mic2,
                    album: Disc3,
                    playlist: ListMusic,
                    radio: Radio,
                    user: UserRound,
                    mv: Clapperboard
                  }).map(([key, Icon]) => (
                    <button
                      key={key}
                      aria-pressed={kind === key}
                      onClick={() => {
                        changeKind(key)
                        input.current?.focus()
                      }}
                    >
                      <Icon />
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
