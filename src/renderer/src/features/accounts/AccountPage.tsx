import { ListViewport } from '../../ui/ListViewport'
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { entityKey, type Entity, type Track } from '../../../../shared/model'
import { coverPosition, type ArtworkMotion } from '../../lib/entityMotion'
import { Reveal } from '../../ui/Disclosure'
import { Choice, Layer, MenuButton } from '../../ui/Popups'
import { selectedTextIn } from '../../ui/textSelection'
import { VideoPoster } from '../catalogue/VideoPoster'
import { AccountVideoCaption } from './AccountVideoCaption'
import { TrackHeading } from '../tracks/TrackRow'
import { mediaTitle } from '../tracks/mediaTitle'
import { Comments } from '../comments/Comments'
import type { CatalogueRequest } from '../catalogue/SearchPanel'
import {
  CollectionHeader,
  PersonalTrack,
  AccountTile,
  DirectoryInfo,
  DetailArrow,
  LoadedActions,
  TrackBatchItems,
  MediaMark,
  RecordingPanel,
  accountCountFeed,
  cardLayout
} from './AccountDetails'
import { sourceName } from '../../../../shared/catalogue'
import { directoryKind } from '../../../../shared/directoryDownload'
import { accountItemLimit, kugouMemberCooldownMs } from '../../../../shared/sourceAccounts'
import type {
  AccountRequest,
  PersonalLink,
  PersonalAction,
  PersonalFeed,
  SourceAccount,
  PersonalItem,
  SyncPreview
} from '../../../../shared/sourceAccounts'
import { Icon } from '../../ui/Controls'
import './accountDetails.css'
import { PageTabs } from '../../ui/PageTabs'
import { UserAvatar } from '../../ui/UserAvatar'
import { askUser } from '../../ui/DecisionDialog'
import { BusyIcon } from '../../ui/BusyIcon'
import { useItemMenu } from '../../ui/useItemMenu'
import { listPrimary, pickRows, rowDestination } from '../../ui/listKeys'
import { captureRowClick, isRowContent, isRowDoubleClick } from '../../ui/rowActions'
import { appendPage, replaceKeys, type Loaded } from './pages'
import { AccountLoading, AccountMessage, SessionPanel, SyncPanel } from './AccountPanels'
import { useShortAccount } from './accountViewport'
import { accountFeedIcons } from './accountFeedIcons'
import { SourceBadge } from '../tracks/TrackBadges'
import {
  ShieldCheck,
  ChevronDown,
  Sparkles,
  Heart,
  History,
  UserRound,
  Cloud,
  CloudCheck,
  RefreshCw,
  Info,
  Disc3,
  MicVocal,
  BookmarkPlus,
  BookmarkMinus,
  ThumbsDown
} from 'lucide-react'
import { ResultBack } from '../catalogue/LookupSummary'
import { RecommendationChoices } from '../catalogue/RecommendationChoices'
import { DownloadAll } from '../tracks/DownloadAll'
import { ResourceMenu } from '../../ui/ResourceTools'
import type { Send } from '../../App'
import { QQPreferences } from './QQPreferences'
import { CloudPlaylist } from './CloudPlaylist'
import { accountError, requestAccount, currentSession } from './session'
import { emptyFeedMessage, feeds, feedName as nameOf, sectionsOf, sectionOf, countLabels, type Section } from './sections'

const mixLabels:Record<string,string>={'3006':'VIP picks','3001':'Made for you','3004':'Hidden gems',
  '3014':'Similar listeners','3101':'Concept picks','3005':'Trending now'}
