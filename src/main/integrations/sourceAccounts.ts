import { withAccountReads } from '../../services/integrations/accountReads'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  accountSources,
  websiteOnlySources,
  upgradedWebsiteSources,
  accountItemLimit,
  KugouMemberError,
  type AccountSource,
  type SourceAccount,
  type AccountRequest,
  type AccountResult
} from '../../shared/sourceAccounts'
import type { LoginChallenge, ProviderAccount, Self } from '../../services/integrations/sourceAccount'
import { AccountCheckDenied, publishListener } from '../../services/integrations/sourceAccount'
import { accountSong, nativeId } from './accountRows'
import { accountTargets } from './accountTargets'
import { accountSchema, accountFailure, renewalError } from './accountRequest'
import { accountLikes, type AccountLikesState } from './accountLikes'
import {
  readAccountFeed, publicRecording, favoriteVideoKey,
  type AccountFeedState, type AccountFeedOptions
} from './accountFeed'
import { continueQueue, queueRows, type QueueWriter } from './accountQueue'
import { canQueueDirectorySong } from '../playback/directoryPlay'
import { canComment } from '../../shared/comments'
import { canRequestDownload } from '../../shared/download'
import type { PersonalAction } from '../../shared/sourceAccounts'
import type { Local } from '../../shared/model'
import { avatarPicture, picture } from '../../shared/picture'
import type { LoginMode, PlatformWindow } from './platformWindow'
import type { SourceSessions } from './sourceSessions'

export { accountSchema }

type Entry = AccountFeedState & AccountLikesState & {
  window: PlatformWindow
  restoring?: { owner?: string; retryAt?: number; denials?: number; ready?: Promise<void> }
  temporary?: boolean
  user?: Self
  portrait?: { key: string; src: string }
  checked?: number
  expires?: NodeJS.Timeout
  working?: boolean
  issuingQr?: boolean
  checkAfterClose?: boolean
  confirmedQr?: boolean
  official?: boolean
  lastPoll?: { time: number; scanned: boolean }
  poll?: LoginChallenge['check']
  refresh?: LoginChallenge['refresh']
}
type Options = AccountFeedOptions & {
  dispatch?: (songs: Local[], action: PersonalAction) => Promise<string>
  register?: (songs: Local[]) => void
  provider: (source: AccountSource) => ProviderAccount | undefined
  installed: (source: AccountSource) => boolean
  open: (source: AccountSource, onCancel: (reason?: 'verify') => void, mode?: LoginMode) => PlatformWindow
  vault?: Pick<SourceSessions, 'has' | 'save' | 'restore' | 'forget'>
  local: (source: AccountSource) => Local[]
  accept: (songs: Local[], play: boolean, index?: number) => Promise<void | QueueWriter>
}

