import { type Local, type State, type Track } from '../shared/model'
import { catalogueLabels } from '../shared/trackCredits'
import { historyAccounts, ownerKey, publicPlay, recentView, restoreRecent, visiblePlay,
  type RecentPlay, type StoredPlay } from './historyAccounts'
import { recordHistory, type HistoryEnd, type HistoryPage } from '../shared/playHistory'
import { bounds, dayMs, localDay, yearQuery } from './listeningRange'
import { ListeningLog } from './listening'
import { listeningDetails, playStatistics } from './listeningDetails'
import { libraryStatistics } from './listeningLibrary'
import type { HistoryScope } from '../shared/playHistory'
import type { Query } from './listeningRange'

type Row = StoredPlay
const number = (v: unknown, max = Number.MAX_SAFE_INTEGER) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : 0
const text = (v: unknown, max = 512) => (typeof v === 'string' ? v.slice(0, max) : '')
const reasons: HistoryEnd[] = ['ended', 'changed', 'failed', 'interrupted', 'stopped']
const pageSize = 1000

function restore(raw: unknown): Row | undefined {
  if (!raw || typeof raw !== 'object') return
  const r = raw as Row
  if (
    !text(r.id) ||
    (r.owner !== undefined && (!ownerKey(r.owner) || !text(r.source, 80))) ||
    !Number.isSafeInteger(r.started) ||
    !number(r.started, 8640000000000000) ||
    !/^e[0-9]{1,15}$/.test(text(r.key))
  )
    return
  const slots: Record<number, number> = {}
  let remaining = number(r.ms)
  if (r.slots && typeof r.slots === 'object')
    for (const [k, v] of Object.entries(r.slots)) {
      if (
        Number.isInteger(+k) &&
        +k >= 0 &&
        +k < 400000 &&
        Number.isSafeInteger(v) &&
        number(v, dayMs) &&
        v <= remaining
      ) {
        slots[+k] = v
        remaining -= v
      }
    }
  return {
    key: r.key,
    id: text(r.id),
    title: text(r.title),
    artist: text(r.artist),
    album: text(r.album),
    source: text(r.source, 80),
    owner: ownerKey(r.owner),
    list: text(r.list) || undefined,
    origin: text(r.origin, 180) || undefined,
    quality: text(r.quality, 100) || undefined,
    video: r.video === true,
    podcast: r.podcast === true,
    started: r.started,
    updated: Math.max(r.started, number(r.updated, 8640000000000000)),
    duration: number(r.duration),
    start: r.start === 0 || number(r.start) ? r.start : undefined,
    position: number(r.position),
    ms: number(r.ms),
    covered: number(r.covered),
    end: reasons.includes(r.end) ? r.end : 'interrupted',
    resume: ['finished', 'reset', 'hidden'].includes(r.resume || '') ? r.resume : undefined,
    slots
  }
}

