import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { entityKey, type Track } from '../../../../shared/model'
import { sourceName } from '../../../../shared/catalogue'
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
import { askUser } from '../../ui/DecisionDialog'
import { appendPage, replaceKeys, type Loaded } from './pages'
import { accountError, requestAccount, currentSession } from './session'
import { sectionOf, type Section } from './sections'
import { useAccountSelection } from './useAccountSelection'
import { useAccountScroll, type AccountScroll } from './useAccountScroll'
import { useAccountFocus, type AccountLocation } from './useAccountFocus'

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
export type AccountBrowserOptions = AccountLocation & {
  account: SourceAccount
  en: boolean
  initial: { section: Section; feed?: PersonalFeed; fallback?: boolean; preview?: boolean; scroll?: AccountScroll }
  changeSection: (section: Section, feed?: PersonalFeed) => void
  back: () => void
  notice: (message: string, failed: boolean) => void
}

// 外层按音源、登录版本和本次访问挂载。分页与主动操作共用请求序号，离开时撤销迟到结果。
export function useAccountBrowser(options: AccountBrowserOptions) {
  const { account: a, en, initial, changeSection, back, notice, covers, covered } = options
  const cn = (a: string, b: string) => (en ? b : a)
  const [pending, wait] = useState<Pending>(false),
    [message, show] = useState('')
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
  const [cloud, markCloud] = useState(new Map<string, boolean>())
  const [checking, checkRow] = useState<string>()
  const [writing, lock] = useState(false)
  const [paused, pause] = useState(false)
  const [retryAt, restrict] = useState(0)
  const restricted = retryAt > 0
  useEffect(() => {
    if (!retryAt) return
    // 多处触发同一冷却时保留原截止时间。
    const timer = setTimeout(() => restrict(0), Math.max(0, retryAt - Date.now()))
    return () => clearTimeout(timer)
  }, [retryAt])
  const [blocked, block] = useState(false)
  const [fallbackNotice, explain] = useState(!!initial.fallback)
  const [detail, setDetail] = useState<PersonalItem>()
  const [recording, inspect] = useState<PersonalItem>()
  const [discussion, discuss] = useState<Track>()
  const recordOrigin = useRef<{ top: number; focus: string } | undefined>(undefined)
  const [recheck, requireCheck] = useState(false)
  const anchor = useRef<{ top: number; focus?: string }>(undefined)
  const previewTop = useRef(0)
  const sentinel = useRef<HTMLDivElement>(null)
  const running = useRef<Pending>(false)
  const continuation = useRef<string>(undefined)
  const choices = (id: Section) => a.feeds.filter((f) => f !== 'playlist' && sectionOf(f) === id)
  const visible = choices(section)
  const {
    short,
    view,
    bindView,
    heading,
    returnTo,
    backButton,
    categoryAnchor,
    goTo: visit
  } = useAccountFocus(options, section, route)
  function goTo(...args: Parameters<typeof visit>) {
    visit(...args)
  }
  const [adding, choose] = useState<{ key: string; title: string }>()
  const [sessionOpen, showSession] = useAccountScroll(
    initial.scroll, section, route?.feed ?? initial.feed ?? visible[0], view,
    !!data || !visible.length, !!(initial.preview || plan || detail || recording || parent || adding)
  )
  const [editable, editList] = useState<{ key: string; title: string }>()
  const request = useRef(0)
  // 加载状态会替换工具栏，按动作查找新按钮。
  const toolbarFocus = useRef<'variant' | 'sync' | 'cancel-preview' | 'refresh' | 'retry' | undefined>(
    undefined
  )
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
      const target =
        row?.querySelector<HTMLButtonElement>('.account-video-title:enabled') ??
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
    // 翻页不淡化已有行、不替换菜单、不抢焦点。主动命令优先并使未完成的续页失效。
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
      else if (q.op === 'feed' && focused?.matches('.account-recovery button'))
        toolbarFocus.current = 'retry'
      else if (q.op === 'feed' && focused?.matches('.account-refresh')) toolbarFocus.current = 'refresh'
    }
    if (
      !append &&
      focused instanceof HTMLElement &&
      (focused.matches('.account-item.video-card button') ||
        heading.current?.parentElement?.contains(focused))
    )
      returnTo.current = focused
    wait(running.current)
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
            if (request.current !== id || !currentSession(a)) return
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
      if (q.op === 'play' || append) continuation.current = result.continuation
      if (q.op === 'check') show(cn('已验证本人身份', 'Identity verified'))
      if (q.op === 'feed') {
        if (!result.page) {
          pause(true)
          show(accountError('network', en))
          return
        }
        if (q.feed === 'likes' || (q.feed === 'playlist' && result.page.items.length)) restrict(0)
        move({ feed: q.feed, list: q.list, page: q.page, variant: q.variant })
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
            () => request.current === id && currentSession(a)
          )
          if (request.current !== id || !currentSession(a)) return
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
        const replacement = result.page?.items[0]
        set((old) => {
          if (!old || !old.items.some((item) => item.key === q.key)) return old
          const insert = replacement && !old.items.some((item) => item.identity === replacement.identity)
          return {
            ...old,
            items: old.items.flatMap((item) =>
              item.key !== q.key ? [item] : insert ? [{ ...replacement, page: item.page }] : []
            )
          }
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
    void run({
      ...base,
      op: 'feed',
      feed,
      page,
      list,
      continuation: page > 1 ? continuation.current : undefined,
      variant: page === 1 && route?.feed === feed ? route.variant : undefined
    })
  useEffect(() => {
    // 有限列表即使未滚到底也在后台续载。
    const seeking =
      pendingDirectoryPlay.current &&
      route?.feed === 'playlist' &&
      route.list === pendingDirectoryPlay.current &&
      !data?.items.some((item) => item.kind === 'song' && !item.unavailable)
    if (
      (continuation.current || seeking) &&
      route &&
      data?.more &&
      !pending &&
      !paused &&
      !plan &&
      !recheck
    ) {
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
  function inspectItem(item: PersonalItem) {
    if (busy) return
    if (a.source === 'BI' && item.video && item.videoId) {
      show('')
      const generation = request.current
      void window.light
        .openBiliDetails(item.videoId, item.title.slice(0, 240))
        .catch(() => false)
        .then((opened) => {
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
  // 按需查询云端收藏，不能从本地爱心推断，也不逐行预取。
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
  const nickname = a.name || cn('已登录', 'Signed in')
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
