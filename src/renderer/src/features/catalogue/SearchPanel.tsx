import { useEffect, useState, type RefObject } from 'react'
import {
  ArrowRight,
  ArrowUpLeft,
  Search,
  Link2,
  Ellipsis,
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
import './search.css'
import { installedSources } from '../../../../shared/sources'
const openers: Record<string, typeof albumInput> = {
  artistId: artistInput,
  albumId: albumInput,
  userId: userInput,
  playlistId: playlistInput,
  radioId: radioInput,
  programSearch: programInput
}
function identifyLink(raw: string) {
  for (const [kind, parse] of Object.entries(openers)) {
    const match = parse(raw, 'ALL')
    if (match && supports(match.source, kind)) return { kind, ...match }
  }
}
function validTarget(kind: string, text: string, source: string) {
  if (kind === 'rankId') return /^[a-zA-Z0-9_-]{1,120}$/.test(text)
  return openers[kind]?.(text, source)
}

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
  const keys =
    kind === 'music'
      ? [...songChannels, ...installedSources.filter((k) => k === 'LZ' || k === 'FA')]
      : sourcesFor(kind)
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
  open,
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
  open: (kind: string, source: string, id: string) => void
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
  const [active, setActive] = useState(-1)
  const [editing, setEditing] = useState(false)
  const [composing, compose] = useState(false)
  const music = kind === 'music',
    byId = kind.endsWith('Id')
  const inputTerm = q.trim()
  const link = /^https?:\/\//i.test(inputTerm)
  const deep = link ? identifyLink(inputTerm) : undefined
  const direct = kind === 'programSearch' && /^id:/i.test(inputTerm)
  const history = music ? s.searches : s.catalogSearches[kind] || []
  const clearTitle = music
    ? cn('清除搜索历史', 'Clear search history')
    : cn('清除此分类的搜索历史', 'Clear section history')
  const clearHistory = () => send(music ? { type: 'clearSearch' } : { type: 'clearSection', id: kind })
  const offer =
    !byId &&
    !direct &&
    !link &&
    !composing &&
    (inputTerm ? editing && s.prefs.suggest : !hasResults && s.prefs.hotSearch && s.prefs.suggest)
  const text = music
    ? cn('搜索在线歌曲', 'Search songs')
    : cn(byId ? '输入' : '搜索', 'Find ') + kinds[kind]
  useEffect(() => {
    setTips([])
    setActive(-1)
    input.current?.setCustomValidity('')
    if (!offer) return
    const key = inputTerm ? 'suggest' : 'trends'
    if (!supports(source, key)) return
    let alive = true
    const task = setTimeout(() => {
      void api
        .discover(key, inputTerm, 1, source)
        .then((r) => {
          if (alive) setTips([...new Set(r.notes || [])].filter(Boolean).slice(0, inputTerm ? 7 : 10))
        })
        .catch(() => {})
    }, 300)
    return () => {
      alive = false
      clearTimeout(task)
    }
  }, [source, kind, inputTerm, offer, input])
  const visible = !!(editing && inputTerm && tips.length && offer)
  const pick = (value: string) => {
    setEditing(false)
    setActive(-1)
    input.current?.focus()
    submit(value)
  }
  const openLink = () => {
    if (deep) {
      setEditing(false)
      open(deep.kind, deep.source, deep.id)
    }
  }
  const options = Object.keys(kinds).filter((k) => searchSources(k).some((s) => s !== 'ALL'))
  const main = ['music', 'programSearch', 'artist', 'album', 'playlist', 'lyricSearch', 'mv'].filter((k) =>
    options.includes(k)
  )
  const selected = main.includes(kind) ? main : [...main.slice(0, 6), kind]
  const textHint = byId
    ? cn('输入' + kinds[kind] + ' 或粘贴完整链接', kinds[kind] + ' or full URL')
    : kind === 'lyricSearch'
      ? cn('输入记得的一句歌词', 'Enter a line of lyrics')
      : kind === 'programSearch'
        ? cn('节目名、主播或单期链接', 'Show, host or episode link')
        : music
          ? cn('歌曲、歌手或分享链接', 'Song, artist or shared link')
          : text
  return (
    <>
      <div className="explore-heading lookup-heading">
        <h1>{cn('搜索', 'Search')}</h1>
        <div className="grow" />
        {hasResults && !!history.length && (
          <button
            className="btn clear-category"
            title={clearTitle}
            aria-label={clearTitle}
            onClick={clearHistory}
          >
            <Trash2 size={16} />
          </button>
        )}
        <SourcePicker
          value={source}
          options={searchSources(kind)}
          label={cn('搜索音源', 'Search source')}
          en={en}
          onChange={(k) => {
            setEditing(false)
            changeSource(k)
          }}
          music={music}
        />
      </div>
      <form
        role="search"
        className="search-field lookup-field"
        onSubmit={(e) => {
          e.preventDefault()
          if (composing) return
          if (!link && inputTerm.length > 200) {
            input.current?.setCustomValidity(cn('请输入不超过 200 个字符', 'Use up to 200 characters'))
            input.current?.reportValidity()
            return
          }
          if (visible && active >= 0) {
            pick(tips[active])
            return
          }
          if (link && !byId) {
            if (deep) {
              openLink()
              return
            }
            input.current?.setCustomValidity(
              cn('无法识别此分享链接，请检查来源与类型', 'Unknown link. Check the provider and type.')
            )
            input.current?.reportValidity()
            return
          }
          if (
            (byId && !validTarget(kind, inputTerm, source)) ||
            (direct && !programInput(inputTerm, source))
          ) {
            input.current?.setCustomValidity(
              cn('请检查当前音源的 ID 或完整链接', 'Check the ID or full URL for this provider')
            )
            input.current?.reportValidity()
            return
          }
          pick(inputTerm)
        }}
      >
        <Search size={20} aria-hidden="true" />
        <input
          type="text"
          spellCheck={false}
          autoComplete="off"
          maxLength={2000}
          ref={input}
          placeholder={textHint}
          aria-label={text}
          value={q}
          aria-autocomplete="list"
          aria-controls={visible ? 'lookup-suggestions' : undefined}
          aria-activedescendant={visible && active >= 0 ? 'lookup-tip-' + active : undefined}
          onBlur={() => setEditing(false)}
          onCompositionStart={() => compose(true)}
          onCompositionEnd={() => {
            compose(false)
            setEditing(true)
          }}
          onChange={(e) => {
            setEditing(true)
            setActive(-1)
            input.current?.setCustomValidity('')
            edit(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || composing) {
              if (e.key === 'Enter') {
                e.stopPropagation()
                e.preventDefault()
              }
              return
            }
            if (visible && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
              e.preventDefault()
              const i =
                active < 0
                  ? e.key === 'ArrowUp'
                    ? tips.length - 1
                    : 0
                  : (active + (e.key === 'ArrowUp' ? -1 : 1) + tips.length) % tips.length
              setActive(i)
              document.getElementById('lookup-tip-' + i)?.scrollIntoView({ block: 'nearest' })
            }
            if (e.key === 'Escape') {
              e.stopPropagation()
              e.preventDefault()
              if (visible) {
                setEditing(false)
                setActive(-1)
              } else if (q) edit('')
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
        {visible && (
          <div
            id="lookup-suggestions"
            role="listbox"
            aria-label={cn('搜索建议', 'Suggestions')}
            className="lookup-tips"
          >
            {tips.map((item, i) => (
              <button
                key={item}
                type="button"
                id={'lookup-tip-' + i}
                role="option"
                aria-selected={i === active}
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(item)}
              >
                <Search size={15} />
                <span>{item}</span>
                <ArrowUpLeft size={15} />
              </button>
            ))}
          </div>
        )}
      </form>
      {deep && !byId && (
        <button className="lookup-direct" onClick={openLink}>
          <Link2 size={16} />
          {cn('打开', 'Open ')}
          {channels[deep.source as keyof typeof channels]} · {kinds[deep.kind].replace(/ ID$/, '')}
          <ArrowRight size={15} />
        </button>
      )}
      <div className="lookup-tabs" role="group" aria-label={cn('音源搜索方式', 'Source search modes')}>
        {selected.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === kind}
            data-kind={key}
            onClick={() => {
              setEditing(false)
              changeKind(key, true)
              input.current?.focus()
            }}
          >
            <CategoryIcon kind={key} />
            {kinds[key]}
          </button>
        ))}
        <label className="search-type lookup-more">
          <span>
            <Ellipsis size={16} />
            {cn('更多', 'More')}
          </span>
          <select
            aria-label={cn('搜索类型', 'Search type')}
            value={kind}
            onChange={(e) => {
              setEditing(false)
              changeKind(e.target.value)
            }}
          >
            {options
              .filter((k) => !k.endsWith('Id'))
              .map((k) => (
                <option key={k} value={k}>
                  <CategoryIcon kind={k} />
                  {kinds[k]}
                </option>
              ))}
            <optgroup label={cn('按 ID 打开', 'Open by ID')}>
              {options
                .filter((k) => k.endsWith('Id'))
                .map((k) => (
                  <option key={k} value={k}>
                    <CategoryIcon kind={k} />
                    {kinds[k]}
                  </option>
                ))}
            </optgroup>
          </select>
        </label>
      </div>
      {!hasResults && (
        <div className="scroll search-start">
          {!!history.length && (
            <section>
              <div className="search-caption">
                <History />
                {cn('最近搜索', 'Recent searches')}
                <button className="btn" aria-label={clearTitle} title={clearTitle} onClick={clearHistory}>
                  <Trash2 size={16} />
                </button>
              </div>
              <div className="history-chips">
                {history.slice(0, 10).map((term) => (
                  <span key={term} className="lookup-chip">
                    <button title={term} onClick={() => pick(term)}>
                      {term}
                    </button>
                    <button
                      aria-label={cn('删除搜索记录 ', 'Remove search ') + term}
                      onClick={() => send({ type: 'forgetSearch', kind, term })}
                    >
                      <X size={13} />
                    </button>
                  </span>
                ))}
              </div>
            </section>
          )}
          {!inputTerm && !!tips.length && (
            <section>
              <div className="search-caption">
                <TrendingUp />
                {cn('热门搜索', 'Trending')}
              </div>
              <div
                className="trending-terms"
                style={{ gridTemplateRows: 'repeat(' + Math.ceil(tips.length / 2) + ', auto)' }}
              >
                {tips.map((x, i) => (
                  <button key={x} onClick={() => pick(x)}>
                    <b>{String(i + 1).padStart(2, '0')}</b>
                    <span>{x}</span>
                    <ArrowRight />
                  </button>
                ))}
              </div>
            </section>
          )}
          {!tips.length && !history.length && !deep && (
            <div className="lookup-guide">
              <CategoryIcon kind={kind} />
              <span>{textHint}</span>
            </div>
          )}
        </div>
      )}
    </>
  )
}
