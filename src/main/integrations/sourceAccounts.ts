import { createHmac, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import {
  kgCommentTarget,
  qqCommentId,
  qqSongId,
  ncCommentPrefixes,
  type NcCommentKind
} from '../../shared/comments'
import {
  accountSources,
  websiteOnlySources,
  upgradedWebsiteSources,
  accountItemLimit,
  KugouMemberError,
  personalFeeds,
  type AccountSource,
  type SourceAccount,
  type AccountRequest,
  type AccountResult,
  type SyncPreview
} from '../../shared/sourceAccounts'
import type { LoginChallenge, ProviderAccount, Self } from '../../services/integrations/sourceAccount'
import { AccountCheckDenied, publishListener } from '../../services/integrations/sourceAccount'
import { accountTargets } from './accountTargets'
import { continueQueue, queueRows, type AccountRow, type QueueWriter } from './accountQueue'
import { canQueueDirectorySong } from '../playback/directoryPlay'
import { canComment } from '../../shared/comments'
import { canRequestDownload } from '../../shared/download'
import type { PersonalAction } from '../../shared/sourceAccounts'
import { entityKey, type Entity, type Local, type Track } from '../../shared/model'
import { avatarPicture, picture } from '../../shared/picture'
import type { LoginMode, PlatformWindow } from './platformWindow'
import type { SourceSessions } from './sourceSessions'

const base = { source: z.enum(accountSources), revision: z.number().int().nonnegative() }
const id = z.string().regex(/^[1-9]\d{0,22}$/)
export const accountSchema = z
  .discriminatedUnion('op', [
    z.strictObject({ op: z.literal('status') }),
    z.strictObject({
      ...base,
      op: z.literal('login'),
      registerDevice: z.boolean().optional(),
      official: z.literal(true).optional()
    }),
    z.strictObject({
      ...base,
      op: z.enum(['check', 'refreshQr', 'disconnect', 'preview', 'website', 'renew', 'logout'])
    }),
    z.strictObject({
      ...base,
      op: z.literal('feed'),
      feed: z.enum(personalFeeds),
      variant: z.string().regex(/^(?:[1-9]\d{0,9}|\d{4}-\d{2}-\d{2})$/).optional(),
      page: z.number().int().min(1).max(1700),
      list: z.uuid().optional(),
      continuation: z.uuid().optional()
    }),
    z.strictObject({ ...base, op: z.literal('likeStatus'), key: z.uuid() }),
    z.strictObject({
      ...base,
      op: z.literal('play'),
      key: z.uuid(),
      keys: z.array(z.uuid()).min(1).max(accountItemLimit).refine(keys => new Set(keys).size === keys.length).optional()
    }),
    z.strictObject({
      ...base,
      op: z.literal('tracks'),
      action: z.enum(['play', 'insert', 'append', 'download']),
      keys: z
        .array(z.uuid())
        .min(1)
        .max(500)
        .refine((keys) => new Set(keys).size === keys.length)
    }),
    z.strictObject({
      ...base,
      op: z.literal('link'),
      key: z.uuid(),
      target: z.enum(['entity', 'album', 'artist', 'comments']),
      artistIndex: z.number().int().min(0).max(29).optional()
    }),
    z.strictObject({
      ...base,
      source: z.literal('QQ'),
      op: z.literal('musicPreferences'),
      changes: z.array(z.strictObject({
        key: z.string().regex(/^\d{1,12}$/),
        from: z.int().min(0).max(100),
        score: z.int().min(1).max(99)
      })).min(1).max(32).refine(rows => new Set(rows.map(row => row.key)).size === rows.length).optional()
    }),
    z.strictObject({
      ...base,
      source: z.literal('QQ'),
      op: z.literal('createPlaylist'),
      name: z.string().min(1).max(40).refine(s => s === s.trim() && [...s].length <= 20 && !/\p{Cc}/u.test(s))
    }),
    z.strictObject({ ...base, op: z.literal('dislike'), key: z.uuid() }),
    z.strictObject({ ...base, op: z.literal('like'), key: z.uuid(), value: z.boolean() }),
    z.strictObject({
      ...base,
      op: z.literal('trackLike'),
      song: z.string().max(64),
      value: z.boolean().optional()
    }),
    z.strictObject({ ...base, op: z.literal('subscribe'), key: z.uuid(), value: z.boolean() }),
    z.strictObject({ ...base, op: z.literal('member'), key: z.uuid(), list: z.uuid(), value: z.boolean() }),
    z.strictObject({
      ...base,
      op: z.literal('sync'),
      preview: z.uuid(),
      direction: z.enum(['pull', 'push'])
    }),
    z.strictObject({
      ...base,
      op: z.literal('comment'),
      kind: z.enum(Object.keys(ncCommentPrefixes) as NcCommentKind[]).optional(),
      action: z.enum(['post', 'reply', 'delete', 'like', 'unlike']),
      song: z.string().max(80),
      comment: z.string().max(256).optional(),
      content: z.string().trim().min(1).max(140).optional()
    })
  ])
  .refine((q) => {
    if (q.op === 'login')
      return (q.registerDevice === undefined || q.source === 'KG') &&
        (!q.official || q.source === 'NC' || q.source === 'QQ' || q.source === 'XM')
    if (q.op === 'link' && q.artistIndex !== undefined) return q.target === 'artist'
    if (q.op !== 'comment' && q.op !== 'trackLike') return true
    if (q.source === 'KG' && q.op === 'comment') {
      if (q.action === 'like' || q.action === 'unlike') return false
      if (q.comment !== undefined && !id.safeParse(q.comment).success) return false
      return q.kind === 'playlist' || q.kind === 'album'
        ? !!kgCommentTarget('new.' + q.kind + '.' + q.song)
        : (!q.kind || q.kind === 'song') &&
            /^[1-9]\d{0,15}$/.test(q.song) &&
            Number.isSafeInteger(Number(q.song))
    }
    if (q.source !== 'QQ')
      return (
        id.safeParse(q.song).success &&
        (q.op !== 'comment' || q.comment === undefined || id.safeParse(q.comment).success)
      )
    return (
      qqSongId.test(q.song) &&
      (q.op !== 'comment' ||
        ((!q.kind || q.kind === 'song') && (q.comment === undefined || qqCommentId.test(q.comment))))
    )
  })
  .refine(
    (q) =>
      q.op !== 'comment' ||
      (!!q.comment === (q.action !== 'post') &&
        !!q.content === (q.action === 'post' || q.action === 'reply'))
  )

type Preview = {
  key: string
  local: string[]
  remote: string[]
  pull: Local[]
  push: string[]
  until: number
}
type Entry = {
  window: PlatformWindow
  restoring?: { owner?: string; retryAt?: number; denials?: number; ready?: Promise<void> }
  temporary?: boolean
  user?: Self
  portrait?: { key: string; src: string }
  checked?: number
  expires?: NodeJS.Timeout
  salt: string
  items: Map<string, AccountRow>
  queue?: ReturnType<typeof continueQueue>
  preview?: Preview
  working?: boolean
  issuingQr?: boolean
  checkAfterClose?: boolean
  confirmedQr?: boolean
  official?: boolean
  lastPoll?: { time: number; scanned: boolean }
  poll?: LoginChallenge['check']
  refresh?: LoginChallenge['refresh']
}
type Options = {
  artwork?: (song: Local) => string | undefined
  describe?: (song: Local) => Track
  enrich?: (source: AccountSource, songs: Local[], signal: AbortSignal) => Promise<void> | undefined
  dispatch?: (songs: Local[], action: PersonalAction) => Promise<string>
  provider: (source: AccountSource) => ProviderAccount | undefined
  installed: (source: AccountSource) => boolean
  open: (source: AccountSource, onCancel: (reason?: 'verify') => void, mode?: LoginMode) => PlatformWindow
  vault?: Pick<SourceSessions, 'has' | 'save' | 'restore' | 'forget'>
  local: (source: AccountSource) => Local[]
  accept: (songs: Local[], play: boolean, index?: number) => Promise<void | QueueWriter>
  entity?: (item: Entity) => void
  isFavorite?: (key: string) => boolean
}
const nativeId = (t: Local) => String(t.remote?.id || '')
const equal = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => b[i] === id)
// The session row can open a private list, but it must never become a public catalogue resource.
function privateDirectory(item: { title: string; directory?: { private?: boolean } }) {
  return item.directory?.private === true
}

