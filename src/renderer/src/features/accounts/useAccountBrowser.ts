import { useMemberCooldown } from './useMemberCooldown'
import { useEffect, useRef, useState } from 'react'
import { entityKey, type Track } from '../../../../shared/model'
import { accountItemLimit } from '../../../../shared/sourceAccounts'
import type {
  AccountRequest,
  PersonalLink,
  PersonalAction,
  PersonalFeed,
  SourceAccount,
  PersonalItem,
  SyncPreview
} from '../../../../shared/sourceAccounts'
import { useAccountCloud } from './useAccountCloud'
import { appendPage, replaceKeys, type Loaded } from './pages'
import { accountError } from './session'
import { useAccountRequests } from './useAccountRequests'
import { useAccountPaging, type Page } from './useAccountPaging'
import { sectionOf, type Section } from './sections'
import { useAccountSelection } from './useAccountSelection'
import { useAccountScroll, type AccountScroll } from './useAccountScroll'
import type { AccountLocation } from './useAccountFocus'
import { useAccountNavigation, useAccountKeys } from './useAccountNavigation'

type Snapshot = {
  route: Page
  data: Loaded
  top: number
  focus?: string
  parent?: Snapshot
  detail?: PersonalItem
  selected?: Set<string>
}
export type AccountBrowserOptions = AccountLocation & {
  account: SourceAccount
  en: boolean
  initial: { section: Section; feed?: PersonalFeed; fallback?: boolean; preview?: boolean; scroll?: AccountScroll }
  changeSection: (section: Section, feed?: PersonalFeed) => void
  back: () => void
  notice: (message: string, failed: boolean) => void
}