function variantName(item:{id:string;name:string}|undefined,source:string,en:boolean){
  return item&&source==='KG'&&en?mixLabels[item.id]??item.name:item?.name
}
type Page = {
  feed: PersonalFeed
  page: number
  list?: string
  variant?: string
  variants?: Loaded['variants']
}
type Pending = 'foreground' | 'append' | false
type Snapshot = {
  route: Page
  data: Loaded
  top: number
  focus?: string
  parent?: Snapshot
  detail?: PersonalItem
  selected?: Set<string>
}
type Props = {
  account: SourceAccount
  covers: ArtworkMotion
  covered: boolean
  pageSize: number
  showPlays: boolean
  discover: (page: Omit<CatalogueRequest, 'id'>) => void
  send: Send
  isResourceFavorite: (key: string) => boolean
  toggleResourceFavorite: (key: string) => void
  en: boolean
  initial: { section: Section; feed?: PersonalFeed; fallback?: boolean; preview?: boolean }
  changeSection: (section: Section, feed?: PersonalFeed) => void
  back: () => void
  notice: (message: string, failed: boolean) => void
}
export function AccountPage({
  account: a,
  en,
  initial,
  changeSection,
  back,
  notice,
  discover,
  send,
  isResourceFavorite,
  toggleResourceFavorite,
  covers,
  covered,
  showPlays,
  pageSize
}: Props) {
  const cn = (a: string, b: string) => (en ? b : a)
  const [pending, wait] = useState<Pending>(false),
    [message, show] = useState('')
  const busy = pending === 'foreground'
  const [data, set] = useState<Loaded>(),
    [route, move] = useState<Page>(),
    [plan, preview] = useState<SyncPreview>()
  const variants = data ? data.variants : route?.variants
  const selectedVariant = data ? data.selectedVariant : route?.variant
  const short = useShortAccount()
  const [sessionOpen, showSession] = useState(false)
  const sessionTrigger = useRef<HTMLButtonElement>(null)
  const section = initial.section
  const [parent, remember] = useState<Snapshot>()
  const [picked, pick] = useState(new Set<string>())
  const pivot = useRef<string>(undefined)
  function select(key?: string) {
    pivot.current = key
    pick(new Set(key ? [key] : []))
  }
  const [cloud, markCloud] = useState(new Map<string, boolean>())
  const [checking, checkRow] = useState<string>()
  const [writing, lock] = useState(false)
  const [paused, pause] = useState(false)
  const [retryAt, restrict] = useState(0)
  const restricted = retryAt > 0
  useEffect(() => {
    if (!retryAt) return
    // Another view can hit the same cooldown. Keep the original deadline.
    const timer = setTimeout(() => restrict(0), Math.max(0, retryAt - Date.now()))
    return () => clearTimeout(timer)
  }, [retryAt])
  const [blocked, block] = useState(false)
  const [fallbackNotice, explain] = useState(!!initial.fallback)
  const [detail, setDetail] = useState<PersonalItem>()
  const [recording, inspect] = useState<PersonalItem>()
  const [discussion, discuss] = useState<Track>()
  const recordOrigin = useRef<{ top: number; focus: string } | undefined>(undefined)
  const publicOrigin = useRef<{ top: number; focus?: string; part?: HTMLElement } | undefined>(undefined)
  const [recheck, requireCheck] = useState(false)
  const anchor = useRef<{ top: number; focus?: string }>(undefined)
  const previewTop = useRef(0)
  const sentinel = useRef<HTMLDivElement>(null)
  const running = useRef<Pending>(false)
  const continuation = useRef<string>(undefined)
  const menu = useItemMenu()
  const sections = sectionsOf(a)
  const feedName = (feed: PersonalFeed) => nameOf(a, feed, en)
  const choices = (id: Section) => a.feeds.filter((f) => f !== 'playlist' && sectionOf(f) === id)
  const visible = choices(section)
  const view = useRef<HTMLDivElement>(null)
  // Keep the same controls and results mounted across the short-window
  // breakpoint. Only ownership of scrolling moves between the two boxes.
  const categoryAnchor = useRef<'account-tabs' | 'recommendation-choices'>(undefined)
  useLayoutEffect(() => {
    const anchor = categoryAnchor.current
    categoryAnchor.current = undefined
    if (!anchor || !short) return
    // A selection from More can resize the active label. Keep the activating
    // bar visible above the player without taking focus from the menu trigger.
    view.current?.querySelector('.' + anchor)?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [route, section, short])
  const resumeOffset = useRef(0)
  const bindView = useCallback((node: HTMLDivElement) => {
    const headerHeight = () => {
      const results = node.querySelector<HTMLElement>(':scope > .account-results')
      return results ? results.getBoundingClientRect().top - node.getBoundingClientRect().top + node.scrollTop : 0
    }
    view.current = node
    if (resumeOffset.current > 0) node.scrollTop = headerHeight() + resumeOffset.current
    const active = document.activeElement
    if (active instanceof HTMLElement && node.contains(active))
      active.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    return () => {
      resumeOffset.current = Math.max(0, node.scrollTop - headerHeight())
      view.current = null
    }
  }, [])
  const [adding, choose] = useState<{ key: string; title: string }>()
  const [editable, editList] = useState<{ key: string; title: string }>()
  const request = useRef(0)
  const heading = useRef<HTMLDivElement>(null)
  const returnTo = useRef<HTMLElement | null>(null)
  // The loading state replaces the toolbar. Find the new trigger by its action.
  const toolbarFocus = useRef<'variant' | 'sync' | 'cancel-preview' | 'refresh' | 'retry' | undefined>(undefined)
  const pendingDirectoryPlay = useRef<string | undefined>(undefined)
  const { source, revision } = a,
    base = { source, revision }
  useLayoutEffect(() => {
    if (busy || (!returnTo.current && !toolbarFocus.current)) return
    const previous = returnTo.current
    returnTo.current = null
    const action = toolbarFocus.current
    toolbarFocus.current = undefined
    if (document.activeElement !== document.body || covered) return
    if (action) {
      const name = action === 'cancel-preview' && !plan ? 'sync' : action
      const selector = name === 'retry' ? '.account-recovery button:last-child' : '.account-' + name
      const root = view.current
      const target =
        root?.querySelector<HTMLButtonElement>(selector + ':enabled') ??
        root?.querySelector<HTMLButtonElement>('.account-recovery button:enabled') ??
        root?.querySelector<HTMLButtonElement>('.account-refresh:enabled')
      target?.focus()
      return
    }
    const target = previous?.isConnected ? previous : backButton()
    if (target instanceof HTMLElement) target.focus({ preventScroll: true })
  }, [busy, revision, message, plan, covered])
  useLayoutEffect(() => {
    if (covered || !publicOrigin.current) return
    const origin = publicOrigin.current
    publicOrigin.current = undefined
    if (view.current) view.current.scrollTop = origin.top
    const el = Array.from(view.current?.querySelectorAll<HTMLElement>('[data-item]') ?? []).find(
      (r) => r.dataset.item === origin.focus
    )
    const fallback = view.current?.querySelector<HTMLElement>('.account-recording button') ?? backButton()
    const target = origin.part?.isConnected && !origin.part.matches(':disabled') && el?.contains(origin.part)
      ? origin.part : el?.matches('.tile') ? el.querySelector('button') : el
    ;(target ?? fallback)?.focus({ preventScroll: true })
  }, [covered])
  function goTo(page: Omit<CatalogueRequest, 'id'>, focus?: string) {
    const active = document.activeElement === document.body ? returnTo.current : document.activeElement
    publicOrigin.current = { top: view.current?.scrollTop ?? 0, focus,
      part: active instanceof HTMLElement ? active : undefined }
    const art =
      !page.coverOrigin &&
      focus &&
      view.current?.querySelector<HTMLElement>('[data-item="' + CSS.escape(focus) + '"] .tile-art')
    const kind =
      page.kind === 'artistId'
        ? 'artist'
        : page.kind === 'albumId'
          ? 'album'
          : page.kind === 'userId'
            ? 'user'
            : 'radio'
    const key = entityKey({ kind, source, id: page.term })
    discover(art ? { ...page, coverOrigin: coverPosition(art, key) } : page)
  }
  function save(focus: string) {
    if (data && route)
      remember({ route, data, top: view.current?.scrollTop ?? 0, focus, parent, detail, selected: picked })
  }
  function restore(saved: Snapshot) {
    pendingDirectoryPlay.current = undefined
    ++request.current
    running.current = false
    wait(false)
    lock(false)
    pause(false)
    show('')
    requireCheck(false)
    pick(saved.selected ?? new Set())
    pivot.current = saved.focus
    set(saved.data)
    move(saved.route)
    remember(saved.parent)
    setDetail(saved.detail)
    editList(saved.detail?.editable ? saved.detail : undefined)
    choose(undefined)
    preview(undefined)
    changeSection(
      sectionOf(saved.parent?.route.feed ?? saved.route.feed),
      saved.parent?.route.feed ?? saved.route.feed
    )
    anchor.current = saved
  }
  useLayoutEffect(() => {
    const mark = anchor.current,
      el = view.current
    if (!mark || !el || plan) return
    anchor.current = undefined
    el.scrollTop = mark.top
    if (mark.focus) {
      const row = Array.from(el.querySelectorAll<HTMLElement>('[data-item]')).find(
        (row) => row.dataset.item === mark.focus
      )
      const target = row?.querySelector<HTMLButtonElement>('.account-video-title:enabled') ??
        (row?.matches('.tile') ? row.querySelector('button') : row)
      target?.focus({ preventScroll: true })
    }
  }, [data, plan, recording])
  useLayoutEffect(() => {
    covers.arrive(view.current)
  }, [covers, detail, recording])
  useEffect(() => {
    if (!plan?.expires) return
    const id = setTimeout(
      () => {
        if (!running.current) {
          preview(undefined)
          anchor.current = { top: previewTop.current }
          show(cn('预览已过期，请重新预览', 'Preview expired. Preview again.'))
        }
      },
      Math.max(0, plan.expires - Date.now())
    )
    return () => clearTimeout(id)
  }, [plan, en])
  async function run(q: AccountRequest, child = false, profileAction?: (key: string) => void) {
    const append = q.op === 'feed' && q.page > 1
    if (running.current && (append || (running.current === 'foreground' && (writing || q.op !== 'feed'))))
      return
    // Paging must not dim loaded rows, replace a menu, or steal focus. Explicit
    // commands take precedence and invalidate any continuation still in flight.
    if (!append) continuation.current = undefined
    running.current = append ? 'append' : 'foreground'
    lock(q.op !== 'feed')
    if (q.op === 'preview' && !plan) previewTop.current = view.current?.scrollTop ?? 0
    const id = append ? request.current : ++request.current
    const focused = document.activeElement
    if (!append) {
      toolbarFocus.current = undefined
      if (q.op === 'feed' && 'variant' in q) toolbarFocus.current = 'variant'
      else if (q.op === 'preview' && focused?.matches('.account-sync'))
        toolbarFocus.current = plan ? 'sync' : 'cancel-preview'
      else if (q.op === 'feed' && focused?.matches('.account-recovery button')) toolbarFocus.current = 'retry'
      else if (q.op === 'feed' && focused?.matches('.account-refresh')) toolbarFocus.current = 'refresh'
    }
    if (!append && focused instanceof HTMLElement && (
      focused.matches('.account-item.video-card button') || heading.current?.parentElement?.contains(focused)))
      returnTo.current = focused
    wait(running.current)
    block(false)
    if (!append || paused) show('')
    if (q.op === 'feed' && !append) {
      if (q.feed !== 'playlist' || q.list !== pendingDirectoryPlay.current) pendingDirectoryPlay.current = undefined
      showSession(false)
      inspect(undefined)
      pause(false)
      requireCheck(false)
      select(undefined)
      set(undefined)
      markCloud(new Map())
      checkRow(undefined)
      // Keep the selector available while replacing the rows, including after a failed switch.
      move({ ...q, variants: route?.feed === q.feed ? variants : undefined })
      preview(undefined)
      if (q.feed !== 'playlist') {
        changeSection(sectionOf(q.feed), q.feed)
        if (!child) {
          remember(undefined)
          choose(undefined)
        }
        setDetail(undefined)
        editList(undefined)
      }
      if (q.feed !== 'playlists') choose(undefined)
      if (!short || !categoryAnchor.current) view.current?.scrollTo(0, 0)
    }
    try {
      const result = await requestAccount(q, () => request.current === id && currentSession(a))
      if (request.current !== id && q.op !== 'logout' && result.error !== 'expired') return
      const fresh = result.accounts.find((item) => item.source === source)
      if (q.op === 'disconnect' && fresh?.phase === 'guest') return
      if (q.op === 'logout' && fresh?.phase === 'guest') {
        notice(
          result.error
            ? cn(
                '本地已退出，未能确认平台会话已结束。请在网易云设备管理中核对。',
                'Signed out locally. Check NetEase device management to confirm the remote sign-out.'
              )
            : cn('平台会话已结束，本地已退出', 'Platform session ended. Signed out locally.'),
          !!result.error
        )
        return
      }
      if (fresh?.phase !== 'active' || fresh.revision !== revision) {
        notice(accountError(result.error || 'changed', en), true)
        return
      }
      if (result.error) {
        if (q.op === 'preview' && plan) {
          anchor.current = { top: previewTop.current }
          preview(undefined)
        }
        if (append) pause(true)
        if (result.error === 'listRestricted') {
          restrict(result.memberRestriction?.retryAt ?? Date.now() + kugouMemberCooldownMs)
          block(true)
        }
        if (result.error === 'uncertain' || result.error === 'unchanged') requireCheck(true)
        if (q.op === 'sync') {
          anchor.current = { top: previewTop.current }
          preview(undefined)
          show(
            [
              result.completed ? cn('已确认 ', 'Verified · ') + result.completed : '',
              accountError(result.error, en, result.memberRestriction),
              cn('请重新预览剩余差异', 'Preview remaining changes again.')
            ]
              .filter(Boolean)
              .join(' · ')
          )
          return
        }
        show(accountError(result.error, en, result.memberRestriction))
        if (result.error === 'changed' && (q.op === 'tracks' || q.op === 'play')) {
          select(undefined)
          inspect(undefined)
          show(
            cn(
              '列表已变化，请刷新后重新选择歌曲。',
              'The list has changed. Refresh and select tracks again.'
            )
          )
          return
        }
        if (result.error === 'changed') {
          const parentKey = q.op === 'feed' ? q.list : q.op === 'member' && q.value ? q.key : undefined
          const old = parentKey ? parent?.data : data
          const previous = parentKey ? parent?.route : route
          const key = parentKey ?? ('key' in q ? q.key : undefined)
          const item = key && old?.items.find((i) => i.key === key)
          if (old && previous && item) {
            const fresh = await requestAccount(
              { ...base, op: 'feed', feed: previous.feed, list: previous.list, page: item.page },
              () => request.current === id && currentSession(a)
            )
            if (request.current !== id) return
            const updated = fresh.page && replaceKeys(old, item.page, fresh.page)
            if (parentKey && parent)
              restore({ ...parent, data: updated ?? old, focus: undefined, selected: undefined })
            else if (updated) {
              set(updated)
              select(undefined)
            }
            requireCheck(!updated)
            show(
              updated
                ? cn('列表已核对，请重新选择', 'List verified. Select the item again.')
                : cn('列表已变化，请刷新后重新选择', 'List changed. Refresh and select again.')
            )
          }
        }
        return
      }
      if (q.op === 'link') {
        if (profileAction && result.destination?.kind === 'userId') {
          const resourceKey = entityKey({ source, kind: 'user', id: result.destination.term })
          set((old) => old && {
            ...old, items: old.items.map((row) => row.key === q.key ? { ...row, resourceKey } : row)
          })
          profileAction(resourceKey)
          return
        }
        if (result.destination) goTo({ ...result.destination, source }, q.key)
        if (result.discussion) discuss(result.discussion)
      }
      if (q.op === 'tracks' && result.feedback) show(result.feedback)
      if (q.op === 'play' || append) continuation.current = result.continuation
      if (q.op === 'check') show(cn('已验证本人身份', 'Identity verified'))
      if (q.op === 'feed') {
        if (!result.page) {
          pause(true)
          show(accountError('network', en))
          return
        }
        if (q.feed === 'likes' || (q.feed === 'playlist' && result.page.items.length)) restrict(0)
        move({ feed: q.feed, list: q.list, page: q.page,variant:q.variant })
        pause(false)
        const next = appendPage(append ? data : undefined, result.page, q.page, q.feed)
        if (!next.more) continuation.current = undefined
        if (q.continuation && next.more && !result.continuation && next.items.length >= accountItemLimit)
          show(cn('已达到账号列表的自动续载上限。', 'Reached the account queue loading limit.'))
        set(next)
      }
      if (q.op === 'preview') {
        restrict(0)
        requireCheck(false)
        preview(result.preview)
        view.current?.scrollTo(0, 0)
      }
      if (q.op === 'renew') {
        preview(undefined)
        show(cn('会话已续期，已核对本人身份', 'Session renewed and identity verified'))
      }
      if (q.op === 'sync') {
        markCloud(new Map())
        preview(undefined)
        show(cn('已确认同步 ', 'Confirmed changes · ') + result.completed)
        if (route?.feed === 'likes' && (q.direction === 'push' || !data)) {
          const updated = await requestAccount(
            { ...base, op: 'feed', feed: 'likes', page: 1 },
            () => request.current === id
          )
          if (request.current !== id) return
          if (updated.page) {
            move({ feed: 'likes', page: 1 })
            set(appendPage(undefined, updated.page, 1, 'likes'))
            view.current?.scrollTo(0, 0)
          } else {
            requireCheck(true)
            show(cn('已确认同步，喜欢列表需刷新', 'Sync verified. Refresh likes.'))
          }
        } else anchor.current = { top: previewTop.current }
      }
      if (q.op === 'member') {
        choose(undefined)
        if (q.value && parent) restore(parent)
        show(cn('已回读歌单曲目', 'Playlist membership verified'))
        if (!q.value) set((old) => old && { ...old, items: old.items.filter((i) => i.key !== q.key) })
      }
      if (q.op === 'subscribe') {
        show(cn('已回读云端收藏状态', 'Subscription verified'))
        set(
          (old) =>
            old && {
              ...old,
              items: old.items.map((item) =>
                item.key === q.key ? { ...item, subscription: q.value } : item
              )
            }
        )
      }
      if (q.op === 'dislike') {
        show(cn('已提交不感兴趣反馈', 'Feedback submitted'))
        const replacement=result.page?.items[0]
        set(old=>{
          if(!old||!old.items.some(item=>item.key===q.key))return old
          const insert=replacement&&!old.items.some(item=>item.identity===replacement.identity)
          return {...old,items:old.items.flatMap(item=>item.key!==q.key?[item]:insert?[{...replacement,page:item.page}]:[])}
        })
      }
      if (q.op === 'like') {
        show(cn('已更新云端喜欢', 'Cloud likes updated'))
        const changed = data?.items.find((item) => item.key === q.key)
        if (changed) markCloud((old) => new Map(old).set(changed.identity ?? changed.key, q.value))
        if (!q.value && route?.feed === 'likes')
          set((old) => old && { ...old, items: old.items.filter((i) => i.key !== q.key) })
      }
    } catch {
      if (request.current === id) {
        if (append) pause(true)
        const write = ['member', 'subscribe', 'like', 'dislike', 'sync', 'logout'].includes(q.op)
        if (q.op === 'sync' || q.op === 'preview') {
          if (plan) anchor.current = { top: previewTop.current }
          preview(undefined)
        }
        requireCheck(write)
        show(accountError(write ? 'uncertain' : 'network', en))
      }
    } finally {
      if (request.current === id) {
        running.current = false
        wait(false)
        lock(false)
      }
    }
  }
  const load = (feed: PersonalFeed, page = 1, list?: string) =>
    void run({ ...base, op: 'feed', feed, page, list, continuation: page > 1 ? continuation.current : undefined,
      variant:page===1&&route?.feed===feed?route.variant:undefined })
  useEffect(() => {
    // A finite list continues in the background, even before scrolling to its end.
    const seeking = pendingDirectoryPlay.current && route?.feed === 'playlist' &&
      route.list === pendingDirectoryPlay.current && !data?.items.some(item => item.kind === 'song' && !item.unavailable)
    if ((continuation.current || seeking) && route && data?.more && !pending && !paused && !plan && !recheck) {
      const timer = setTimeout(() => load(route.feed, route.page + 1, route.list), 200)
      return () => clearTimeout(timer)
    }
    const root = view.current,
      end = sentinel.current
    if (
      !root ||
      !end ||
      !route ||
      pending ||
      plan ||
      paused ||
      !data?.more ||
      recheck ||
      recording ||
      covered ||
      discussion
    )
      return
    const generation = request.current
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          generation === request.current &&
          entries.some((e) => e.isIntersecting) &&
          !running.current &&
          root.getClientRects().length &&
          !root.closest('[inert]')
        )
          load(route.feed, route.page + 1, route.list)
      },
      { root, rootMargin: '0px 0px ' + Math.round(root.clientHeight * 1.7) + 'px 0px' }
    )
    observer.observe(end)
    return () => observer.disconnect()
  }, [pending, plan, paused, route, data, recheck, recording, covered, discussion, short])
  function act(action: PersonalAction, items: PersonalItem[]) {
    if (!items.length || items.length > 500 || busy) return
    void run({ ...base, op: 'tracks', action, keys: items.map((x) => x.key) })
  }
  function link(item: PersonalItem, target: PersonalLink, artistIndex?: number) {
    if (!busy) void run({ ...base, op: 'link', target, key: item.key, artistIndex })
  }
  function see(item: PersonalItem) {
    if (busy) return
    if (a.source === 'BI' && item.video && item.videoId) {
      show('')
      const generation = request.current
      void window.light.openBiliDetails(item.videoId, item.title.slice(0, 240)).catch(() => false).then((opened) => {
        if (!opened && generation === request.current) inspect(item)
      })
      return
    }
    recordOrigin.current = { top: view.current?.scrollTop ?? 0, focus: item.key }
    if (item.kind === 'song' && !picked.has(item.key)) select(item.key)
    inspect(item)
    show('')
    view.current?.scrollTo(0, 0)
  }
  useLayoutEffect(() => {
    if (recording) {
      const target = backButton() ?? view.current?.querySelector<HTMLElement>('.account-recording button')
      target?.focus({ preventScroll: true })
      if (target?.closest('.account-viewport')) target.scrollIntoView({ block: 'nearest' })
    }
  }, [recording])
  const button = (text: string, click: () => void, primary = false, disabled = false) => (
    <button type="button" className={'pill' + (primary ? ' primary' : '')} disabled={busy || disabled} onClick={click}>
      {text}
    </button>
  )
  async function confirm(action: AccountRequest, label: string, description: string) {
    const trigger = document.activeElement
    if (running.current === 'foreground') return
    const id = request.current
    const answer = await askUser({
      kind: action.op === 'sync' || ('value' in action && action.value) ? 'playlist' : 'remove',
      title: label,
      description: sourceName(source) + ' · ' + description,
      confirm: label
    })
    if (
      answer === 'confirm' &&
      id === request.current &&
      currentSession(a) &&
      (action.op !== 'sync' ||
        (plan?.key === action.preview && (!plan.expires || Date.now() < plan.expires)))
    ) {
      if (trigger instanceof HTMLElement) returnTo.current = trigger
      await run(action)
    }
  }
  // Read on demand. Never infer cloud membership from a local heart or fetch it for every visible row.
  async function cloudAction(item: PersonalItem) {
    if (running.current === 'foreground' || !currentSession(a)) return
    let liked = route?.feed === 'likes'
    if (!liked) {
      const generation = ++request.current
      running.current = 'foreground'
      checkRow(item.key)
      wait('foreground')
      try {
        const result = await requestAccount(
          { ...base, op: 'likeStatus', key: item.key },
          () => generation === request.current && currentSession(a)
        )
        if (generation !== request.current || !currentSession(a)) return
        if (result.error || typeof result.liked !== 'boolean') {
          if (result.error === 'listRestricted')
            restrict(result.memberRestriction?.retryAt ?? Date.now() + kugouMemberCooldownMs)
          show(accountError(result.error ?? 'unavailable', en, result.memberRestriction))
          return
        }
        liked = result.liked
        markCloud((old) => new Map(old).set(item.identity ?? item.key, liked))
      } catch {
        if (generation === request.current) show(accountError('network', en))
        return
      } finally {
        if (generation === request.current) {
          checkRow(undefined)
          running.current = false
          wait(false)
        }
      }
    }
    await confirm(
      { ...base, op: 'like', key: item.key, value: !liked },
      liked ? cn('取消云端喜欢', 'Unlike') : cn('添加到云端喜欢', 'Like'),
      nickname +
        ' · ' +
        item.title +
        (source === 'QQ'
          ? cn(
              '。请在官网操作后关闭窗口，轻音将回读确认。',
              ' · Make the change on QQ Music, then close its window to verify.'
            )
          : '')
    )
  }
  function openSection(id: Section, feed = choices(id)[0]) {
    if (feed) return load(feed)
    showSession(id === 3)
    inspect(undefined)
    select(undefined)
    ++request.current
    running.current = false
    wait(false)
    view.current?.scrollTo(0, 0)
    pause(false)
    setDetail(undefined)
    requireCheck(false)
    changeSection(id)
    move(undefined)
    set(undefined)
    remember(undefined)
    preview(undefined)
    choose(undefined)
    editList(undefined)
    show('')
  }
  function backButton() {
    return heading.current?.closest('.account-content')?.querySelector<HTMLButtonElement>('.result-back')
  }
  function previous() {
    if (sessionOpen) {
      showSession(false)
      sessionTrigger.current?.focus({ preventScroll: !short })
      return
    }
    if (!writing && (detail || recording?.kind === 'info'))
      covers.capture(view.current?.querySelector<HTMLElement>('.account-collection-head [data-entity-key]'))
    if (recording) {
      if (!writing) {
        anchor.current = recordOrigin.current
        inspect(undefined)
        show('')
      }
      return
    }
    if (plan && !writing) {
      if (!data && route) {
        load(route.feed, 1, route.list)
      } else {
        anchor.current = { top: previewTop.current }
        preview(undefined)
        show('')
      }
      // A reload clears the previous action. Restore the sync trigger in either case.
      toolbarFocus.current = 'sync'
      return
    }
    if (parent) {
      if (!writing) restore(parent)
      return
    }
    back()
  }
  const start = useEffectEvent(() => {
    if (initial.preview && a.sync) {
      move({ feed: 'likes', page: 1 })
      void run({ ...base, op: 'preview' })
    } else openSection(initial.section, initial.feed)
  })
  const goBack = useEffectEvent(previous)
  useEffect(() => {
    let alive = true
    queueMicrotask(() => {
      if (alive) start()
    })
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      )
        return
      if (!(event.altKey ? event.key === 'ArrowLeft' : event.key === 'Escape')) return
      if (
        !heading.current?.getClientRects().length ||
        heading.current.closest('[inert]') ||
        document.querySelector('dialog:modal,.popup-menu,.popup-layer:not([inert]) > .backdrop')
      )
        return
      event.preventDefault()
      event.stopPropagation()
      goBack()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      alive = false
      ++request.current
      running.current = false
      window.removeEventListener('keydown', onKey, true)
    }
  }, [])
  const play = cn('播放', 'Play')
  const nickname = a.name || cn('已登录', 'Signed in')
  const identity = [
    sourceName(source),
    cn('本次登录', 'This session'),
    a.checked && cn('已验证 ', 'Verified ') + new Date(a.checked).toLocaleTimeString(en ? 'en' : 'zh-CN')
  ]
    .filter(Boolean)
    .join(' · ')
  const headingText = plan
    ? cn('预览收藏同步', 'Preview sync')
    : route
      ? feedName(route.feed)
      : cn('我的账号', 'My account')
  const hero = section === 0 && route && !detail && !plan && !adding
  const nested = !!(detail || recording || plan || adding || parent)
  const songs = data?.items.filter((item) => item.kind === 'song') ?? []
  function playFrom(item: PersonalItem) {
    const keys = songs.filter((song) => !!song.video === !!item.video).map((song) => song.key)
    if (!keys.includes(item.key) || keys.length > accountItemLimit) {
      show(cn('列表过长或已变化，请刷新或选择部分歌曲播放。', 'List too long or changed. Refresh or play a selection.'))
      return
    }
    void run({ ...base, op: 'play', key: item.key, keys })
  }
  function playDirectory(item: PersonalItem) {
    if (busy || item.kind !== 'playlist') return
    pendingDirectoryPlay.current = item.key
    save(item.key)
    setDetail(item)
    editList(item.editable ? item : undefined)
    void load('playlist', 1, item.key)
  }
  useEffect(() => {
    const key = pendingDirectoryPlay.current
    if (!key || busy || !detail || detail.key !== key || route?.feed !== 'playlist' || route.list !== key) return
    if (!data || paused) {
      pendingDirectoryPlay.current = undefined
      return
    }
    const first = songs.find(item => !item.unavailable)
    if (!first) {
      if (!data.more) {
        pendingDirectoryPlay.current = undefined
        show(cn('这个目录没有可播放的歌曲。', 'This directory has no playable songs.'))
      }
      return
    }
    pendingDirectoryPlay.current = undefined
    playFrom(first)
  }, [data, detail, busy, songs, paused, route])
  const selectedSongs = songs.filter((item) => picked.has(item.key))
  // Keep track numbering, keyboard ranges and queue order aligned in mixed collections.
  const rows =
    route &&
    data &&
    songs.length &&
    songs.length !== data.items.length &&
    cardLayout(route.feed) === 'library'
      ? [...songs, ...data.items.filter((item) => item.kind !== 'song')]
      : (data?.items ?? [])
  function chooseSong(index: number, shift: boolean, toggle: boolean) {
    if (!data) return
    const mark = {
      current: Math.max(
        0,
        rows.findIndex((item) => item.key === pivot.current)
      )
    }
    const previous = rows.flatMap((item, i) => (picked.has(item.key) ? [i] : []))
    const indices = pickRows(previous, index, mark, shift, toggle)
    pivot.current = rows[mark.current]?.key
    pick(new Set(indices.filter((i) => rows[i]?.kind === 'song').map((i) => rows[i].key)))
  }
  const shelves = route?.feed === 'home' || (route?.feed === 'recommended' && source !== 'KG')
  const listeningTime = songs.some((song) => song.playedAt !== undefined)
  const metrics = listeningTime || (showPlays && songs.some((song) => song.plays !== undefined))
  const layout = route ? cardLayout(route.feed) : 'rows'
  const videoGrid =
    (layout === 'videos' && songs.some((item) => item.video)) ||
    (source === 'BI' && route?.feed === 'playlist' && songs.length > 0 &&
      songs.length === data?.items.length && songs.every((item) => item.video))
  const directory =
    !videoGrid &&
    ['people', 'library', 'videos'].includes(layout) &&
    data?.items.some((item) => item.kind !== 'song')
  const showStatus =
    message ||
    (fallbackNotice
      ? cn('此音源没有对应栏目，已显示可用内容。', 'Category unavailable. Showing a supported category.')
      : '')
  const fail = !!message && !data && !!route && !plan
  const sessionLabel = cn('登录状态', 'Sign-in status')
  const top = (
    <div className="account-top">
      <div className="account-heading" ref={heading}>
        <div className="account-portrait">
          <UserAvatar className="account-avatar" src={a.avatar} name={nickname} en={en} />
          <SourceBadge source={source} en={en} />
        </div>
        <div className="account-identity">
          <h1 data-tip={nickname}>{nickname}</h1>
          <small data-tip={identity}>
            <i aria-hidden />
            {sourceName(source)}
            <span className="account-sign-in"> · {cn('本次登录', 'This session')}</span>
            <span>
              {a.checked
                ? ' · ' +
                  cn('已验证 ', 'Verified ') +
                  new Date(a.checked).toLocaleTimeString(en ? 'en' : 'zh-CN')
                : ''}
            </span>
          </small>
        </div>
        {showStatus && !fail && !short && (
          <div className="account-message" role="status" data-tip={showStatus}>
            <Info size={16} aria-hidden />
            <small>{showStatus}</small>
          </div>
        )}
        <button
          type="button"
          ref={sessionTrigger}
          className="pill account-session-toggle"
          aria-label={sessionLabel}
          aria-expanded={sessionOpen}
          aria-controls="account-session-panel"
          data-tip={sessionLabel}
          onClick={() => showSession(!sessionOpen)}
        >
          <ShieldCheck size={17} aria-hidden />
          <span>{sessionLabel}</span>
          <ChevronDown size={14} aria-hidden />
        </button>
      </div>
      <div id="account-session-panel">
        <Reveal mode="details" keepTriggerVisible={false}>
          {sessionOpen && (
            <div className="account-session-scroll scroll">
              <SessionPanel en={en} account={a}>
                {button(cn('重新验证', 'Verify'), () => void run({ ...base, op: 'check' }), true)}
                {(a.canRenew || a.sessionControls) &&
                  button(cn('续期登录', 'Renew session'), () => void run({ ...base, op: 'renew' }))}
                {button(
                  cn('退出本机账号', 'Sign out locally'),
                  () =>
                    void confirm(
                      { ...base, op: 'disconnect' },
                      cn('退出本机账号', 'Sign out locally'),
                      nickname +
                        cn(
                          '。清除本机保存的登录信息，保留已导入的本地收藏。',
                          '. Remove the saved sign-in from this device and keep imported favorites.'
                        )
                    )
                )}
                {a.sessionControls && (
                  <button
                    className="pill session-exit"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void confirm(
                        { ...base, op: 'logout' },
                        cn('结束平台会话', 'End platform session'),
                        cn(
                          '向网易云请求退出当前会话并清除轻音中的登录信息。',
                          'Ask NetEase to end this session and clear your local sign-in.'
                        )
                      )
                    }
                  >
                    {cn('结束平台会话', 'End platform session')}
                  </button>
                )}
              </SessionPanel>
            </div>
          )}
        </Reveal>
      </div>
    </div>
  )
  const controls = (
    <>
      {sections.length > 1 && (
        <PageTabs
          className="account-tabs"
          label={cn('账号栏目', 'Account sections')}
          en={en}
          disabled={writing}
          current={String(section)}
          items={sections.map((id) => ({
            id: String(id),
            label: (en ? ['For you', 'Library', 'History', 'Profile'] : ['推荐', '收藏', '记录', '我的'])[
              id
            ],
            icon: [Sparkles, Heart, History, UserRound][id]
          }))}
          onChange={(id) => {
            const next = sections.find((s) => String(s) === id)
            if (!writing && next !== undefined && (next !== section || plan || parent || recording)) {
              categoryAnchor.current = 'account-tabs'
              explain(false)
              openSection(next)
            }
          }}
        />
      )}
      {visible.length > 1 && (
        <RecommendationChoices
          key={section}
          icons={accountFeedIcons(source)}
          label={cn('账号分类', 'Personal categories')}
          items={visible.map((feed) => [feed, feedName(feed)] as const)}
          value={detail ? (parent?.route.feed ?? visible[0]) : (route?.feed ?? visible[0])}
          en={en}
          disabled={writing}
          onChange={(key) => {
            const next = visible.find((f) => f === key)
            if (next && (next !== route?.feed || adding || plan || recording || (!busy && !data))) {
              categoryAnchor.current = 'recommendation-choices'
              explain(false)
              load(next)
            }
          }}
        />
      )}
    </>
  )
  const retry = () =>
    route && void run({
      ...base, op: 'feed', feed: route.feed, page: 1, list: route.list,
      ...(route.variant && { variant: route.variant })
    }, !!adding)
  const page = (
    <>
      {top}
      {controls}
      <ListViewport en={en}
        className={short ? 'account-results' : 'scroll account-results'}
        ref={short ? undefined : bindView}
        aria-busy={busy}
      >
        {recording?.kind === 'info' && route && (
          <DirectoryInfo
            item={recording}
            feed={route.feed}
            label={headingText}
            en={en}
            back={previous}
            showPlays={showPlays}
          />
        )}
        {recording?.kind === 'song' && (
          <>
            <div className="account-tools">
              <div className="account-toolbar">
                <div className="account-list-title">
                  <ResultBack back={previous} en={en} />
                  <b>{headingText}</b>
                </div>
              </div>
            </div>
            <RecordingPanel
              item={recording}
              en={en}
              busy={busy}
              run={act}
              link={(target, index) => link(recording, target, index)}
              play={() => playFrom(recording)}
            />
          </>
        )}
        {!recording && (
          <>
            {detail && !plan && !adding && (
              <CollectionHeader
                item={detail}
                feed={parent?.route.feed ?? 'playlists'}
                en={en}
                showPlays={showPlays}
                count={data?.items.length}
                more={data?.more || data?.stopped || !!data?.missing}
                songs={songs}
              />
            )}
            {(route || plan) && (
              <div className="account-tools">
                <div className="account-toolbar" key={plan ? 'preview' : route?.feed}>
                  <div className="account-list-title">
                    {nested && <ResultBack back={previous} en={en} />}
                    {hero ? (
                      <strong>
                        {shelves
                          ? cn('推荐歌单', 'Playlists for you')
                          : layout === 'videos'
                            ? cn('视频', 'Videos')
                            : route.feed === 'suggestedRadios'
                              ? source === 'XM' || source === 'ME' ? feedName(route.feed) : cn('电台', 'Stations')
                              : route.feed === 'suggestedPrograms'
                                ? cn('节目', 'Episodes')
                                : cn('推荐歌曲', 'Tracks for you')}
                      </strong>
                    ) : (
                      <b>{headingText}</b>
                    )}
                  </div>
                  {!plan && data && !detail && (
                    <small className="account-total">
                      {cn('已加载 ', 'Loaded ')}
                      {data.items.length}
                      {videoGrid
                        ? cn(' 个视频', ' videos')
                        : songs.length === data.items.length && songs.length > 0
                          ? cn(' 首', ' tracks')
                          : layout === 'people'
                            ? cn(' 人', ' people')
                            : cn(' 项', ' items')}
                    </small>
                  )}
                  <div className="account-actions">
                    {!plan && !adding && !detail && route?.feed === 'playlists' && source === 'QQ' && a.createPlaylist && (
                      <CloudPlaylist key={revision} revision={revision} en={en} disabled={busy || writing}
                        refresh={() => void run({ ...base, op: 'feed', feed: 'playlists', page: 1 })} />
                    )}
                    {!plan && !adding && !detail && source === 'QQ' && route && ['fm', 'daily', 'radar'].includes(route.feed) && (
                      <QQPreferences key={revision} revision={revision} en={en} disabled={busy || writing} />
                    )}
                    {!plan && route && variants?.length ? (
                      <MenuButton
                        cls="pill account-variant"
                        title={route.feed==='recommended'?cn('推荐类型','Mix category'):
                          route.feed === 'fm' ? cn('听歌模式', 'Radio mode') : cn('选择日期', 'Choose date')}
                        disabled={busy || writing}
                        content={[{ id: '', name: route.feed==='recommended'?cn('风格推荐','Style mix'):
                          route.feed === 'fm' ? cn('默认', 'Default') : cn('全部日期', 'All dates') },
                          ...variants].map(v => (
                          <Choice key={v.id} icon={accountFeedIcons(source)[route.feed]} active={(selectedVariant ?? '') === v.id}
                            click={() => void run({ ...base, op: 'feed', feed: route.feed, page: 1,
                              variant: v.id || undefined })}>{variantName(v,source,en)}</Choice>
                        ))}>
                        {variantName(variants.find(v => v.id === selectedVariant),source,en) ??
                          (route.feed==='recommended'?cn('风格推荐','Style mix'):
                            route.feed === 'fm' ? cn('听歌模式', 'Radio mode') : cn('选择日期', 'Choose date'))}
                      </MenuButton>
                    ) : null}
                    {!plan && !adding && !!data && (
                      <LoadedActions
                        songs={selectedSongs.length ? selectedSongs : songs}
                        selected={!!selectedSongs.length}
                        clear={() => select(undefined)}
                        run={act}
                        busy={busy}
                        en={en}
                      />
                    )}
                    {plan
                      ? <button type="button" className="pill account-cancel-preview" disabled={busy} onClick={previous}>
                          {cn('取消预览', 'Cancel preview')}
                        </button>
                      : route && (
                          <button
                            className="btn account-refresh"
                            type="button"
                            disabled={busy}
                            aria-label={cn('刷新', 'Refresh')}
                            data-tip={cn('刷新', 'Refresh')}
                            onClick={retry}
                          >
                            {busy ? <BusyIcon /> : <Icon name="refresh" size={17} />}
                          </button>
                        )}
                    {section === 1 && a.sync && !adding && (!detail || plan) && (
                      <button
                        className="pill primary account-sync"
                        type="button"
                        disabled={busy}
                        aria-label={
                          plan ? cn('重新预览', 'Refresh preview') : cn('预览收藏同步', 'Preview sync')
                        }
                        data-tip={
                          plan ? cn('重新预览', 'Refresh preview') : cn('预览收藏同步', 'Preview sync')
                        }
                        onClick={() => void run({ ...base, op: 'preview' })}
                      >
                        <RefreshCw size={16} aria-hidden />
                        <span>
                          {plan ? cn('重新预览', 'Refresh preview') : cn('预览收藏同步', 'Preview sync')}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
        {short && showStatus && !fail && (
          <div className="account-message" role="status">
            <Info size={16} aria-hidden />
            <small>{showStatus}</small>
          </div>
        )}
        {!recording && fail && (
          <AccountMessage en={en} message={message} offline={blocked}>
            <div className="account-recovery">
              {blocked &&
                sections.includes(0) &&
                button(cn('查看推荐', 'View recommendations'), () => openSection(0), true)}
              {button(blocked && restricted
                ? cn('稍后重试', 'Retry later')
                : cn('重新加载', 'Reload'), retry, !blocked, blocked && restricted)}
            </div>
          </AccountMessage>
        )}
        {busy && !plan && !data && <AccountLoading en={en} />}
        {plan && (
          <SyncPanel
            key={plan.key}
            account={a}
            en={en}
            plan={plan}
            busy={busy}
            submit={(direction, label) => {
              const tracks = direction === 'pull' ? plan.samples : plan.uploads
              const names =
                tracks.slice(0, 3).join(en ? ', ' : '、') +
                (tracks.length > 3
                  ? cn(' 等 ' + tracks.length + ' 首', ' and ' + (tracks.length - 3) + ' more')
                  : '')
              void confirm(
                { ...base, op: 'sync', direction, preview: plan.key },
                label,
                nickname +
                  ' · ' +
                  names +
                  cn('。只新增，不会删除已有歌曲。', ' · Additions only. No deletions.')
              )
            }}
          />
        )}
        {!plan && !recording && route && data && (
          <>
            {route.feed === 'playlists' && adding && (
              <div className="account-tools">
                <span className="account-name">
                  {cn('选择自建歌单 · ', 'Choose your playlist · ')}
                  {adding.title}
                </span>
                {button(cn('取消', 'Cancel'), previous)}
                {!data.items.some((item) => item.editable) && (
                  <small>{cn('本页没有可编辑的自建歌单', 'No editable playlists on this page')}</small>
                )}
              </div>
            )}
            {!!data.missing && (
              <small>
                {cn('暂缺详情 ', 'Details unavailable · ')}
                {data.missing}
              </small>
            )}
            {!data.items.length && !data.missing && !data.more && !data.stopped && (
              <AccountMessage
                en={en}
                empty={route.feed === 'playlists' || source === 'XM' ? 'playlist' : section === 3 ? 'info' : 'song'}
                message={emptyFeedMessage(a, route.feed, en)}
              >
                {button(cn('重新加载', 'Reload'), retry)}
              </AccountMessage>
            )}
            <div
              key={route.feed + route.list}
              className={
                'account-items' +
                (videoGrid ? ' video-grid' : directory ? ' tiles' : songs.length ? ' song-results' : '')
              }
              data-mixed={(directory && !!songs.length) || undefined}
              data-feed={route.feed}
              data-layout={layout}
              onKeyDown={(e) => {
                if (!directory && !videoGrid) return
                if (
                  e.defaultPrevented ||
                  e.ctrlKey ||
                  e.metaKey ||
                  e.altKey ||
                  e.shiftKey ||
                  e.nativeEvent.isComposing
                )
                  return
                const target = e.target
                if (
                  !(target instanceof HTMLButtonElement) ||
                  !target.matches('.tile > button:first-child, .video-poster, .account-video-title, .account-video-author')
                )
                  return
                if (!['Home', 'End', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key))
                  return
                const buttons = Array.from(
                  e.currentTarget.querySelectorAll<HTMLButtonElement>(
                    ':scope > .tile > button:first-child:enabled, :scope > .video-card > .video-poster:enabled'
                  )
                )
                const caption = target.closest('.account-video-caption')
                const poster = caption?.parentElement?.querySelector<HTMLButtonElement>('.video-poster')
                const position = buttons.indexOf(poster ?? target)
                if (position < 0) return
                e.preventDefault()
                e.stopPropagation()
                const columns = getComputedStyle(e.currentTarget).gridTemplateColumns.split(' ').length
                const next =
                  e.key === 'Home'
                    ? 0
                    : e.key === 'End'
                      ? buttons.length - 1
                      : position +
                        (e.key === 'ArrowDown'
                          ? columns
                          : e.key === 'ArrowUp'
                            ? -columns
                            : e.key === 'ArrowRight'
                              ? 1
                              : -1)
                const destination = buttons[Math.max(0, Math.min(buttons.length - 1, next))]
                const part = target.matches('.account-video-title') ? '.account-video-title' : '.account-video-author'
                const button = caption
                  ? destination.parentElement?.querySelector<HTMLButtonElement>(part + ':enabled') ?? destination
                  : destination
                button.focus({ preventScroll: true })
                button.scrollIntoView({ block: 'nearest' })
              }}
            >
              {!!songs.length && !videoGrid && (
                <TrackHeading
                  en={en}
                  extra
                  showPlays={metrics}
                  metric={listeningTime ? cn('收听时间', 'Played') : cn('次数', 'Plays')}
                />
              )}
              {rows.map((item, index) => {
                const song = item.kind === 'song',
                  list = item.kind === 'playlist'
                const video = videoGrid && song && item.video
                const rowTitle = song ? mediaTitle(item.title, en, item.video) : item.title
                const tile = (directory || videoGrid) && !song
                const track = song && !item.video && item.track !== false
                const countFeed =
                  route.feed === 'counts' ? accountCountFeed(item.title, a.feeds) : undefined
                const selected = picked.has(item.key)
                const inspectName = item.video
                  ? cn('视频详情', 'Video details')
                  : cn('歌曲详情', 'Track details')
                const detailName = cn('查看详情', 'Open details')
                const previousItem = rows[index - 1]
                const day = (time?: number) =>
                  time ? new Date(time).toLocaleDateString(en ? 'en' : 'zh-CN') : undefined
                const group =
                  item.group && item.group !== previousItem?.group
                    ? item.group
                    : item.playedAt && day(item.playedAt) !== day(previousItem?.playedAt)
                      ? day(item.playedAt)
                      : undefined
                const open = () => {
                  if (busy) return
                  if (adding) {
                    if (list && item.editable && !recheck)
                      void confirm(
                        { ...base, op: 'member', list: item.key, key: adding.key, value: true },
                        cn('添加到云端歌单', 'Add to online playlist'),
                        [a.name, adding.title, item.title].join(' · ')
                      )
                    return
                  }
                  // A video can also expose its uploader. Only its byline opens that profile.
                  if (song && item.video) return playFrom(item)
                  if (tile && !item.entity)
                    covers.capture(
                      view.current?.querySelector<HTMLElement>(
                        '[data-entity-key="' + CSS.escape(item.key) + '"]'
                      )
                    )
                  if (item.entity) link(item, 'entity')
                  else if (countFeed) {
                    save(item.key)
                    void run({ ...base, op: 'feed', feed: countFeed, page: 1 }, true)
                  } else if (song) playFrom(item)
                  else if (list) {
                    save(item.key)
                    setDetail(item)
                    editList(item.editable ? item : undefined)
                    load('playlist', 1, item.key)
                  } else if (tile) see(item)
                }
                const more = cn('更多操作', 'More actions')
                const read = list ? cn('查看歌曲', 'Tracks') : song ? play : detailName
                const unlike = route.feed === 'likes' ? true : cloud.get(item.identity ?? item.key)
                const likeLabel =
                  source === 'QQ'
                    ? unlike
                      ? cn('去官网取消喜欢', 'Unlike on QQ Music')
                      : cn('去官网喜欢', 'Like on QQ Music')
                    : unlike
                      ? cn('取消云端喜欢', 'Unlike')
                      : cn('云端喜欢', 'Like')
                const like = () => void cloudAction(item)
                const canLike = track && a.likes && a.sync && !restricted && !recheck
                const subscription = item.subscription
                  ? cn('取消云端收藏', 'Unsubscribe')
                  : cn('收藏到云端', 'Subscribe')
                const subscribe = () =>
                  void confirm(
                    { ...base, op: 'subscribe', key: item.key, value: !item.subscription },
                    subscription,
                    a.name + ' · ' + item.title
                  )
                const canSubscribe = item.subscription !== undefined && !recheck
                const profile = !song && item.entity === 'userId'
                const resourceFavorite = item.resourceKey ? isResourceFavorite(item.resourceKey) : item.profileFavorite
                const canFavoriteResource = (!!item.resourceKey || profile) && !adding
                // Keep account profile IDs private until an explicit action. The row key
                // is only used to check capabilities and never sent as a catalogue ID.
                const resource = item.resource ?? (profile ? { kind: 'user' as const, id: item.key } : undefined)
                const resourceEntity: Entity | undefined = resource
                  ? { ...resource, source, name: item.title, by: item.subtitle || '', image: item.cover }
                  : undefined
                const withProfile = (action: (key: string) => void) =>
                  void run({ ...base, op: 'link', target: 'entity', key: item.key }, false, action)
                const sendDirectory: Send = (cmd) => {
                  if (profile && (cmd.type === 'playDirectory' || cmd.type === 'downloadDirectory'))
                    withProfile((key) => send({ ...cmd, key }))
                  else send(cmd)
                }
                const playAll = adding ? undefined
                  : list ? () => playDirectory(item)
                  : resourceEntity && directoryKind(resourceEntity)
                    ? () => sendDirectory({ type: 'playDirectory', key: entityKey(resourceEntity) })
                    : undefined
                const actionable =
                  !adding &&
                  (tile || list || song || canSubscribe || canFavoriteResource || !!item.entity || !!countFeed)
                const events = menu.bind(item.key)
                const moreButton = actionable && (
                  <button
                    type="button"
                    className={
                      tile || video ? 'btn resource-more' : song ? 'search-row-more resource-more' : 'btn'
                    }
                    aria-label={more}
                    data-tip={more}
                    disabled={busy}
                    {...menu.trigger(item.key)}
                  >
                    <Icon name={tile || video ? 'entityActions' : 'more'} size={17} />
                  </button>
                )
                const actions =
                  !busy &&
                  actionable &&
                  menu.render(item.key, more, () =>
                    song && selected && selectedSongs.length > 1 ? (
                      <TrackBatchItems
                        songs={selectedSongs}
                        selected
                        run={act}
                        en={en}
                        clear={() => select(undefined)}
                      />
                    ) : (
                      <>
                        {song ? (
                          <>
                            <Choice icon="play" click={open}>
                              {read}
                            </Choice>
                            <Choice icon="playNext" click={() => act('insert', [item])}>
                              {cn('下一首播放', 'Play next')}
                            </Choice>
                            <Choice icon="append" click={() => act('append', [item])}>
                              {cn('加入播放队列', 'Add to queue')}
                            </Choice>
                            {canLike && (
                              <Choice icon={unlike ? CloudCheck : Cloud} click={like}>
                                {likeLabel}
                              </Choice>
                            )}
                            {track && a.editPlaylists && !recheck && (
                              <Choice
                                icon="addToPlaylist"
                                click={() => {
                                  save(item.key)
                                  choose(item)
                                  void run({ ...base, op: 'feed', feed: 'playlists', page: 1 }, true)
                                }}
                              >
                                {cn('添加到歌单', 'Add to playlist')}
                              </Choice>
                            )}
                            <hr />
                            <Choice icon={item.video ? 'videoInfo' : 'songInfo'} click={() => see(item)}>
                              {inspectName}
                            </Choice>
                            {item.comments && (
                              <Choice icon="comment" click={() => link(item, 'comments')}>
                                {item.video
                                  ? cn('视频评论', 'Video comments')
                                  : cn('歌曲评论', 'Track comments')}
                              </Choice>
                            )}
                            {item.download && (
                              <Choice
                                icon={item.video ? 'downloadVideo' : 'download'}
                                click={() => act('download', [item])}
                              >
                                {item.video
                                  ? cn('下载视频', 'Download video')
                                  : cn('下载歌曲', 'Download track')}
                              </Choice>
                            )}
                            {item.albumLink && (
                              <Choice icon={Disc3} click={() => link(item, 'album')}>
                                {cn('查看专辑', 'View album')}
                              </Choice>
                            )}
                            {item.artistLink && (
                              <Choice icon={MicVocal} click={() => link(item, 'artist')}>
                                {cn('查看歌手', 'View artist')}
                              </Choice>
                            )}
                          </>
                        ) : (
                          (tile || list || item.entity || countFeed) && (
                            <>
                              {playAll && (
                                <Choice icon="play" click={playAll}>
                                  {cn('播放全部歌曲', 'Play all songs')}
                                </Choice>
                              )}
                              {resourceEntity && <ResourceMenu item={resourceEntity} en={en} />}
                              {resourceEntity && <DownloadAll item={resourceEntity} en={en} send={sendDirectory} />}
                              <Choice icon="open" click={open}>
                                {read}
                              </Choice>
                            </>
                          )
                        )}
                        {canSubscribe && (
                          <Choice icon={item.subscription ? BookmarkMinus : BookmarkPlus} click={subscribe}>
                            {subscription}
                          </Choice>
                        )}
                        {canFavoriteResource && (
                          <>
                            {resourceEntity && <hr />}
                            <Choice
                              icon={resourceFavorite ? 'selectionUnlike' : 'favorite'}
                              click={() => profile ? withProfile(toggleResourceFavorite) : toggleResourceFavorite(item.resourceKey!)}
                            >
                              {resourceFavorite ? cn('取消收藏', 'Remove favorite') : cn('收藏资源', 'Favorite')}
                            </Choice>
                          </>
                        )}
                        {track && !recheck && editable && route.list === editable.key && (
                          <>
                            <hr />
                            <Choice
                              icon="listRemove"
                              danger
                              click={() =>
                                void confirm(
                                  {
                                    ...base,
                                    op: 'member',
                                    list: editable.key,
                                    key: item.key,
                                    value: false
                                  },
                                  cn('从云端歌单移出', 'Remove from online playlist'),
                                  [a.name, item.title, editable.title].join(' · ')
                                )
                              }
                            >
                              {cn('移出歌单', 'Remove from playlist')}
                            </Choice>
                          </>
                        )}
                        {item.feedback && !recheck && (
                          <>
                            <hr />
                            <Choice
                              icon={ThumbsDown}
                              click={() =>
                                void confirm(
                                  { ...base, op: 'dislike', key: item.key },
                                  cn('减少此类推荐', 'Recommend less like this'),
                                  [a.name, feeds[item.feedback!][Number(en)], item.title].join(' · ')
                                )
                              }
                            >
                              {cn('不感兴趣', 'Not interested')}
                            </Choice>
                          </>
                        )}
                      </>
                    )
                  )
                if (tile)
                  return (
                    <div
                      key={item.key}
                      className="account-item tile"
                      data-kind={item.kind}
                      data-item={item.key}
                      {...(actionable && !busy ? events : {})}
                    >
                      <AccountTile
                        portrait={layout === 'people' || item.entity === 'artistId'}
                        item={item}
                        en={en}
                        source={sourceName(source)}
                        choosing={!!adding}
                        busy={busy || (!!adding && (recheck || !list || !item.editable))}
                        showPlays={showPlays}
                        open={open}
                        play={playAll}
                      />
                      {moreButton}
                      {canSubscribe && !adding && (
                        <button
                          type="button"
                          className="btn account-subscribe"
                          aria-label={subscription}
                          data-tip={subscription}
                          aria-pressed={item.subscription}
                          disabled={busy}
                          onClick={subscribe}
                        >
                          {item.subscription ? (
                            <BookmarkMinus size={16} aria-hidden />
                          ) : (
                            <BookmarkPlus size={16} aria-hidden />
                          )}
                        </button>
                      )}
                      {actions}
                    </div>
                  )
                return (
                  <div
                    key={item.key}
                    className={
                      song
                        ? 'account-item resource-song ' +
                          (video ? 'video-card' : 'track item track-line') +
                          (selected ? ' selected' : '')
                        : 'account-item account-entry'
                    }
                    data-plays={(song && metrics) || undefined}
                    data-extra={song || undefined}
                    data-kind={item.kind}
                    data-group={video ? undefined : group}
                    data-item={item.key}
                    data-picked={selected || undefined}
                    onMouseDown={(e) => {
                      // Chromium selects a word on the second press, which would look like a drag
                      // to selectedTextIn at dblclick. Keep first-press text dragging and links intact.
                      if (song && (e.shiftKey || e.detail === 2) && e.button === 0 &&
                        isRowContent(e) && !selectedTextIn(e)) e.preventDefault()
                    }}
                    tabIndex={actionable ? 0 : undefined}
                    role={actionable ? 'group' : undefined}
                    aria-label={actionable ? rowTitle : undefined}
                    onContextMenu={
                      actionable && !busy
                        ? (e) => {
                            events.onContextMenu(e)
                            if (!picked.has(item.key)) select(item.key)
                          }
                        : undefined
                    }
                    onClick={(e) => {
                      const modifiedPoster =
                        video &&
                        (e.ctrlKey || e.metaKey || e.shiftKey) &&
                        (e.target as Element).closest('.video-poster')
                      if (actionable && (modifiedPoster || isRowContent(e)) && !selectedTextIn(e)) {
                        if (song) chooseSong(index, e.shiftKey, e.ctrlKey || e.metaKey)
                        else select(item.key)
                        e.currentTarget.focus({ preventScroll: true })
                        if (!video && (list || item.entity || countFeed)) open()
                      }
                    }}
                    onClickCapture={(e) => captureRowClick(e, item.key)}
                    onDoubleClick={(e) => {
                      if (song && !video && isRowDoubleClick(e, item.key) && !selectedTextIn(e)) open()
                    }}
                    onKeyDown={(e) => {
                      if (busy || !actionable || e.nativeEvent.isComposing || e.repeat) return
                      events.onKeyDown(e)
                      if (e.currentTarget !== e.target || e.defaultPrevented) return
                      if (song && listPrimary(e.nativeEvent) && e.key.toLowerCase() === 'a') {
                        e.preventDefault()
                        e.stopPropagation()
                        pick(new Set(songs.map((s) => s.key)))
                        return
                      }
                      const to =
                        song && !e.ctrlKey && !e.metaKey && !e.altKey
                          ? rowDestination(e.key, index, directory ? songs.length : rows.length)
                          : undefined
                      if (to !== undefined && rows[to]?.kind === 'song') {
                        e.preventDefault()
                        e.stopPropagation()
                        chooseSong(to, e.shiftKey, false)
                        const node = view.current?.querySelectorAll<HTMLElement>('.account-item')[to]
                        node?.focus({ preventScroll: true })
                        node?.scrollIntoView({ block: 'nearest' })
                        return
                      }
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        e.stopPropagation()
                        if (song && e.key === ' ') chooseSong(index, e.shiftKey, !e.shiftKey)
                        else if (song && selectedSongs.length > 1 && picked.has(item.key))
                          act('play', selectedSongs)
                        else {
                          select(item.key)
                          if (e.key === 'Enter') open()
                        }
                      }
                    }}
                  >
                    {video ? (
                      <>
                        <VideoPoster
                          title={rowTitle}
                          en={en}
                          disabled={busy}
                          cover={item.cover}
                          seconds={item.duration}
                          plays={showPlays ? item.plays : undefined}
                          open={open}
                        />
                        <AccountVideoCaption
                          item={item}
                          title={rowTitle}
                          fallback={sourceName(source)}
                          en={en}
                          busy={busy}
                          inspect={() => see(item)}
                          link={(target, artistIndex) => link(item, target, artistIndex)}
                        />
                        <div className="video-actions">
                          {moreButton}
                        </div>
                      </>
                    ) : song ? (
                      <PersonalTrack
                        item={item}
                        showPlays={showPlays && !listeningTime}
                        index={index}
                        source={source}
                        selected={selected}
                        en={en}
                        busy={busy}
                        play={open}
                        inspect={() => see(item)}
                        link={(target, artistIndex) => link(item, target, artistIndex)}
                      >
                        {canLike && !adding && (
                          <button
                            className="account-like"
                            type="button"
                            aria-label={likeLabel}
                            data-tip={likeLabel}
                            aria-pressed={unlike}
                            disabled={busy}
                            onClick={like}
                          >
                            {checking === item.key ? (
                              <BusyIcon />
                            ) : unlike ? (
                              <CloudCheck size={16} aria-hidden />
                            ) : (
                              <Cloud size={16} aria-hidden />
                            )}
                          </button>
                        )}

                        {moreButton}
                      </PersonalTrack>
                    ) : (
                      <>
                        {route.feed !== 'counts' && <MediaMark item={item} feed={route.feed} />}
                        <div className="account-name">
                          <b data-tip={route.feed === 'counts' ? undefined : item.title}>
                            {route.feed === 'counts'
                              ? (countLabels.get(item.title)?.[Number(en)] ?? item.title)
                              : ['KG', 'QQ'].includes(a.source) &&
                                  route.feed === 'membership' &&
                                  item.title === '普通用户'
                                ? cn('普通用户', 'Free account')
                                : item.title}
                          </b>

                          {item.subtitle && <small data-tip={item.subtitle}>{item.subtitle}</small>}
                        </div>
                        {list && !adding && button(read, open)}
                        {(item.entity || countFeed) && !adding && (
                          <DetailArrow label={detailName} click={open} busy={busy} />
                        )}
                        {canSubscribe &&
                          !adding &&
                          !item.entity &&
                          !list &&
                          button(subscription, subscribe)}
                        {moreButton}
                      </>
                    )}
                    {actions}
                  </div>
                )
              })}
            </div>
            {data.stopped && (
              <div className="account-footer" role="status">
                {button(cn('重新加载', 'Reload'), retry)}
                {cn('没有取得新条目，请刷新后再试。', 'No new items. Refresh to retry.')}
              </div>
            )}
            {data.more && !recheck && (
              <div className="account-footer" ref={sentinel} aria-busy={pending === 'append'}>
                <button
                  type="button"
                  className="pill"
                  disabled={!!pending}
                  onClick={() => load(route.feed, route.page + 1, route.list)}
                >
                  {pending === 'append' ? (
                    <>
                      <BusyIcon />
                      {cn('加载中', 'Loading')}
                    </>
                  ) : paused ? (
                    cn('重试加载', 'Retry loading')
                  ) : (
                    cn('加载更多', 'Load more')
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </ListViewport>
    </>
  )
  return (
    <>
      <ListViewport en={en} className={short ? 'scroll account-viewport' : 'account-stack'} ref={short ? bindView : undefined}>
        {page}
      </ListViewport>
      <Layer portal>
        {discussion && (
          <Comments
            track={discussion}
            pageSize={pageSize}
            en={en}
            close={() => discuss(undefined)}
            onAuthor={(author, coverOrigin) => {
              discuss(undefined)
              goTo(
                {
                  kind: 'userId',
                  term: author.id,
                  name: author.name,
                  author,
                  source: author.source,
                  coverOrigin
                },
                picked.values().next().value
              )
            }}
          />
        )}
      </Layer>
    </>
  )
}