export class SourceAccounts {
  private qrRetry = new Map<AccountSource, number>()
  private sessions = new Map<AccountSource, Entry>()
  private sites = new Map<AccountSource, PlatformWindow>()
  private revisions = new Map<AccountSource, number>()
  private expired = new Set<AccountSource>()
  constructor(private readonly options: Options) {}
  restore() {
    const { vault, installed, provider, open } = this.options
    if (!vault) return
    for (const source of accountSources) {
      if (!installed(source) || !provider(source) || this.sessions.has(source) || !vault.has(source)) continue
      let window: PlatformWindow
      try {
        window = open(
          source,
          () => {
            if (this.sessions.get(source)?.window === window) this.close(source, 'shutdown')
          },
          'restore'
        )
      } catch {
        // 单个分区失败不得阻止其他来源或应用启动。
        continue
      }
      const revision = this.revision(source) + 1
      this.revisions.set(source, revision)
      const restoring: NonNullable<Entry['restoring']> = {}
      this.sessions.set(source, { window, restoring, salt: randomUUID(), items: new Map() })
      // 单个来源缓慢不得拖住其他账号或主窗口。
      restoring.ready = this.handle({ source, revision, op: 'check' }).then(() => {})
    }
  }
  startupCheck(source: string) {
    const key = accountSources.find((s) => s === source)
    return key && this.sessions.get(key)?.restoring?.ready
  }
  private async remember(source: AccountSource, entry: Entry) {
    if (!this.options.vault || !entry.user) return
    try {
      await this.options.vault.save(source, entry.window, entry.user.id)
      entry.temporary = false
    } catch {
      entry.temporary = true
    }
  }
  private revision(s: AccountSource) {
    return this.revisions.get(s) ?? 0
  }
  // 会话结束后，公共图片缓存中不得保留该账号头像。
  private verified(entry: Entry, user: Self) {
    const src = avatarPicture(user.avatar)
    if (entry.portrait?.src !== src)
      entry.portrait = src ? { key: 'avatar-account-' + randomUUID(), src } : undefined
    entry.user = user
    entry.checked = Date.now()
  }
  avatar(key: string) {
    for (const entry of this.sessions.values()) {
      if (entry.portrait?.key === key) return entry.portrait.src
      const item = entry.items.get(key.slice('avatar-account-'.length))
      if (item && 'image' in item) return picture(item.image) ?? avatarPicture(item.image)
    }
  }
  private views(): SourceAccount[] {
    return accountSources.filter(this.options.installed).map((source) => {
      const entry = this.sessions.get(source),
        api = this.options.provider(source)
      return {
        source,
        revision: this.revision(source),
        phase: !api
          ? 'public'
          : entry?.user
            ? 'active'
            : entry
              ? 'pending'
              : this.expired.has(source)
                ? 'expired'
                : 'guest',
        name: entry?.user?.name,
        restoring: !!entry?.restoring,
        issuingQr: entry?.issuingQr,
        ...(entry?.confirmedQr && !entry.user && { confirmedQr: true }),
        officialLogin: entry?.official && !entry.user ? 'pending' : undefined,
        retryAt: entry?.restoring?.retryAt,
        ...((entry?.restoring?.denials ?? 0) >= 2 && { restoreBlocked: true }),
        temporary: entry?.temporary,
        avatar: entry?.portrait && 'light://art/' + entry.portrait.key,
        checked: entry?.checked,
        loginRetryAt: (this.qrRetry.get(source) ?? 0) > Date.now() ? this.qrRetry.get(source) : undefined,
        feeds: api?.feeds ?? [],
        likes: !!(api?.likes && api.like),
        sync: !!(api?.likes && api.resolve && api.like),
        comments: !!api?.comment,
        editPlaylists: !!api?.member && (!api.canEditPlaylists || (!!entry?.user && api.canEditPlaylists(entry.user))),
        ...(api?.createPlaylist && entry?.user && api.canEditPlaylists?.(entry.user) && { createPlaylist: true }),
        canRenew: !!api?.renew,
        sessionControls: !!(api?.renew && api.logout)
      }
    })
  }
  private close(source: AccountSource, reason: 'disconnect' | 'expired' | 'shutdown' = 'disconnect') {
    const entry = this.sessions.get(source)
    // 手动移除失败可重试。过期身份须立即在内存中撤销，即使资料目录只读。
    const saved = entry?.user || entry?.restoring
    if (reason === 'disconnect' && saved) this.options.vault?.forget(source)
    this.sessions.delete(source)
    this.revisions.set(source, this.revision(source) + 1)
    if (reason === 'expired') this.expired.add(source)
    else this.expired.delete(source)
    if (entry) {
      clearTimeout(entry.expires)
      entry.window.dispose()
      entry.items.clear()
      entry.preview = undefined
      if (reason === 'expired' && saved) this.options.vault?.forget(source)
    }
  }
  dispose() {
    for (const source of this.sessions.keys()) this.close(source, 'shutdown')
    for (const win of this.sites.values()) win.dispose()
    this.sites.clear()
  }
  // 私有列表不进公共实体缓存。读取限量快照，不分发行句柄、不移动账号页面或替换当前选择。
  async readDirectory(key: string, signal: AbortSignal) {
    if (!z.uuid().safeParse(key).success) return
    for (const [source, entry] of this.sessions) {
      const item = entry.items.get(key)
      if (!item || !('playlist' in item) || !item.playlist || !item.origin) continue
      const api = this.options.provider(source)
      const user = entry.user
      if (!api || !user || !this.options.installed(source)) return
      const session = entry.window.client
      const lifetime = AbortSignal.any([session.signal, signal])
      const client: typeof session = {
        // 酷狗等来源用 client.signal 标识已验证会话。仅取消本次读取的请求，不改变会话身份。
        ...session,
        fetch: (url, init) => session.fetch(url, {
          ...init, signal: init.signal ? AbortSignal.any([lifetime, init.signal]) : lifetime
        })
      }
      const validate = () => {
        signal.throwIfAborted()
        if (session.signal.aborted || this.sessions.get(source) !== entry || entry.user?.id !== user.id ||
            entry.items.get(key) !== item || !this.options.installed(source)) throw Error('changed')
      }
      validate()
      const owner = await api.self(client)
      validate()
      if (owner?.id !== user.id) throw Error('expired')
      const parent = { feed: item.origin.feed, directory: item.directory }
      const songs: Local[] = []
      const pages = new Set<string>()
      let missing = 0
      for (let page = 1; page <= 500; page++) {
        const result = await withAccountReads(source, () => api.feed(client, user, 'playlist', page, item.playlist, parent), client)
        validate()
        if (result.items.length > 500) throw Error('Directory limit')
        const part = result.items.flatMap(row => 'song' in row && row.song.source === source ? [row.song] : [])
        const signature = JSON.stringify(part.map(track => track.id))
        if (part.length && pages.has(signature) && result.more) throw Error('Repeated directory page')
        pages.add(signature)
        songs.push(...part)
        missing += (result.missing ?? 0) + result.items.length - part.length
        if (songs.length > accountItemLimit) throw Error('Directory limit')
        if (!result.more) return { songs, missing, source, name: item.title }
        if (!part.length && !result.missing) throw Error('Empty directory page')
      }
      throw Error('Directory limit')
    }
  }
  private checkClosedWindow(source: AccountSource, entry: Entry) {
    if (entry.user || this.sessions.get(source) !== entry) return
    // 最后一次 Cookie 变化前发出的轮询可能仍在进行。
    entry.checkAfterClose = entry.working
    if (entry.working) return
    void this.handle({ op: 'check', source, revision: this.revision(source) }).then(() => {
      if (this.sessions.get(source) === entry && !entry.user) this.close(source, 'shutdown')
    })
  }