// Stored with the library so an interrupted write can't commit an event
// without its report deltas, or vice versa. Never broadcast the log on clocks.
export class PlayHistory {
  private events: Row[] = []
  private view = this.events
  private accounts = new Map<string, string>()
  private recent: RecentPlay[] = []
  private early: string[] = []
  private oldPositions = new Set<string>()
  private sequence = 0
  private tailRevision = 0
  private active?: Row
  private session = -1
  private lastPrune = -1
  private undoAction?: { until: number; apply: () => void }
  private timer?: ReturnType<typeof setTimeout>
  private origin?: { name: string; list?: string }
  constructor(
    private state: State,
    private log: ListeningLog
  ) {}
  private changed() {
    this.state.historyRevision = (this.state.historyRevision || 0) + 1
  }
  private indexView() {
    const rows = this.events.filter(e => visiblePlay(e, this.accounts))
    this.view = rows.length === this.events.length ? this.events : rows
  }
  private setRecent(entries: RecentPlay[]) {
    const { keep, ids } = recentView(entries, this.accounts, this.state.prefs.historyLimit)
    this.recent = keep
    this.state.history = ids
  }
  get recentSnapshot() {
    return this.recent.some(row => row.owner) ? this.recent : undefined
  }
  get hasOtherAccounts() {
    return this.view.length !== this.events.length || this.recent.some(row => !visiblePlay(row, this.accounts))
  }
  setAccounts(sources: readonly string[], user: (source: string) => string | undefined) {
    const next = historyAccounts(sources, user)
    if (next.size === this.accounts.size && [...next].every(([source, key]) => this.accounts.get(source) === key)) return false
    this.accounts = next
    // A decoder already running belongs to the account that started it, even if the same ID is selected again.
    if (this.active && !visiblePlay(this.active, next)) this.finish('interrupted')
    this.stopUndo()
    this.indexView()
    this.setRecent(this.recent)
    this.state.historyAccountRevision = (this.state.historyAccountRevision ?? 0) + 1
    this.tailRevision++
    this.changed()
    return true
  }
  get recording() {
    return !!this.active
  }
  get hasData() {
    return !!(this.events.length || this.early.length || this.oldPositions.size)
  }
  get current() {
    return this.active
  }
  *trackIds(visibleOnly = false) {
    // Library snapshots must retain every account. User operations see just the active view.
    if (visibleOnly) yield* this.state.history
    else for (const row of this.recent) yield row.id
    yield* this.oldPositions
    yield* this.early
    for (const e of visibleOnly ? this.view : this.events) yield e.id
  }
  get legacy() {
    return this.early
  }
  get legacyPositions() {
    return [...this.oldPositions]
  }
  toJSON() {
    return this.events
  }
  snapshot() {
    // Only the active row is updated by ticks without scheduling a save.
    if (!this.active) return this.events
    const rows = this.events.slice()
    const i = rows.lastIndexOf(this.active)
    if (i >= 0) rows[i] = { ...this.active, slots: { ...this.active.slots } }
    return rows
  }
  load(raw: unknown, legacy?: unknown, progress?: unknown, recentByAccount?: unknown) {
    this.stopUndo()
    this.active = undefined
    this.session = -1
    this.log.stop()
    this.tailRevision++
    this.events = []
    const known = new Set<string>()
    if (Array.isArray(raw))
      for (const value of raw) {
        const row = restore(value)
        if (!row || known.has(row.key)) continue
        known.add(row.key)
        this.events.push(row)
        this.sequence = Math.max(this.sequence, +row.key.slice(1))
      }
    this.events.sort((a, b) => +a.key.slice(1) - +b.key.slice(1))
    const recent = Array.isArray(this.state.history) ? this.state.history : []
    this.state.history = [...new Set(recent.filter((id) => typeof id === 'string' && id.length <= 512))]
    const ids = (v: unknown) =>
      new Set<string>(
        Array.isArray(v)
          ? v.filter((id) => typeof id === 'string' && id.length > 0 && id.length <= 512)
          : []
      )
    this.early = Array.isArray(legacy)
      ? [...ids(legacy)]
      : !Array.isArray(raw)
        ? [...this.state.history]
        : []
    this.oldPositions = ids(progress)
    this.indexView()
    this.setRecent(restoreRecent(recentByAccount, this.state.history, this.events))
    this.prune()
    this.changed()
  }
  prune(at = Date.now()) {
    this.lastPrune = localDay(new Date(at))
    const days = this.state.prefs.historyDays
    if (!days) return
    const start = this.lastPrune - days + 1
    const expired = new Set<string>()
    const slot = (e: RecentPlay) => JSON.stringify([e.owner, e.id])
    const kept = this.events.filter((e) => {
      if (e === this.active || localDay(new Date(e.updated)) >= start) return true
      expired.add(slot(e))
      return false
    })
    if (kept.length === this.events.length) return
    for (const e of kept) expired.delete(slot(e))
    this.setRecent(this.recent.filter(row => !expired.has(slot(row))))
    this.events = kept
    this.indexView()
    this.tailRevision++
    this.stopUndo()
    this.changed()
  }
  page(offset: number, data: Record<string, Local>, at = Date.now()): HistoryPage {
    if (this.lastPrune !== localDay(new Date(at))) this.prune(at)
    const end = Math.max(0, this.view.length - offset)
    const positions: Record<string, number> = Object.create(null)
    if (!offset && this.state.prefs.rememberLongMedia)
      for (const id of this.oldPositions) {
        const t = data[id]
        const p = number(t?.playbackNotes?.position)
        if (p && t.duration >= 600) positions[id] = p
      }
    return {
      revision: this.state.historyRevision || 0,
      tailRevision: this.tailRevision,
      total: this.view.length,
      events: this.view
        .slice(Math.max(0, end - pageSize), end)
        .reverse()
        .map((event) => {
          const credit = this.log.credit(event.id)
          const row = catalogueLabels(publicPlay(event, this.accounts))
          // Report drill-down still uses the original aggregation key.
          return credit !== undefined && credit !== row.artist
            ? { ...row, reportArtist: credit }
            : row
        }),
      legacy: offset ? undefined : this.early,
      positions: offset ? undefined : positions,
      undoUntil: this.undoAction?.until || 0
    }
  }
  report(query: Query | number, scope?: HistoryScope, details = false, today = new Date(), library = false) {
    if ((scope || details) && this.lastPrune !== localDay(today)) this.prune(today.getTime())
    const catalog = library ? libraryStatistics(this.state, today.getFullYear()) : undefined
    const skip = this.state.prefs.historySkip
    if (!scope) {
      const report = this.log.report(query, today, false, catalog)
      if (details) report.plays = listeningDetails(report, this.log, this.events, skip)
      return report
    }
    const keys = new Set(scope.keys)
    const slots = scope.slots && new Set(scope.slots)
    const range = typeof query === 'number' ? yearQuery(query) : query
    const span = range.kind === 'all' ? undefined : bounds(range)
    const stats = details ? playStatistics(skip) : undefined
    let scopedPlays = 0
    const totals = new Map<string, Pick<Row, 'id' | 'title' | 'artist' | 'slots'>>()
    for (const e of this.view) {
      if (!keys.has(e.key)) {
        stats?.add(e, 0)
        continue
      }
      let item = totals.get(e.id)
      if (!item) {
        item = { id: e.id, title: e.title, artist: this.log.credit(e.id) ?? e.artist, slots: {} }
        totals.set(e.id, item)
      }
      item.title = e.title
      let credited = 0
      for (const key in e.slots) {
        const slot = +key,
          ms = e.slots[slot]
        if (!ms || (slots && !slots.has(slot))) continue
        item.slots[slot] = (item.slots[slot] || 0) + ms
        if (!span || (slot >= span.start * 4 && slot < (span.end + 1) * 4)) credited += ms
      }
      if (credited) scopedPlays++
      stats?.add(e, credited)
    }
    const subset = new ListeningLog()
    subset.load([...totals.values()])
    const report = subset.report(query, today, true, catalog)
    report.scopedPlays = scopedPlays
    if (stats) report.plays = stats.result(report.ms, true)
    return report
  }
  setOrigin(name?: string, list?: string) {
    this.origin = name || list ? { name: name || '', list } : undefined
  }
  begin(t: Track, podcast = false, now = Date.now()) {
    const s = this.state
    if (this.session === s.session) return
    if (recordHistory(s) && this.active && this.active.id === t.id) {
      // Decoder changes (quality, output or source) continue this play.
      this.session = s.session
      this.active.quality = s.actualQuality || this.active.quality
      this.log.start(s.session, t, s.prefs.historyReports, this.active)
      return
    }
    this.finish('changed')
    this.session = s.session
    if (!recordHistory(s)) return
    if (this.lastPrune !== localDay(new Date(now))) this.prune(now)
    const start = number(s.time)
    this.active = {
      key: 'e' + ++this.sequence,
      id: t.id,
      title: t.title,
      artist: t.artist,
      album: t.album,
      source: t.source || '',
      owner: t.source ? this.accounts.get(t.source) : undefined,
      podcast,
      video: t.video,
      origin: this.origin?.name,
      list: this.origin?.list,
      quality: s.actualQuality || t.lastQuality || t.format,
      started: now,
      updated: now,
      duration: s.duration || t.duration,
      start,
      position: start,
      ms: 0,
      covered: 0,
      end: 'active',
      slots: {}
    }
    this.oldPositions.delete(t.id)
    this.events.push(this.active)
    if (this.view !== this.events) this.view.push(this.active)
    this.setRecent([{ id: t.id, source: this.active.source, owner: this.active.owner }, ...this.recent])
    this.log.start(s.session, t, s.prefs.historyReports, this.active)
    this.changed()
  }
  tick(position: number, at = Date.now()) {
    const s = this.state
    if (!this.active || this.session !== s.session || !recordHistory(s)) return false
    this.active.duration = s.duration || this.active.duration
    this.active.position = number(position)
    this.active.quality = s.actualQuality || this.active.quality
    const { id } = this.active
    const previous = this.log.credit(id)
    const flush = this.log.tick(s.session, position, s.prefs.speed, at)
    // Old snapshots retain their original artist, but report drill-down uses the current credit.
    if (previous !== undefined && previous !== this.log.credit(id)) {
      this.tailRevision++
      this.changed()
    }
    return flush
  }
  finish(end: HistoryEnd) {
    if (!this.active) return
    this.active.end = end
    this.active = undefined
    this.log.stop()
    this.changed()
  }
  policy() {
    if (this.state.privateSession || this.state.prefs.historyPrivate) this.state.privateTrack = true
    this.prune()
    this.setRecent(this.recent)
    if (!recordHistory(this.state)) this.finish('interrupted')
    else if (this.active && this.state.tracks[this.active.id])
      this.log.start(
        this.session,
        this.state.tracks[this.active.id],
        this.state.prefs.historyReports,
        this.active
      )
    this.changed()
  }
  relink(from: string, to: string) {
    this.tailRevision++
    this.early = [...new Set(this.early.map((id) => (id === from ? to : id)))]
    if (this.oldPositions.delete(from)) this.oldPositions.add(to)
    for (const e of this.events) if (e.id === from) e.id = to
    this.setRecent(this.recent.map(r => r.id === from ? { ...r, id: to } : r))
    this.stopUndo()
    this.changed()
  }
  importRecent(ids: string[]) {
    this.finish('interrupted')
    this.stopUndo()
    this.early = [...new Set([...ids, ...this.early])]
    this.setRecent([...ids.map(id => ({ id, source: '' })), ...this.recent.filter(r => !visiblePlay(r, this.accounts))])
    this.policy()
  }
  private stopUndo() {
    clearTimeout(this.timer)
    this.undoAction = undefined
  }
  undo() {
    const job = this.undoAction
    this.stopUndo()
    if (!job || job.until < Date.now()) return
    this.tailRevision++
    job.apply()
    this.prune()
    this.changed()
  }
  clear() {
    this.finish('interrupted')
    this.early = []
    const kept = this.events.filter(row => !visiblePlay(row, this.accounts))
    if (kept.length) {
      // A single track ID can contribute to totals under more than one account.
      const protectedIds = new Set(kept.map(row => row.id))
      this.log.adjust(this.view.filter(row => protectedIds.has(row.id)), -1)
      this.log.clear(new Set(this.log.toJSON().map(r => r.id).filter(id => !protectedIds.has(id))))
    } else this.log.clear()
    this.events = kept
    this.indexView()
    this.setRecent(this.recent.filter(row => !visiblePlay(row, this.accounts)))
    this.tailRevision++
    this.oldPositions.clear()
    this.stopUndo()
    this.changed()
  }
  resume(ids: Set<string>, value: Row['resume']) {
    this.tailRevision++
    for (const id of ids) this.oldPositions.delete(id)
    const remaining = new Set(ids)
    for (let i = this.view.length - 1; i >= 0 && remaining.size; i--) {
      const e = this.view[i]
      if (remaining.delete(e.id)) e.resume = value
    }
    this.changed()
  }
  rows(keys: string[]) {
    // The log is ordered by numeric sequence. Look up small exports without indexing the whole log.
    const indexed = keys.length * 16 > this.view.length ? new Map<string, Row>() : undefined
    if (indexed) for (const event of this.view) indexed.set(event.key, event)
    function find(events: Row[], key: string) {
      if (indexed) return indexed.get(key)
      const n = Number(key.slice(1))
      let lo = 0,
        hi = events.length
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2)
        if (+events[mid].key.slice(1) < n) lo = mid + 1
        else hi = mid
      }
      for (; lo < events.length && +events[lo].key.slice(1) === n; lo++)
        if (events[lo].key === key) return events[lo]
    }
    const rows: Row[] = []
    let recent: Set<string> | undefined
    for (const key of keys) {
      if (!key.startsWith('l:')) {
        const row = find(this.view, key)
        if (row) rows.push(publicPlay(row === this.active ? { ...row, slots: { ...row.slots } } : row, this.accounts))
        continue
      }
      recent ??= new Set([...this.early, ...this.oldPositions, ...this.state.history])
      const id = key.slice(2)
      const t = this.state.tracks[id]
      if (!t || !recent.has(id)) continue
      rows.push({
        key,
        id,
        title: t.title,
        artist: t.artist,
        album: t.album,
        source: t.source || '',
        duration: t.duration,
        video: t.video,
        started: 0,
        updated: 0,
        start: 0,
        position: 0,
        ms: 0,
        covered: 0,
        slots: {},
        end: 'interrupted'
      })
    }
    return rows
  }
  remove(action: 'delete' | 'forget' | 'hide' | 'clearRecent', keys: string[]) {
    this.tailRevision++
    const previous = this.recent
    const early = this.early
    const positions = new Set(this.oldPositions)
    const ids = new Set(keys)
    const all = action === 'forget'
    const removed =
      action === 'delete'
        ? this.view.filter((e) => ids.has(e.key))
        : all
          ? this.view.filter((e) => ids.has(e.id))
          : []
    if (all || action === 'delete') {
      this.early = early.filter((id) => !ids.has(all ? id : 'l:' + id))
      for (const id of this.oldPositions) if (ids.has(all ? id : 'l:' + id)) this.oldPositions.delete(id)
    }
    if (this.active && removed.includes(this.active)) this.finish('interrupted')
    const forgetTotals = new Set(all ? ids : [])
    if (all && this.hasOtherAccounts) for (const e of this.events)
      if (!visiblePlay(e, this.accounts)) forgetTotals.delete(e.id)
    const individual = removed.filter(e => !forgetTotals.has(e.id))
    const deltas = forgetTotals.size
      ? [...this.log.toJSON().filter(x => forgetTotals.has(x.id)), ...individual] : individual
    if (forgetTotals.size) this.log.clear(forgetTotals)
    if (individual.length) this.log.adjust(individual, -1)
    if (removed.length) {
      const deleting = new Set(removed)
      this.events = this.events.filter((e) => !deleting.has(e))
      this.indexView()
    }
    if (action === 'delete') {
      const slot = (r: RecentPlay) => JSON.stringify([r.owner, r.id])
      const affected = new Set(removed.map(slot))
      const latest = new Map<string, number>()
      for (const e of this.events) latest.set(slot(e), +e.key.slice(1))
      const legacy = new Set(this.early)
      this.setRecent(previous
        .filter(r => latest.has(slot(r)) || (!r.owner && legacy.has(r.id)) ||
          (!affected.has(slot(r)) && (r.owner || !ids.has('l:' + r.id))))
        .sort((a, b) => (latest.get(slot(b)) || 0) - (latest.get(slot(a)) || 0)))
    } else this.setRecent(previous.filter(r => !visiblePlay(r, this.accounts) ||
      (action !== 'clearRecent' && !ids.has(r.id))))
    this.stopUndo()
    const cutoff = this.sequence
    this.undoAction = {
      until: Date.now() + 10000,
      apply: () => {
        const newer = this.events
          .filter((e) => +e.key.slice(1) > cutoff)
          .reverse()
          .map(({ id, source, owner }) => ({ id, source, owner }))
        this.early = early
        this.oldPositions = positions
        for (const row of newer) this.oldPositions.delete(row.id)
        this.setRecent([...newer, ...previous])
        this.events = this.events.concat(removed).sort((a, b) => +a.key.slice(1) - +b.key.slice(1))
        this.indexView()
        this.log.adjust(deltas, 1)
      }
    }
    this.timer = setTimeout(() => this.stopUndo(), 10000)
    this.timer.unref?.()
    this.changed()
  }
}