export class SourceAccounts {
  // Only a real QR challenge may offer this alternative. Keep the offer through
  // window cancellation, but never persist it or start a website on restoration.
  private ncVerification = false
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
        // A failed partition must not prevent other sources or the app from starting.
        continue
      }
      const revision = this.revision(source) + 1
      this.revisions.set(source, revision)
      const restoring: NonNullable<Entry['restoring']> = {}
      this.sessions.set(source, { window, restoring, salt: randomUUID(), items: new Map() })
      // One slow provider must not hold up the other accounts or the main window.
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
  // Account portraits must not outlive a session in the public artwork cache.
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
        officialLogin: entry?.official && !entry.user
          ? 'pending'
          : source === 'NC' && this.ncVerification && !entry ? 'offered' : undefined,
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
    // A failed manual removal can be retried. An expired identity must always
    // be revoked in memory, even on a read-only profile.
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
  private checkClosedWindow(source: AccountSource, entry: Entry) {
    if (entry.user || this.sessions.get(source) !== entry) return
    // A poll dispatched before the final cookie change may still be in flight.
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
      // A legacy website partition never participates in native account verification.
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
      const official = q.op === 'login' && q.official
      if (official && source === 'NC' && !this.ncVerification) throw Error('unsupported')
      if (Date.now() < (this.qrRetry.get(source) ?? 0)) throw Error('qrLimited')
      if (q.op === 'refreshQr') {
        // Cancel the old poll and its entire cookie partition before issuing a new code.
        // A late refresh must never disconnect an authenticated or restoring account.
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
      if (source === 'NC' && !official) this.ncVerification = false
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
    let submitted = false
    let completed = 0
    try {
      if (entry.restoring) {
        entry.restoring.retryAt = undefined
        if (!entry.restoring.owner) {
          entry.restoring.owner = await this.options.vault!.restore(source, entry.window)
          validate()
        }
      }
      // Authenticate against the provider's own current-user endpoint before any private operation.
      if (entry.poll) {
        // Manual checks and the automatic timer share the same polling budget.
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
        if (source === 'NC') this.ncVerification = false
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
        let denied: 'renewDenied' | 'renewUnchanged' | undefined
        try {
          await api.renew(client)
        } catch (error) {
          if (
            !(error instanceof Error) ||
            (error.message !== 'renewDenied' && error.message !== 'renewUnchanged')
          )
            throw error
          denied = error.message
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
          /* A missing platform acknowledgment must not block local cleanup. */
        }
        validate()
        this.close(source)
        return ended ? {} : { error: 'uncertain' }
      }
      if (q.op === 'musicPreferences') {
        if (source !== 'QQ' || !api.musicPreferences) throw Error('unsupported')
        const preferences = await api.musicPreferences(client, q.changes, () => {
          validate()
          submitted = true
        })
        validate()
        return { preferences }
      }
      if (q.op === 'createPlaylist') {
        if (source !== 'QQ' || !api.createPlaylist || !api.canEditPlaylists?.(user)) throw Error('unsupported')
        await api.createPlaylist(client, user, q.name, () => {
          validate()
          submitted = true
        })
        validate()
        return {}
      }
      let replacement:Local|undefined
      if(q.op==='dislike'&&api.fmFeedback){
        const item=entry.items.get(q.key)
        if(!item||!('song' in item)||item.song.source!==source||item.feedback!=='fm'||
          item.origin?.feed!=='fm'||!api.fmFeedback.accepts(item.song))throw Error('changed')
        entry.items.delete(q.key)
        submitted=true
        replacement=await api.fmFeedback.submit(client,user,item.song)
        validate()
        if(!replacement)return {}
        if(replacement.source!==source||replacement.path||replacement.video||!replacement.remote)throw Error('invalid')
      }
      const request=q
      if (request.op === 'feed'||replacement) {
        const q:Extract<AccountRequest,{op:'feed'}>=request.op==='feed'?request:
          {source,revision:request.revision,op:'feed',feed:'fm',page:1}
        const selected = q.list && entry.items.get(q.list)
        // Providers must also match the requested selector against their own allowlist.
        const allowed=source==='QQ'&&['dailyHistory','fm'].includes(q.feed)||source==='KG'&&['recommended','dailyHistory'].includes(q.feed)
        if (q.variant && (!allowed || q.page !== 1))
          throw Error('unsupported')
        const list = selected && 'playlist' in selected ? selected.playlist : q.variant
        if (q.list && !selected) throw Error('changed')
        if (q.feed === 'playlist' ? !list : !!q.list || !api.feeds.includes(q.feed))
          throw Error('unsupported')
        const data:Awaited<ReturnType<typeof api.feed>> = replacement?{items:[{song:replacement}],more:false}:
          await api.feed(client, user, q.feed, q.page, list)
        validate()
        if (data.items.length > 500) throw Error('limit')
        if (api.completeCards) {
          await api.completeCards(client, user, q.feed, data.items)
          validate()
        }
        // Account pages bypass catalogue search. Complete only public recording IDs,
        // never uploaded files, programme IDs, private list IDs or video IDs.
        if (this.options.enrich && q.feed !== 'cloud') {
          const songs = data.items.flatMap((item) => {
            if (!('song' in item)) return []
            const t = item.song
            return t.source === source && !t.path && !t.video && t.remote?.id && !t.remote.programId ? [t] : []
          })
          if (songs.length) {
            const budget = AbortSignal.any([client.signal, AbortSignal.timeout(2500)])
            try {
              await this.options.enrich(source, songs, budget)
            } catch {
              // A failed optional detail lookup must not discard a valid personal page.
            }
            validate()
          }
        }
        // Keep the open parent alive across long lists. Evicted action keys fail closed.
        if (q.list && selected) {
          entry.items.delete(q.list)
          entry.items.set(q.list, selected)
        }
        for (const key of entry.items.keys()) {
          if (entry.items.size + data.items.length <= accountItemLimit) break
          entry.items.delete(key)
        }
        const origin = { feed: q.feed, list: q.list, page: q.page, more: data.more }
        const items = data.items.map((item) => {
          const links = accountTargets(source, item)
          const image = 'image' in item ? picture(item.image) ?? avatarPicture(item.image) : undefined
          const resource = !('song' in item) && !privateDirectory(item)
            ? item.playlist
              ? ({
                  kind: 'playlist',
                  id: item.playlist,
                  name: item.title,
                  by: item.subtitle || '',
                  source
                } satisfies Entity)
              : links.entity
                ? ({
                    kind: links.entity.kind.replace(/Id$/, '') as Entity['kind'],
                    id: links.entity.term,
                    name: item.title,
                    by: item.subtitle || '',
                    source
                  } satisfies Entity)
                : undefined
            : undefined
          // A profile is addressed by its account row until the user explicitly opens it.
          const directory = resource?.kind === 'user' ? undefined : resource
          if (resource && !('song' in item)) {
            // Keep the public image in the main-process directory. The session
            // handle below expires when the account disconnects.
            this.options.entity?.({
              ...resource, image, plays: item.plays, trackCount: item.trackCount ?? item.episodes
            })
          }
          const track = 'song' in item ? this.options.describe?.(item.song) : undefined
          const videoId = 'song' in item && track?.video && source === 'BI'
            ? track.resourceId || nativeId(item.song)
            : undefined
          const key = randomUUID()
          if ('song' in item && api.dislike && (q.feed === 'daily' || q.feed === 'fm'))
            item.feedback = q.feed
          if ('song' in item && api.dislike && source === 'QQ' && q.feed === 'radar') item.feedback = 'fm'
          if ('song' in item && q.feed==='fm' && api.fmFeedback?.accepts(item.song)) item.feedback='fm'
          entry.items.set(key, { ...item, ...(image ? { image } : {}), origin })
          const fingerprint =
            'song' in item
              ? ['song', nativeId(item.song), item.song.remote?.programId, !!item.song.video]
              : item.playlist
                ? ['playlist', item.playlist]
                : item.target
                  ? [item.target.kind, item.target.id]
                  : item.entity
                    ? [item.entity.kind, item.entity.id]
                    : item.profile
                      ? ['profile', item.profile]
                      : ['info', item.title, item.subtitle]
          return {
            key,
            ...(links.entity && { entity: links.entity.kind }),
            ...(links.album && { albumLink: true }),
            ...(links.artist && { artistLink: links.artist.name }),
            ...(links.artists && {
              artists: links.artists.map(({ name, destination }) => ({ name, linked: !!destination }))
            }),
            ...(image && { cover: 'light://art/avatar-account-' + key }),
            ...(!('song' in item) && {
              followers: item.followers,
              following: item.following,
              playlists: item.playlists,
              albums: item.albums,
              saves: item.saves,
              episodes: item.episodes,
              published: item.published,
              trackCount: item.trackCount,
              plays: item.plays,
              description: item.description?.slice(0, 300)
            }),
            ...(track && {
              comments: canComment(track),
              download: canRequestDownload(track),
              ...(track.video && { plays: track.videoPlays ?? track.plays }),
              video: track.video,
              ...(videoId && { videoId })
            }),
            ...(item.playedAt && { playedAt: item.playedAt }),
            ...(data.group && { group: data.group.slice(0, 80) }),
            ...('song' in item &&
              data.plays?.has(nativeId(item.song)) && { plays: data.plays.get(nativeId(item.song)) }),
            identity: createHmac('sha256', entry.salt)
              .update(JSON.stringify(fingerprint))
              .digest('base64url'),
            ...(directory && {
              resourceKey: entityKey(directory),
              resource: { kind: directory.kind, id: directory.id }
            }),
            ...(resource?.kind === 'user' && this.options.isFavorite?.(entityKey(resource)) && { profileFavorite: true }),
            track:
              'song' in item
                ? !!nativeId(item.song) && !item.song.video && !item.song.remote?.programId
                : undefined,
            kind:
              'song' in item
                ? ('song' as const)
                : item.playlist
                  ? ('playlist' as const)
                  : ('info' as const),
            subscription: api.subscribe && 'subscription' in item ? item.subscription : undefined,
            editable: api.member && 'editable' in item ? item.editable : undefined,
            feedback: 'song' in item ? item.feedback : undefined,
            ...('song' in item && {
              ...(q.feed === 'playlist' && !canQueueDirectorySong(item.song, source) && { unavailable: true }),
              cover: this.options.artwork?.(item.song),
              album: item.song.album?.slice(0, 160),
              duration: item.song.duration
            }),
            title: ('song' in item ? item.song.title : item.title).slice(0, 240),
            subtitle: ('song' in item ? item.song.artist : item.subtitle)?.slice(0, 180)
          }
        })
        const queue = entry.queue
        const proceed = q.continuation && queue?.ticket === q.continuation &&
          queue.append(origin, data.items, source, data.missing)
        if (!proceed&&!replacement) entry.queue = undefined
        return {
          page: { items, more: data.more, missing: data.missing,
            ...(data.variants?.length && { variants: data.variants, selectedVariant: data.selectedVariant }) },
          continuation: proceed ? queue?.ticket : undefined
        }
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
        if (!this.options.dispatch) throw Error('unsupported')
        // Resolve the entire batch before dispatch. An expired key must not silently truncate it.
        const songs = q.keys.map((key) => {
          const item = entry.items.get(key)
          if (!item || !('song' in item) || item.song.source !== source) throw Error('changed')
          if (q.action === 'download' && !canRequestDownload(this.options.describe?.(item.song)))
            throw Error('unsupported')
          return item.song
        })
        const feedback = await this.options.dispatch(songs, q.action)
        validate()
        return { feedback }
      }
      if (q.op === 'dislike') {
        const item = entry.items.get(q.key)
        if (!api.dislike || !item || !('song' in item) || item.song.source !== source || !item.feedback)
          throw Error('changed')
        entry.items.delete(q.key)
        submitted = true
        await api.dislike(client, item.feedback, nativeId(item.song))
        validate()
        return {}
      }
      if (q.op === 'member') {
        const list = entry.items.get(q.list)
        const track = entry.items.get(q.key)
        if (
          !api.member ||
          (api.canEditPlaylists && !api.canEditPlaylists(user)) ||
          !list ||
          !('playlist' in list) ||
          !list.editable ||
          !list.playlist ||
          !track ||
          !('song' in track) ||
          track.song.source !== source ||
          track.song.video ||
          track.song.remote?.programId
        )
          throw Error('changed')
        submitted = true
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
        submitted = true
        await api.subscribe(client, user, target, q.value)
        validate()
        item.subscription = q.value
        return {}
      }
      const readLike = async (id: string) => {
        if (api.liked) return api.liked(client, user, id)
        if (!api.likes) throw Error('unsupported')
        return (await api.likes(client, user)).includes(id)
      }
      const writeLike = async (id: string, value: boolean) => {
        if (!api.like) throw Error('unsupported')
        entry.preview = undefined
        submitted = true
        await api.like(client, id, value, user)
        validate()
        if (!api.likes) {
          submitted = false
          return
        }
        // A successful write can precede visibility in the likes list. Only retry the read.
        for (const ms of [0, 800, 2000]) {
          validate()
          if (ms) await delay(ms, undefined, { signal: client.signal })
          validate()
          const actual = await readLike(id)
          validate()
          if (actual === value) {
            submitted = false
            return
          }
        }
        if (source === 'QQ') {
          submitted = false
          throw Error('unchanged')
        }
        throw Error('uncertain')
      }
      if (q.op === 'trackLike') {
        if (!api.likes || !api.like) throw Error('unsupported')
        const liked = await readLike(q.song)
        validate()
        if (q.value === undefined || q.value === liked) return { liked }
        await writeLike(q.song, q.value)
        return { liked: q.value }
      }
      if (q.op === 'comment') {
        if (!api.comment) throw Error('unsupported')
        submitted = true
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
        // Keep the original page boundaries and signatures even when a whole
        // page is blocked. Only eligible entries reach the queue writer.
        if (write && q.keys) entry.queue = continueQueue(items, more => {
          const next = playlist ? more.filter(t => canQueueDirectorySong(t, source)) : more
          return !next.length || write(next)
        })
        return { continuation: entry.queue?.ticket }
      }
      if (q.op === 'like' || q.op === 'likeStatus') {
        const item = entry.items.get(q.key)
        if (!item || !('song' in item) || item.song.source !== source) throw Error('changed')
        const id = nativeId(item.song)
        if (!api.likes || !api.like || !id || item.song.video || item.song.remote?.programId)
          throw Error('unsupported')
        const liked = await readLike(id)
        validate()
        if (q.op === 'likeStatus') return { liked }
        if (liked !== q.value) await writeLike(id, q.value)
        validate()
        return {}
      }
      if (!api.likes || !api.resolve || !api.like) throw Error('unsupported')
      const localItems = () =>
        new Map(
          this.options
            .local(source)
            .filter(
              (t) =>
                t.source === source &&
                !t.path &&
                !t.video &&
                !t.remote?.programId &&
                (source === 'QQ'
                  ? qqSongId.test(nativeId(t)) && !/^\d+$/.test(nativeId(t))
                  : /^[1-9]\d{0,22}$/.test(nativeId(t)))
            )
            .map((t) => [nativeId(t), t])
        )
      // Consume before the network round-trip, including failed or cancelled requests.
      const plan = entry.preview
      entry.preview = undefined
      if (q.op === 'sync' && (!plan || q.preview !== plan.key || Date.now() >= plan.until))
        throw Error('changed')
      const local = localItems()
      const remote = [...new Set(await api.likes(client, user))]
      validate()
      const known = new Set(remote),
        localIds = [...local.keys()]
      if (q.op === 'preview') {
        const incoming = remote.filter((id) => !local.has(id))
        const outgoing = localIds.filter((id) => !known.has(id))
        const batch = incoming.slice(0, 30),
          push = outgoing.slice(0, source === 'QQ' ? 1 : 10)
        const details = batch.length ? await api.resolve(client, batch) : []
        validate()
        if (
          details.some(
            (t) =>
              t.source !== source ||
              t.path ||
              t.video ||
              t.remote?.programId ||
              !batch.includes(nativeId(t))
          )
        )
          throw Error('changed')
        const resolved = new Map(details.map((t) => [nativeId(t), t]))
        const pull = batch.flatMap((id) => resolved.get(id) ?? [])
        if (!equal([...localItems().keys()], localIds)) throw Error('changed')
        const key = randomUUID()
        entry.preview = { key, local: localIds, remote, pull, push, until: Date.now() + 120000 }
        const preview: SyncPreview = {
          key,
          expires: entry.preview.until,
          remainingPull: incoming.length - batch.length,
          remainingPush: outgoing.length - push.length,
          pull: pull.length,
          push: push.length,
          matched: local.size - outgoing.length,
          missing: batch.length - pull.length,
          samples: pull.map((t) => t.title),
          uploads: push.map((id) => local.get(id)!.title)
        }
        return { preview }
      }
      if (
        q.op !== 'sync' ||
        !plan ||
        q.preview !== plan.key ||
        Date.now() >= plan.until ||
        !equal([...localItems().keys()], plan.local) ||
        !equal(remote, plan.remote)
      )
        throw Error('changed')
      if (q.direction === 'pull') {
        if (plan.pull.length) await this.options.accept(plan.pull, false)
        validate()
        const saved = localItems()
        if (plan.pull.some((song) => !saved.has(nativeId(song)))) throw Error('uncertain')
        return { completed: plan.pull.length }
      }
      for (const id of plan.push) {
        validate()
        if (!localItems().has(id)) throw Error('changed')
        if (api.liked) {
          const existing = await readLike(id)
          validate()
          if (existing) throw Error('changed')
        }
        await writeLike(id, true)
        completed++
      }
      validate()
      return { completed }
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
        ['qrRejected', 'qrUnconfirmed', 'qrLimited', 'qrFailed', 'qrNotCompleted', 'qrInterrupted', 'qrVerification'].includes(message)
      )
        this.close(source)
      // Never publish an unverified session. Recheck one refusal, then let
      // the user retry or disconnect without erasing the encrypted record.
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
      if (error === 'qrVerification' && q.op !== 'status' && q.source === 'NC' && !this.sessions.has('NC'))
        this.ncVerification = true
      if (
        error === 'qrLimited' &&
        (q.op === 'login' || q.op === 'refreshQr' || q.op === 'check') &&
        !this.sessions.has(q.source) &&
        Date.now() >= (this.qrRetry.get(q.source) ?? 0)
      )
        this.qrRetry.set(q.source, Date.now() + 60000)
      const known = [
        'vault',
        'changed',
        'expired',
        'busy',
        'unsupported',
        'maintenance',
        'privateListUnavailable',
        'unavailable',
        'uncertain',
        'limit',
        'unchanged',
        'renewDenied',
        'renewUnchanged',
        'qrLimited',
        'qrInterrupted',
        'qrRejected',
        'qrVerification',
        'qrFailed',
        'qrNotCompleted',
        'qrUnconfirmed',
        'listRestricted'
      ]
      return {
        accounts: this.views(),
        ...(e instanceof KugouMemberError && { memberRestriction: e.restriction }),
        error: known.includes(error)
          ? (error as AccountResult['error'])
          : error === 'HTTP 429'
            ? 'limit'
            : 'network'
      }
    }
  }
}