  private async run(
    q: Exclude<AccountRequest, { op: 'status' }>
  ): Promise<Omit<AccountResult, 'accounts'>> {
    const { source } = q
    const api = this.options.provider(source)
    if (!this.options.installed(source)) throw Error('unsupported')
    if (this.revision(source) !== q.revision) throw Error('changed')
    if (q.op === 'website' && [...websiteOnlySources, ...upgradedWebsiteSources].some((s) => s === source)) {
      // 旧网站分区不参与原生账号验证。
      const previous = this.sites.get(source)
      if (previous) {
        previous.focus?.()
        return {}
      }
      const win = this.options.open(source, () => {
        this.sites.delete(source)
        win.dispose()
      }, 'website')
      this.sites.set(source, win)
      return {}
    }
    if (!api || q.op === 'website') throw Error('unsupported')
    const entry = this.sessions.get(source)
    if (q.op === 'disconnect') {
      this.close(source)
      return {}
    }
    if (q.op === 'login' || q.op === 'refreshQr') {
      if (q.op === 'login' && entry) throw Error('busy')
      // 网易云由官网处理验证。旧入口未传 official 时也不能再签发本地二维码。
      const official = q.op === 'login' && (source === 'NC' || q.official)
      if (Date.now() < (this.qrRetry.get(source) ?? 0)) throw Error('qrLimited')
      if (q.op === 'refreshQr') {
        // 生成新二维码前取消旧轮询并停用整个旧 Cookie 分区，迟到的刷新不得断开已登录或正在恢复的账号。
        if (!entry?.poll || entry.user || entry.restoring || !api.challenge) throw Error('changed')
        this.close(source)
      }
      const window = this.options.open(
        source,
        (reason) => {
          const current = this.sessions.get(source)
          if (current?.window !== window) return
          if (reason === 'verify') this.checkClosedWindow(source, current)
          else this.close(source, 'shutdown')
        },
        official ? 'official' : undefined
      )
      this.revisions.set(source, q.revision + 1)
      this.expired.delete(source)
      const expires = setTimeout(() => {
        if (this.sessions.get(source)?.window === window) this.close(source, 'expired')
      }, 300000)
      const pending: Entry = { window, expires, official, salt: randomUUID(), items: new Map() }
      this.sessions.set(source, pending)
      if (api.challenge && !official) {
        pending.working = true
        pending.issuingQr = true
        try {
          const { image, check, refresh } = entry?.refresh
            ? await entry.refresh(window.client)
            : await api.challenge(window.client, q.op === 'login' && q.registerDevice)
          if (this.sessions.get(source) !== pending) throw Error('changed')
          pending.poll = check
          pending.refresh = refresh
          return { qr: image }
        } catch (e) {
          if (this.sessions.get(source) !== pending) throw Error('changed')
          this.close(source)
          throw e
        } finally {
          pending.issuingQr = false
          pending.working = false
        }
      }
      return {}
    }
    if (!entry) throw Error('expired')
    if (entry.working || (entry.restoring && q.op !== 'check')) throw Error('busy')
    const { client } = entry.window
    const validate = () => {
      if (this.sessions.get(source) !== entry || client.signal.aborted) throw Error('changed')
    }
    entry.working = true
    const progress = { submitted: false, completed: 0 }
    try {
      if (entry.restoring) {
        entry.restoring.retryAt = undefined
        if (!entry.restoring.owner) {
          entry.restoring.owner = await this.options.vault!.restore(source, entry.window)
          validate()
        }
      }
      // 任何私有操作前，先通过来源自己的当前用户接口核验身份。
      if (entry.poll) {
        // 手动检查与自动定时器共享轮询预算。
        if (source === 'QS' && entry.lastPoll && Date.now() - entry.lastPoll.time < 4000)
          return { scanned: entry.lastPoll.scanned, error: 'pending' }
        const status = await entry.poll()
        validate()
        if (status === 'expired') {
          this.close(source, 'expired')
          return { error: 'expired' }
        }
        if (status !== 'confirmed') {
          const scanned = status === 'scanned'
          entry.lastPoll = { time: Date.now(), scanned }
          return { scanned, error: 'pending' }
        }
        entry.poll = undefined
        entry.refresh = undefined
        entry.confirmedQr = true
      }
      const user = await api.self(client)
      validate()
      if (entry.restoring && entry.restoring.owner !== user?.id) throw Error('expired')
      if (!user && !entry.user) return { error: 'pending' }
      if (!user || (entry.user && user.id !== entry.user.id)) throw Error('expired')
      const first = !entry.user
      if (first) {
        if (q.op !== 'check') throw Error('changed')
        entry.restoring = undefined
        clearTimeout(entry.expires)
        entry.window.finish()
        this.revisions.set(source, q.revision + 1)
        publishListener(source, { client, user })
      }
      this.verified(entry, user)
      if (first || (q.op !== 'logout' && (entry.window.jar?.dirty || entry.temporary))) {
        await this.remember(source, entry)
        validate()
      }
      if (q.op === 'check') return {}
      if (q.op === 'renew') {
        if (!api.renew) throw Error('unsupported')
        let denied: ReturnType<typeof renewalError>
        try {
          await api.renew(client)
        } catch (error) {
          denied = error instanceof Error ? renewalError(error.message) : undefined
          if (!denied) throw error
        }
        validate()
        const verified = await api.self(client)
        validate()
        if (verified?.id !== user.id) throw Error('expired')
        this.verified(entry, verified)
        await this.remember(source, entry)
        validate()
        if (!denied) entry.preview = undefined
        return denied ? { error: denied } : {}
      }
      if (q.op === 'logout') {
        if (!api.logout) throw Error('unsupported')
        let ended = false
        try {
          await api.logout(client)
          ended = true
        } catch {
          /* 平台未确认也不能阻塞本地清理。 */
        }
        validate()
        this.close(source)
        return ended ? {} : { error: 'uncertain' }
      }
      if (q.op === 'musicPreferences') {
        if (source !== 'QQ' || !api.musicPreferences) throw Error('unsupported')
        const preferences = await api.musicPreferences(client, q.changes, () => {
          validate()
          progress.submitted = true
        })
        validate()
        return { preferences }
      }
      if (q.op === 'createPlaylist') {
        if (source !== 'QQ' || !api.createPlaylist || !api.canEditPlaylists?.(user)) throw Error('unsupported')
        await api.createPlaylist(client, user, q.name, () => {
          validate()
          progress.submitted = true
        })
        validate()
        return {}
      }
      let replacement: Local | undefined
      if (q.op === 'dislike' && api.fmFeedback) {
        const item = accountSong(entry, source, q.key)
        if (item.feedback !== 'fm' || item.origin?.feed !== 'fm' || !api.fmFeedback.accepts(item.song))
          throw Error('changed')
        entry.items.delete(q.key)
        progress.submitted = true
        replacement = await api.fmFeedback.submit(client, user, item.song)
        validate()
        if (!replacement) return {}
        if (replacement.source !== source || replacement.path || replacement.video || !replacement.remote)
          throw Error('invalid')
      }
      if (q.op === 'feed' || replacement) {
        const page = q.op === 'feed' ? q : { source, revision: q.revision, op: 'feed', feed: 'fm', page: 1 } as const
        return await readAccountFeed(page, { api, client, user, entry, options: this.options, validate, replacement })
      }
      if (q.op === 'link') {
        const item = entry.items.get(q.key)
        if (!item || ('song' in item && item.song.source !== source)) throw Error('changed')
        if (q.target === 'comments') {
          const t = 'song' in item && this.options.describe?.(item.song)
          if (!t || !canComment(t)) throw Error('unsupported')
          const { id, title, artist, album, duration, format, resourceId, commentId, programId, video } = t
          return {
            discussion: {
              id,
              source,
              title,
              artist,
              album,
              duration,
              format,
              resourceId,
              commentId,
              programId,
              video
            }
          }
        }
        const links = accountTargets(source, item)
        const destination = q.artistIndex === undefined ? links[q.target] : links.artists?.[q.artistIndex]?.destination
        if (!destination) throw Error('unsupported')
        return { destination }
      }
      if (q.op === 'tracks') {
        // 分派前解析整个批次，不得因键过期而静默截断。
        const songs = q.keys.map((key) => {
          const item = accountSong(entry, source, key)
          if (q.action === 'prepare' && !publicRecording(item.song, source)) throw Error('unsupported')
          if ((q.action === 'play' || q.action === 'insert' || q.action === 'append') &&
              item.origin?.feed === 'playlist' && !canQueueDirectorySong(item.song, source)) throw Error('unavailable')
          if (q.action === 'favoriteVideo' && !favoriteVideoKey(item.song)) throw Error('unsupported')
          if (q.action === 'download' && !canRequestDownload(this.options.describe?.(item.song)))
            throw Error('unsupported')
          return item.song
        })
        if (q.action === 'prepare') {
          if (!this.options.register) throw Error('unsupported')
          this.options.register(songs)
          return {}
        }
        if (!this.options.dispatch) throw Error('unsupported')
        const feedback = await this.options.dispatch(songs, q.action)
        validate()
        return { feedback }
      }
      if (q.op === 'dislike') {
        const item = accountSong(entry, source, q.key)
        if (!api.dislike || !item.feedback)
          throw Error('changed')
        entry.items.delete(q.key)
        progress.submitted = true
        await api.dislike(client, item.feedback, nativeId(item.song))
        validate()
        return {}
      }
      if (q.op === 'member') {
        const list = entry.items.get(q.list)
        const track = accountSong(entry, source, q.key)
        if (
          !api.member ||
          (api.canEditPlaylists && !api.canEditPlaylists(user)) ||
          !list ||
          !('playlist' in list) ||
          !list.editable ||
          !list.playlist ||
          track.song.video ||
          track.song.remote?.programId
        )
          throw Error('changed')
        progress.submitted = true
        await api.member(client, user, list.playlist, nativeId(track.song), q.value)
        validate()
        return {}
      }
      if (q.op === 'subscribe') {
        const item = entry.items.get(q.key)
        if (!api.subscribe || !item || item.subscription !== !q.value) throw Error('changed')
        if ('song' in item && (!item.song.video || item.song.source !== source ||
          item.target?.kind !== 'videos' || item.target.id !== nativeId(item.song))) throw Error('changed')
        const target = 'song' in item ? item.target : item.playlist ?? item.target
        if (!target) throw Error('changed')
        progress.submitted = true
        await api.subscribe(client, user, target, q.value)
        validate()
        item.subscription = q.value
        return {}
      }
      if (q.op === 'comment') {
        if (!api.comment) throw Error('unsupported')
        progress.submitted = true
        await api.comment(client, user, q)
        validate()
        return {}
      }
      if (q.op === 'play') {
        const { items, index } = queueRows(entry.items, source, q.key, q.keys)
        entry.queue = undefined
        const playlist = items[index].origin.feed === 'playlist'
        const playable = playlist ? items.filter(row => canQueueDirectorySong(row.song, source)) : items
        const selected = playable.indexOf(items[index])
        if (selected < 0) throw Error('unavailable')
        const write = await this.options.accept(playable.map(row => row.song), true, selected)
        validate()
        // 即使整页受限也保留原分页和签名，仅合格条目进入队列写入器。
        if (write && q.keys) entry.queue = continueQueue(items, more => {
          const next = playlist ? more.filter(t => canQueueDirectorySong(t, source)) : more
          return !next.length || write(next)
        })
        return { continuation: entry.queue?.ticket }
      }
      // 等待已验证的私有操作完成，避免 finally 提前释放本次会话的写入锁。
      const request = q.op === 'like' || q.op === 'likeStatus' || q.op === 'trackLike' || q.op === 'sync'
        ? q : { source, revision: q.revision, op: q.op } as const
      return await accountLikes(request, {
        api, client, user, entry, validate, progress,
        localTracks: () => this.options.local(source),
        accept: songs => this.options.accept(songs, false)
      })
    } catch (error) {
      validate()
      const message = error instanceof Error ? error.message : 'network'
      if (message === 'listRestricted') entry.preview = undefined
      if (q.op === 'logout' && entry.user && api.logout) {
        this.close(source)
        return { error: 'uncertain' }
      }
      if (
        entry.poll &&
        ['qrRejected', 'qrUnconfirmed', 'qrLimited', 'qrFailed', 'qrNotCompleted', 'qrInterrupted'].includes(message)
      )
        this.close(source)
      // 禁止发布未验证的会话。拒绝后复核一次，再让用户重试或断开，不抹除加密记录。
      if (entry.restoring && error instanceof AccountCheckDenied) {
        entry.restoring.denials = (entry.restoring.denials ?? 0) + 1
        entry.restoring.retryAt = Date.now() + 60000
        return { error: 'unavailable' }
      }
      if (entry.restoring && message !== 'expired') entry.restoring.retryAt = Date.now() + 60000
      if (message === 'expired') {
        if (!entry.user && !entry.restoring && (!api.challenge || entry.official))
          return { error: 'pending' }
        this.close(source, 'expired')
      }
      const { submitted, completed } = progress
      if (submitted && message !== 'unsupported')
        return { error: 'uncertain', ...(q.op === 'sync' && { completed }) }
      if (q.op === 'sync' && completed)
        return {
          error: message === 'changed' || message === 'unchanged' ? message : 'uncertain',
          completed
        }
      throw error
    } finally {
      entry.working = false
      if (entry.checkAfterClose) this.checkClosedWindow(source, entry)
    }
  }
  async handle(raw: unknown): Promise<AccountResult> {
    const parsed = accountSchema.safeParse(raw)
    if (!parsed.success) throw Error('Invalid account request')
    const q = parsed.data
    try {
      const result = q.op === 'status' ? {} : await this.run(q)
      return { ...result, accounts: this.views() }
    } catch (e) {
      const error = e instanceof Error ? e.message : 'network'
      if (
        error === 'qrLimited' &&
        (q.op === 'login' || q.op === 'refreshQr' || q.op === 'check') &&
        !this.sessions.has(q.source) &&
        Date.now() >= (this.qrRetry.get(q.source) ?? 0)
      )
        this.qrRetry.set(q.source, Date.now() + 60000)
      return {
        accounts: this.views(),
        ...(e instanceof KugouMemberError && { memberRestriction: e.restriction }),
        error: accountFailure(error)
      }
    }
  }
}