// 外层按音源、登录版本和本次访问挂载。前台操作拥有访问版本，分页另有任务身份。
export function useAccountBrowser(options: AccountBrowserOptions) {
  const { account: a, en, initial, changeSection, back, notice, covers, covered } = options
  const cn = (a: string, b: string) => (en ? b : a)
  const { requests, pending, writing, begin, reset } = useAccountRequests(a)
  const [message, show] = useState('')
  const busy = pending === 'foreground'
  const [data, set] = useState<Loaded>(),
    [route, move] = useState<Page>(),
    [plan, preview] = useState<SyncPreview>()
  const variants = data ? data.variants : route?.variants
  const selectedVariant = data ? data.selectedVariant : route?.variant
  const sessionTrigger = useRef<HTMLButtonElement>(null)
  const section = initial.section
  const [parent, remember] = useState<Snapshot>()
  const selection = useAccountSelection(data?.items)
  const { songs, picked, select } = selection
  const [paused, pause] = useState(false)
  const { restricted, restrict, clearRestriction } = useMemberCooldown()
  const [blocked, block] = useState(false)
  const [fallbackNotice, explain] = useState(!!initial.fallback)
  const [detail, setDetail] = useState<PersonalItem>()
  const [recording, inspect] = useState<PersonalItem>()
  const [discussion, discuss] = useState<Track>()
  const recordOrigin = useRef<{ top: number; focus: string } | undefined>(undefined)
  const [recheck, requireCheck] = useState(false)
  const previewTop = useRef(0)
  const choices = (id: Section) => a.feeds.filter((f) => f !== 'playlist' && sectionOf(f) === id)
  const visible = choices(section)
  const {
    short, view, bindView, heading, returnTo, categoryAnchor, goTo: visit, anchor, toolbarFocus, saveFocus
  } = useAccountNavigation({
    ...options, section, route, data, busy, message, plan, detail, recording, revision: a.revision
  })
  function goTo(...args: Parameters<typeof visit>) {
    visit(...args)
  }
  const [adding, choose] = useState<{ key: string; title: string }>()
  const [sessionOpen, showSession] = useAccountScroll(
    initial.scroll, section, route?.feed ?? initial.feed ?? visible[0], view,
    !!data || !visible.length, !!(initial.preview || plan || detail || recording || parent || adding)
  )
  const [editable, editList] = useState<{ key: string; title: string }>()
  const pendingDirectoryPlay = useRef<string | undefined>(undefined)
  const { source, revision } = a,
    base = { source, revision }
  const nickname = a.name || cn('已登录', 'Signed in')
  const { confirm, cloudAction, cloud, markCloud, checking, checkRow, applyCloudChange } = useAccountCloud({
    account: a, requests, begin, returnTo, nickname, route, plan, en, cn, restrict, show, run, data, set
  })
  function save(focus: string) {
    if (data && route)
      remember({ route, data, top: view.current?.scrollTop ?? 0, focus, parent, detail, selected: picked })
  }
  function restore(saved: Snapshot) {
    pendingDirectoryPlay.current = undefined
    reset()
    checkRow(undefined)
    pause(false)
    show('')
    requireCheck(false)
    selection.restore(saved.selected, saved.focus)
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
  useEffect(() => {
    if (!plan?.expires || pending) return
    const id = setTimeout(
      () => {
        if (!requests.running) {
          preview(undefined)
          anchor.current = { top: previewTop.current }
          show(cn('预览已过期，请重新预览', 'Preview expired. Preview again.'))
        }
      },
      Math.max(0, plan.expires - Date.now())
    )
    return () => clearTimeout(id)
  }, [plan, en, pending])
  async function run(q: AccountRequest, child = false, profileAction?: (key: string) => void) {
    const append = q.op === 'feed' && q.page > 1
    const task = begin(append ? 'append' : q.op === 'feed' ? 'replace' : 'command')
    if (!task) return
    if (q.op === 'preview' && !plan) previewTop.current = view.current?.scrollTop ?? 0
    saveFocus(q, append)
    block(false)
    if (!append || paused) show('')
    if (q.op === 'feed' && !append) {
      if (q.feed !== 'playlist' || q.list !== pendingDirectoryPlay.current)
        pendingDirectoryPlay.current = undefined
      if (route) showSession(false)
      inspect(undefined)
      pause(false)
      requireCheck(false)
      select(undefined)
      set(undefined)
      markCloud(new Map())
      checkRow(undefined)
      // 替换列表或切换失败时保留选择器。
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
      const result = await task.send(q)
      if (!task.owns() && q.op !== 'logout' && result.error !== 'expired') return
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
          restrict(result.memberRestriction?.retryAt)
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
            const fresh = await task.send({
              ...base, op: 'feed', feed: previous.feed, list: previous.list, page: item.page,
              ...(item.page === 1 && previous.variant && { variant: previous.variant })
            })
            if (!task.current()) return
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
          set(
            (old) =>
              old && {
                ...old,
                items: old.items.map((row) => (row.key === q.key ? { ...row, resourceKey } : row))
              }
          )
          profileAction(resourceKey)
          return
        }
        if (result.destination) goTo({ ...result.destination, source }, q.key)
        if (result.discussion) discuss(result.discussion)
      }
      if (q.op === 'tracks' && result.feedback) show(result.feedback)
      if (q.op === 'play' || append) requests.continuation = result.continuation
      if (q.op === 'check') show(cn('已验证本人身份', 'Identity verified'))
      if (q.op === 'feed') {
        if (!result.page) {
          pause(true)
          show(accountError('network', en))
          return
        }
        if (q.feed === 'likes' || (q.feed === 'playlist' && result.page.items.length)) clearRestriction()
        move({ feed: q.feed, list: q.list, page: q.page, variant: append ? route?.variant : q.variant })
        pause(false)
        const next = appendPage(append ? data : undefined, result.page, q.page, q.feed)
        if (!next.more) requests.continuation = undefined
        if (q.continuation && next.more && !result.continuation && next.items.length >= accountItemLimit)
          show(cn('已达到账号列表的自动续载上限。', 'Reached the account queue loading limit.'))
        set(next)
      }
      if (q.op === 'preview') {
        clearRestriction()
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
          const updated = await task.send({ ...base, op: 'feed', feed: 'likes', page: 1 })
          if (!task.current()) return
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
      }
      applyCloudChange(q, result.page?.items[0])
    } catch {
      if (task.current()) {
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
      task.finish()
    }
  }
  const load = (feed: PersonalFeed, page = 1, list?: string) =>
    void run({
      ...base,
      op: 'feed',
      feed,
      page,
      list,
      continuation: page > 1 ? requests.continuation : undefined,
      variant: page === 1 && route?.feed === feed ? route.variant : undefined
    })
  const seeking =
    pendingDirectoryPlay.current &&
    route?.feed === 'playlist' &&
    route.list === pendingDirectoryPlay.current &&
    !data?.items.some((item) => item.kind === 'song' && !item.unavailable)
  const sentinel = useAccountPaging({
    requests, route, data, load, view, short, seeking: !!seeking,
    blocked: !!(pending || plan || paused || recheck),
    obscured: !!(recording || covered || discussion)
  })
  function act(action: PersonalAction, items: PersonalItem[]) {
    if (!items.length || items.length > 500 || busy) return
    void run({ ...base, op: 'tracks', action, keys: items.map((x) => x.key) })
  }
  function link(item: PersonalItem, target: PersonalLink, artistIndex?: number) {
    if (!busy) void run({ ...base, op: 'link', target, key: item.key, artistIndex })
  }
  function inspectItem(item: PersonalItem) {
    if (busy) return
    const current = requests.inspect()
    if (a.source === 'BI' && item.video && item.videoId) {
      show('')
      void window.light
        .openBiliDetails(item.videoId, item.title.slice(0, 240))
        .catch(() => false)
        .then((opened) => {
          if (!opened && current()) inspect(item)
        })
      return
    }
    recordOrigin.current = { top: view.current?.scrollTop ?? 0, focus: item.key }
    if (item.kind === 'song' && !picked.has(item.key)) select(item.key)
    inspect(item)
    show('')
    view.current?.scrollTo(0, 0)
  }
  function openSection(id: Section, feed = choices(id)[0]) {
    if (feed) return load(feed)
    showSession(id === 3)
    inspect(undefined)
    select(undefined)
    reset()
    checkRow(undefined)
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
      // 重载会清除上次操作，无论结果都恢复同步按钮。
      toolbarFocus.current = 'sync'
      return
    }
    if (parent) {
      if (!writing) restore(parent)
      return
    }
    back()
  }
  useAccountKeys(heading, () => {
    if (initial.preview && a.sync) {
      move({ feed: 'likes', page: 1 })
      void run({ ...base, op: 'preview' })
    } else openSection(initial.section, initial.feed)
  }, previous)
  function playFrom(item: PersonalItem) {
    const keys = songs.filter((song) => !!song.video === !!item.video).map((song) => song.key)
    if (!keys.includes(item.key) || keys.length > accountItemLimit) {
      show(
        cn(
          '列表过长或已变化，请刷新或选择部分歌曲播放。',
          'List too long or changed. Refresh or play a selection.'
        )
      )
      return
    }
    void run({ ...base, op: 'play', key: item.key, keys })
  }
  function playDirectory(item: PersonalItem) {
    if (busy || item.kind !== 'playlist') return
    pendingDirectoryPlay.current = item.key
    openAccountList(item)
  }
  useEffect(() => {
    const key = pendingDirectoryPlay.current
    if (!key || busy || !detail || detail.key !== key || route?.feed !== 'playlist' || route.list !== key)
      return
    if (!data || paused) {
      pendingDirectoryPlay.current = undefined
      return
    }
    const first = songs.find((item) => !item.unavailable)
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
  function openAccountList(item: PersonalItem) {
    if (busy || item.kind !== 'playlist') return
    save(item.key)
    setDetail(item)
    editList(item.editable ? item : undefined)
    load('playlist', 1, item.key)
  }
  function openChild(item: PersonalItem, feed: PersonalFeed, add = false) {
    save(item.key)
    if (add) choose(item)
    void run({ ...base, op: 'feed', feed, page: 1 }, true)
  }
  return {
    base,
    cn,
    nickname,
    navigation: { section, visible, parent, detail, recording, previous, openSection },
    header: { sessionOpen, showSession, sessionTrigger, fallbackNotice, explain },
    feed: { route, data, plan, variants, selectedVariant, adding },
    status: { pending, message, busy, writing, paused, blocked, restricted, recheck },
    viewport: { short, bindView, heading, categoryAnchor, sentinel },
    commands: { confirm, run, load, goTo, act, link, playFrom },
    overlays: { discussion, discuss },
    selection,
    rows: {
      view,
      editable,
      checking,
      cloud,
      inspectItem,
      cloudAction,
      openChild,
      openAccountList,
      playDirectory
    }
  }
}

export type AccountBrowser = ReturnType<typeof useAccountBrowser>
